#!/usr/bin/env node
/**
 * XMarching 全站真实感演示物料一键灌入脚本（图片 + 赛事/课程/装备/节目/社区/知识卡 + Muse 视频）
 *
 * 用法（在仓库根目录，确保本地 :3000 依赖的 MySQL 与 MinIO 已启动）：
 *   ./server/node_modules/.bin/tsx docs/showcase-videos/ingest-showcase.mjs
 *
 * 安全性：
 *   1. 仅允许在本地开发环境（localhost / 127.0.0.1 数据库且非 _test 库）运行；
 *   2. 幂等增量写入（upsert / updateMany），不破坏已有账号、交易、会话或测试夹具；
 *   3. 自动扫描 `apps/web/public/art/.../*.webp` 与 `docs/showcase-videos/V*.mp4`，
 *      将真实感摄影封面灌入首页横幅、近期赛事、资讯培训、装备库、文创商品、特色课程、展演剧目与社区信息流。
 */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const requireServer = createRequire(join(ROOT, 'server/package.json'));
const dotenv = requireServer('dotenv');
const { PutObjectCommand } = requireServer('@aws-sdk/client-s3');
const { imageSize } = requireServer('image-size');

dotenv.config({ path: join(ROOT, 'server/.env') });

const dbUrl = process.env.DATABASE_URL ?? '';
if (
  !dbUrl ||
  (!dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1')) ||
  dbUrl.includes('_test')
) {
  console.error('Refusing to run outside local non-test development database.');
  process.exit(1);
}

const { createPrisma } = await import(join(ROOT, 'server/src/infra/prisma.ts'));
const { Env } = await import(join(ROOT, 'server/src/config/env.ts'));
const { Providers } = await import(join(ROOT, 'server/src/infra/providers.ts'));

const showcaseId = (key) =>
  '0000000000' +
  createHash('sha256')
    .update('xmarching-showcase-v1:' + key)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

const demoId = (key) =>
  '0000000000' +
  createHash('sha256')
    .update('xmarching-demo-v1:' + key)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

const ltext = (zh, en) => ({ 'zh-CN': zh, en });

async function main() {
  const env = new Env();
  const db = createPrisma(dbUrl);
  const providers = new Providers(env);
  const bucket = env.get('STORAGE_PUBLIC_BUCKET');
  const vodProvider = env.get('VOD_PROVIDER') || 'MOCK';

  try {
    const admin = await db.admin.findFirstOrThrow({ where: { status: 'ACTIVE' } });
    const season = await db.season.findFirstOrThrow({
      where: { isCurrent: true, deletedAt: null },
    });
    const expert = await db.expert.findFirst({ where: { status: 'PUBLISHED', deletedAt: null } });
    const team =
      (await db.team.findFirst({
        where: { id: demoId('identity:team'), deletedAt: null },
      })) ?? (await db.team.findFirst({ where: { deletedAt: null } }));
    const users = await db.user.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      take: 4,
    });
    const primaryUser = users[0] ?? null;
    const replyUser = users[1] ?? users[0] ?? null;

    async function uploadPublicImage(relPath, zhAlt, enAlt, purpose = 'CONTENT_IMAGE') {
      const full = join(ROOT, relPath);
      if (!existsSync(full)) return null;
      const bytes = await readFile(full);
      const dim = imageSize(bytes);
      const name = relPath.split('/').pop();
      const id = showcaseId(`${purpose}:${name}`);
      const objectKey = `${purpose.toLowerCase()}/showcase/v1/${name}`;
      const mime = name.endsWith('.webp')
        ? 'image/webp'
        : name.endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';

      await providers.s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: objectKey,
          Body: bytes,
          ContentType: mime,
        }),
      );

      await db.file.upsert({
        where: { id },
        update: {
          objectKey,
          mime,
          size: bytes.length,
          width: dim.width ?? 1536,
          height: dim.height ?? 1024,
          alt: ltext(zhAlt, enAlt),
          status: 'READY',
        },
        create: {
          id,
          bucket: 'PUBLIC',
          objectKey,
          purpose,
          originalName: name,
          mime,
          size: bytes.length,
          width: dim.width ?? 1536,
          height: dim.height ?? 1024,
          ownerType: 'ADMIN',
          ownerId: admin.id,
          status: 'READY',
          readyAt: new Date(),
          alt: ltext(zhAlt, enAlt),
        },
      });
      return id;
    }

    // 1. Upload realistic photographic WebP covers to MinIO
    const imgIds = {
      bannerChamp: await uploadPublicImage(
        'apps/web/public/art/demo/banner-championship.webp',
        '2026 国际行进艺术赛季铜管与旗舞展演现场',
        '2026 Marching Arts Championship brass and color guard field performance',
        'BANNER_IMAGE',
      ),
      bannerCamp: await uploadPublicImage(
        'apps/web/public/art/demo/banner-camp.webp',
        '暑期行进艺术大师营与师资研学排练厅实景',
        'Summer Marching Arts Master Camp rehearsal hall session',
        'BANNER_IMAGE',
      ),
      fieldCover: await uploadPublicImage(
        'apps/web/public/art/demo/banner-championship.webp',
        '2026 国际行进艺术赛季日场 X 队形实景',
        '2026 Marching Arts season daylight X formation',
      ),
      hallCover: await uploadPublicImage(
        'apps/web/public/art/scenes/practice-hall.webp',
        '行进打击乐排练厅分组授课实景',
        'Marching percussion rehearsal hall coaching session',
      ),
      awardsCover: await uploadPublicImage(
        'apps/web/public/art/scenes/awards.webp',
        '亚洲行进鼓乐锦标赛冠军奖杯实拍',
        'Drum Corps Asia Championship trophy',
      ),
      paradeCover: await uploadPublicImage(
        'apps/web/public/art/scenes/parade.webp',
        '户外林荫大道行进盛装巡游航拍',
        'Outdoor avenue marching band parade aerial view',
      ),
      gymCover: await uploadPublicImage(
        'apps/web/public/brand/season-wide.webp',
        '天津宝坻体育馆赛季主场馆航拍',
        'Tianjin Baodi Gymnasium aerial view',
      ),
      coursePercussion: await uploadPublicImage(
        'apps/web/public/art/courses/percussion.webp',
        '行进打击乐声部齐奏实拍',
        'Marching percussion battery unison stroke',
      ),
      courseBrass: await uploadPublicImage(
        'apps/web/public/art/courses/brass.webp',
        '行进铜管乐器标准号口展示',
        'Marching brass silver trumpet and mellophone',
      ),
      courseGuard: await uploadPublicImage(
        'apps/web/public/art/courses/guard.webp',
        '现代旗舞双色真丝旗日场跃动',
        'Modern color guard silk flags in daylight',
      ),
      courseConducting: await uploadPublicImage(
        'apps/web/public/art/courses/conducting.webp',
        '主指挥统领与室内行进管乐列阵',
        'Drum major cue and indoor marching winds formation',
      ),
      showPercussion: await uploadPublicImage(
        'apps/web/public/art/demo/show-indoor-percussion.webp',
        '室内行进打击乐剧场《鼓动津门》演出现场',
        'Indoor marching percussion show Pulse of Percussion',
      ),
      showSilkBrass: await uploadPublicImage(
        'apps/web/public/art/demo/show-silk-brass.webp',
        '全编制展演《风起长空》定拍高潮',
        'Marching show Silk and Brass climax',
      ),
      gearSnare: await uploadPublicImage(
        'apps/web/public/art/demo/gear-snare.webp',
        '14×12 英寸碳纤高张力行进小鼓',
        '14x12 Carbon High-Tension Marching Snare Drum',
      ),
      gearTrumpet: await uploadPublicImage(
        'apps/web/public/art/demo/gear-trumpet.webp',
        '降B调镀银专业行进小号与中音号',
        'Silver-Plated Bb Marching Trumpet and Mellophone',
      ),
      gearTenors: await uploadPublicImage(
        'apps/web/public/art/demo/gear-tenors.webp',
        '四音连体行进多音鼓组（含铝合金背架）',
        '4-Drum Marching Tenor Quads with Aluminum Carrier',
      ),
      gearFlag: await uploadPublicImage(
        'apps/web/public/art/demo/gear-flag.webp',
        '6 英尺碳纤维配重比赛旗杆与双色真丝旗面',
        '6ft Carbon Weighted Flag Pole and Silk Flag',
      ),
      merchApparel: await uploadPublicImage(
        'apps/web/public/art/demo/merch-apparel.webp',
        '联盟赛季训练夹克与声部纪念服饰',
        'Season rehearsal track jacket and section apparel',
      ),
      merchKit: await uploadPublicImage(
        'apps/web/public/art/demo/merch-kit.webp',
        '行进乐器护具与随行训练装备包',
        'Marching instrument cradle and rehearsal kit',
      ),
    };

    // Clear any stale cartoon home_hero SiteSetting so StandHero uses the new photorealistic built-in scene
    await db.siteSetting.deleteMany({
      where: { key: { in: ['home_hero', 'home.hero'] } },
    });

    // 2. Upgrade Banners, Articles, and Bases from cartoon covers to photorealistic covers
    if (imgIds.bannerChamp) {
      await db.banner.updateMany({
        where: { id: demoId('banner:event'), deletedAt: null },
        data: {
          imagePc: ltext(imgIds.bannerChamp, imgIds.bannerChamp),
          imageMobile: ltext(imgIds.bannerChamp, imgIds.bannerChamp),
          version: { increment: 1 },
        },
      });
    }
    if (imgIds.bannerCamp) {
      await db.banner.updateMany({
        where: { id: demoId('banner:news'), deletedAt: null },
        data: {
          imagePc: ltext(imgIds.bannerCamp, imgIds.bannerCamp),
          imageMobile: ltext(imgIds.bannerCamp, imgIds.bannerCamp),
          version: { increment: 1 },
        },
      });
    }

    const articleCoverPairs = [
      ['season-registration', imgIds.fieldCover],
      ['new-experts', imgIds.hallCover],
      ['summer-study-news', imgIds.paradeCover],
      ['season-notice', imgIds.gymCover],
      ['demo-notice', imgIds.awardsCover],
      ['basic-training', imgIds.hallCover],
      ['advanced-workshop', imgIds.courseConducting],
      ['summer-study-tour', imgIds.paradeCover],
    ];
    for (const [slug, coverId] of articleCoverPairs) {
      if (!coverId) continue;
      await db.article.updateMany({
        where: { slug: 'demo-' + slug, deletedAt: null },
        data: { coverFileId: coverId, version: { increment: 1 } },
      });
    }

    const baseCoverPairs = [
      ['shanghai', imgIds.gymCover],
      ['amsterdam', imgIds.paradeCover],
      ['indianapolis', imgIds.fieldCover],
    ];
    for (const [slug, coverId] of baseCoverPairs) {
      if (!coverId) continue;
      await db.base.updateMany({
        where: { slug: 'demo-' + slug, deletedAt: null },
        data: { coverFileId: coverId, version: { increment: 1 } },
      });
    }

    // 3. Ensure an upcoming Championship Event exists so Homepage Door 1 ("下一场") & /season are live
    const now = Date.now();
    const startAt = new Date(now + 5 * 86_400_000);
    const endAt = new Date(now + 7 * 86_400_000);
    const regClosesAt = new Date(now + 3 * 86_400_000);
    const winterEventSlug = 'jinbao-winter-indoor-championship-2026';
    await db.event.upsert({
      where: { slug: winterEventSlug },
      update: {
        seasonId: season.id,
        name: ltext(
          '2026 津宝国际行进艺术冬季室内锦标赛',
          '2026 Jinbao International Winter Indoor Marching Championship',
        ),
        summary: ltext(
          '涵盖室内行进打击乐（WGI 赛制）、室内旗舞与校园管乐队列展演三大组别，面向全国大中小学与社会乐团开放报名。',
          'Featuring Indoor Marching Percussion, Winter Guard, and Winds Ensemble divisions.',
        ),
        coverFileId: imgIds.fieldCover ?? imgIds.gymCover ?? null,
        startAt,
        endAt,
        registrationOpensAt: new Date(now - 14 * 86_400_000),
        registrationClosesAt: regClosesAt,
        featured: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
      create: {
        id: showcaseId('event:' + winterEventSlug),
        slug: winterEventSlug,
        seasonId: season.id,
        name: ltext(
          '2026 津宝国际行进艺术冬季室内锦标赛',
          '2026 Jinbao International Winter Indoor Marching Championship',
        ),
        summary: ltext(
          '涵盖室内行进打击乐（WGI 赛制）、室内旗舞与校园管乐队列展演三大组别，面向全国大中小学与社会乐团开放报名。',
          'Featuring Indoor Marching Percussion, Winter Guard, and Winds Ensemble divisions.',
        ),
        description: ltext(
          '本赛事于天津宝坻体育馆举行，采用国际标准室内赛场声学评估与双机位全景/近景录制，为参赛团队提供赛后完整评委语音点评与展演归档。',
          'Hosted at Tianjin Baodi Gymnasium with dual-angle recording and full adjudication feedback.',
        ),
        coverFileId: imgIds.fieldCover ?? imgIds.gymCover ?? null,
        startAt,
        endAt,
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: ltext('天津 · 宝坻', 'Tianjin · Baodi'),
        venue: ltext('天津宝坻体育馆主场馆', 'Tianjin Baodi Gymnasium Main Arena'),
        divisions: [
          { code: 'INDOOR_PERC', name: ltext('室内行进打击乐组', 'Indoor Percussion') },
          { code: 'WINTER_GUARD', name: ltext('室内现代旗舞组', 'Winter Color Guard') },
          { code: 'WINDS_OPEN', name: ltext('行进管乐公开组', 'Marching Winds Open') },
        ],
        priceBase: 360000,
        priceOverrides: {},
        feeUnit: 'PER_TEAM',
        registrationMode: 'ONLINE',
        allianceRole: 'CO_ORGANIZER',
        registrationOpensAt: new Date(now - 14 * 86_400_000),
        registrationClosesAt: regClosesAt,
        quota: 48,
        allowInvitationLetter: true,
        notes: ltext('请各参赛领队于报名截止前提交编制名册与曲目授权说明。', 'Submit roster and music licensing before deadline.'),
        featured: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        seo: {},
      },
    });

    // 4. Enrich Gear Categories & 4 Published Realistic Gear Models
    const gearCategories = [
      ['percussion', '行进打击乐器', 'Marching Percussion', 'PERCUSSION'],
      ['brass', '行进铜管乐器', 'Marching Brass', 'BRASS'],
      ['guard-equipment', '旗舞与视觉器材', 'Color Guard Equipment', 'COLOR_GUARD'],
    ];
    for (const [code, zh, en, sectionCode] of gearCategories) {
      await db.gearCategory.upsert({
        where: { code },
        update: { name: ltext(zh, en), sectionCode, enabled: true },
        create: {
          id: showcaseId('gear-cat:' + code),
          code,
          name: ltext(zh, en),
          sectionCode,
          enabled: true,
        },
      });
    }

    const gearModels = [
      {
        slug: 'xm-carbon-snare-1412',
        zh: 'XM-CS14 碳纤复合高张力行进小鼓（14×12）',
        en: 'XM-CS14 Carbon High-Tension Marching Snare (14×12")',
        cat: 'percussion',
        sec: 'PERCUSSION',
        img: imgIds.gearSnare,
        specs: [
          { key: '尺寸规格', value: '14 × 12 英寸标准赛级腔体' },
          { key: '腔体材质', value: '6 层北美枫木 + 外覆深海蓝碳纤维加强层' },
          { key: '张力系统', value: '12 根镀铬高强度张力杆 · 铝合金压铸压圈' },
          { key: '标配鼓皮', value: '高张力芳纶编织打击皮（Kevlar）' },
          { key: '净重', value: '7.4 kg（不含背架）' },
        ],
      },
      {
        slug: 'xm-silver-marching-trumpet-bb',
        zh: 'XM-TR500S 降B调镀银大口径行进小号',
        en: 'XM-TR500S Silver-Plated Bb Bell-Front Marching Trumpet',
        cat: 'brass',
        sec: 'BRASS',
        img: imgIds.gearTrumpet,
        specs: [
          { key: '调性', value: 'Bb（降B调）' },
          { key: '管径 / 号口', value: '11.68 mm 中大管径 · 127 mm 前置投射号口' },
          { key: '表面工艺', value: '通体加厚亮银电镀（抗户外汗蚀）' },
          { key: '活塞材质', value: '莫奈尔合金（Monel）三活塞，顺滑防卡滞' },
        ],
      },
      {
        slug: 'xm-pro-quad-tenors-6023',
        zh: 'XM-QT4 赛级四音连体行进多音鼓组（6/10/12/13）',
        en: 'XM-QT4 Championship 4-Drum Marching Tenor Quads',
        cat: 'percussion',
        sec: 'PERCUSSION',
        img: imgIds.gearTenors,
        specs: [
          { key: '鼓体配置', value: '6" Spook + 10" / 12" / 13" 主音鼓四连音布局' },
          { key: '切角设计', value: '底部 45° 声学导流切角，远场穿透力提升 18%' },
          { key: '背负系统', value: '航空铝管轻量化人体工学护腰背架' },
        ],
      },
      {
        slug: 'xm-carbon-guard-pole-6ft',
        zh: 'XM-FG6 比赛级配重碳纤维旗杆与手染真丝弧形旗',
        en: 'XM-FG6 6ft Weighted Carbon Flag Pole & Gradient Silk',
        cat: 'guard-equipment',
        sec: 'COLOR_GUARD',
        img: imgIds.gearFlag,
        specs: [
          { key: '杆体长度', value: '6 英尺（183 cm）一体成型哑光碳纤维杆' },
          { key: '配重参数', value: '内置两端标准配重块，45° 高抛旋转重心稳定' },
          { key: '旗面规格', value: '5 姆米电力纺真丝数码双面渗透印染（弧形剪裁）' },
        ],
      },
    ];

    const createdGearIds = [];
    for (const g of gearModels) {
      const model = await db.gearModel.upsert({
        where: { slug: g.slug },
        update: {
          name: ltext(g.zh, g.en),
          specs: g.specs,
          status: 'PUBLISHED',
          ...(g.img ? { imageFileIds: [g.img] } : {}),
        },
        create: {
          id: showcaseId('gear-model:' + g.slug),
          slug: g.slug,
          name: ltext(g.zh, g.en),
          categoryCode: g.cat,
          sectionCode: g.sec,
          specs: g.specs,
          imageFileIds: g.img ? [g.img] : [],
          status: 'PUBLISHED',
        },
      });
      createdGearIds.push(model.id);
      if (team) {
        await db.teamGear.upsert({
          where: {
            teamId_gearModelId_sectionCode: {
              teamId: team.id,
              gearModelId: model.id,
              sectionCode: g.sec,
            },
          },
          update: { status: 'IN_USE', verified: true },
          create: {
            id: showcaseId(`team-gear:${team.id}:${g.slug}`),
            teamId: team.id,
            gearModelId: model.id,
            sectionCode: g.sec,
            sinceYear: 2025,
            status: 'IN_USE',
            source: 'ADMIN',
            verified: true,
          },
        });
      }
    }
    if (imgIds.gearSnare) {
      await db.gearModel.updateMany({
        where: { slug: 'demo-marching-snare' },
        data: {
          name: ltext('标准训练行进小鼓（14×12）', 'Standard Rehearsal Marching Snare (14×12")'),
          imageFileIds: [imgIds.gearSnare],
          status: 'PUBLISHED',
        },
      });
    }

    // 5. Populate 4 Authentic Multi-Track Courses & Free-Ready Video Lessons (powers Door 2 + /learning + Academy)
    const showcaseCourses = [
      {
        slug: 'glide-step-and-brass-foundation',
        track: 'MARCHING',
        level: 'BEGINNER',
        zh: '8 步 5 码滑步与行进铜管稳定核心课',
        en: '8-to-5 Glide Step & Marching Brass Stability',
        summaryZh: '从脚跟落地滚转、重心水平锁定到 10° 仰角持号呼吸配合，打通校园乐团行进吹奏第一关。',
        summaryEn: 'Master heel-to-toe roll steps, upper-body isolation, and steady 10-degree horn carriage.',
        cover: imgIds.courseBrass,
        lessons: [
          {
            key: 'glide-1',
            zh: '第一讲：8 步 5 码滑步（Glide Step）脚尖高度与髋部隔离',
            en: 'Lesson 1: 8-to-5 Glide Step Toe Height & Hip Isolation',
            dur: 420,
            preview: true,
            tips: ['脚跟轻触地面瞬间脚尖勾起约 45°', '想象头顶端着一杯水，跨步时髋部高度零起伏'],
            mistakes: ['膝盖弯曲弹跳导致吹奏气息颤抖', '第 1 拍迈左脚前身体提前前倾抢拍'],
          },
          {
            key: 'brass-2',
            zh: '第二讲：号口仰角 10° 三角支撑与行进换气点规划',
            en: 'Lesson 2: 10-Degree Bell Angle & Breathing Checkpoints',
            dur: 480,
            preview: true,
            tips: ['双肘外展约 45° 形成稳定三角架构', '在乐句休止前一拍用腹式快吸补满气息'],
            mistakes: ['疲劳后号口下垂低于水平线', '耸肩吸气导致高音区音准偏高紧绷'],
          },
        ],
      },
      {
        slug: 'battery-snare-and-quads-technique',
        track: 'PERCUSSION',
        level: 'INTERMEDIATE',
        zh: '行进打击乐声部：小鼓双击等高与多音鼓移位技术',
        en: 'Marching Battery: Stick Heights & Tenor Crossovers',
        summaryZh: '系统训练 3/6/9/12 英寸四档起槌高度、传统握法手腕回弹与蟹行步横向走位齐奏。',
        summaryEn: 'Build razor-sharp stick heights, rebound control, and crab-step battery movement.',
        cover: imgIds.coursePercussion,
        lessons: [
          {
            key: 'perc-1',
            zh: '第一讲：传统握法支点放松与 8-on-a-Hand 左右等高校准',
            en: 'Lesson 1: Traditional Grip Fulcrum & 8-on-a-Hand Stick Heights',
            dur: 390,
            preview: true,
            tips: ['左手虎口支点轻握，靠鼓皮自然回弹带动鼓槌起落', '对镜检查左右手槌珠最高点是否在同一水平线'],
            mistakes: ['食指中指死扣鼓槌导致手腕僵硬', '右手匹配握与左手传统握音色颗粒度不一致'],
          },
          {
            key: 'perc-2',
            zh: '第二讲：116 BPM 横向蟹行步（Crab Step）与鼓腔水平稳定',
            en: 'Lesson 2: 116 BPM Crab Step & Drum Level Control',
            dur: 450,
            preview: true,
            tips: ['前脚掌交叉平移，脚跟微抬保持减震', '核心收紧防止背架随步伐左右摇摆'],
            mistakes: ['低头看脚导致排面脱节', '转向定拍时最后一拍重音拖拍'],
          },
        ],
      },
      {
        slug: 'modern-color-guard-silk-fundamentals',
        track: 'COLOR_GUARD',
        level: 'BEGINNER',
        zh: '现代行进旗舞：Drop Spin 旋转与 45° 抛接基础',
        en: 'Modern Color Guard: Drop Spins & 45-Degree Tosses',
        summaryZh: '掌握标准配重旗杆握点切换、身体延展姿态与户外微风环境下的抛旗出手角度控制。',
        summaryEn: 'Learn clean tab-point spins, silk control, and consistent release angles.',
        cover: imgIds.courseGuard,
        lessons: [
          {
            key: 'guard-1',
            zh: '第一讲：肚脐旋转点（Tab Point）连续 Drop Spin 与定杆收势',
            en: 'Lesson 1: Tab-Point Drop Spins & Crisp Stops',
            dur: 360,
            preview: true,
            tips: ['每次换手遵循“拇指对拇指、手掌贴杆”原则', '第 8 拍收势双手间距一肩宽，定杆干脆无余震'],
            mistakes: ['旋转平面离身体过远导致旗面缠杆', '手腕外翻造成旗杆前后画圆偏离垂直面'],
          },
        ],
      },
      {
        slug: 'drum-major-and-drill-charting',
        track: 'DRILL_DESIGN',
        level: 'INTERMEDIATE',
        zh: '行进主指挥与中小学校园队形编导实务',
        en: 'Drum Major Conducting & School Band Drill Design',
        summaryZh: '涵盖主指挥预备拍气口统领、指挥杖礼仪及 40–60 人编制校园乐团的几何队形过渡设计。',
        summaryEn: 'Command ensemble tempo from the podium and design clean geometric transitions.',
        cover: imgIds.courseConducting,
        lessons: [
          {
            key: 'cond-1',
            zh: '第一讲：户外赛场声学延迟应对——为什么队员必须看手不听鼓',
            en: 'Lesson 1: Overcoming Stadium Acoustic Delay from the Podium',
            dur: 410,
            preview: true,
            tips: ['击拍点（Ictus）保持在胸前同一水平线', '白手套对比深色制服，动作幅度随场地纵深放大'],
            mistakes: ['跟着后场传来的回声被动打拍导致全团越吹越慢', '预备拍缺少呼吸上提提示'],
          },
        ],
      },
    ];

    const createdCourseIds = [];
    for (const [idx, c] of showcaseCourses.entries()) {
      const courseId = showcaseId('course:' + c.slug);
      const stageId = showcaseId('stage:' + c.slug);
      await db.course.upsert({
        where: { slug: c.slug },
        update: {
          title: ltext(c.zh, c.en),
          summary: ltext(c.summaryZh, c.summaryEn),
          access: 'LOGIN',
          learnAccess: 'FREE',
          status: 'PUBLISHED',
          publishedAt: new Date(),
          ...(c.cover ? { coverFileId: c.cover } : {}),
          ...(expert ? { teacherId: expert.id } : {}),
        },
        create: {
          id: courseId,
          slug: c.slug,
          track: c.track,
          level: c.level,
          title: ltext(c.zh, c.en),
          summary: ltext(c.summaryZh, c.summaryEn),
          description: ltext(c.summaryZh, c.summaryEn),
          coverFileId: c.cover ?? null,
          teacherId: expert?.id ?? null,
          access: 'LOGIN',
          learnAccess: 'FREE',
          learningSystem: 'XMarching 标准课程体系',
          status: 'PUBLISHED',
          publishedAt: new Date(),
          sort: idx + 1,
        },
      });
      const persistedCourse = await db.course.findUniqueOrThrow({ where: { slug: c.slug } });
      createdCourseIds.push(persistedCourse.id);
      await db.courseStage.upsert({
        where: { id: stageId },
        update: { title: '核心技法与跟练实训', unlockRule: 'OPEN' },
        create: {
          id: stageId,
          courseId: persistedCourse.id,
          title: '核心技法与跟练实训',
          sort: 0,
          unlockRule: 'OPEN',
        },
      });
      for (const [lIdx, l] of c.lessons.entries()) {
        const lessonId = showcaseId('lesson:' + l.key);
        const videoPayload = {
          provider: vodProvider,
          videoId: showcaseId('vod:' + l.key),
          status: 'READY',
          durationSec: l.dur,
        };
        await db.lesson.upsert({
          where: { id: lessonId },
          update: {
            courseId: persistedCourse.id,
            stageId,
            title: ltext(l.zh, l.en),
            summary: ltext(c.summaryZh, c.summaryEn),
            durationSec: l.dur,
            freePreview: l.preview,
            tips: l.tips,
            mistakes: l.mistakes,
            video: videoPayload,
          },
          create: {
            id: lessonId,
            courseId: persistedCourse.id,
            stageId,
            sort: lIdx,
            kind: 'VIDEO',
            title: ltext(l.zh, l.en),
            summary: ltext(c.summaryZh, c.summaryEn),
            durationSec: l.dur,
            freePreview: l.preview,
            tips: l.tips,
            mistakes: l.mistakes,
            video: videoPayload,
          },
        });
      }
    }

    // 6. Update Merchandise Products with realistic product photos
    const productMap = [
      ['tshirt', imgIds.merchApparel],
      ['hoodie', imgIds.merchApparel],
      ['pins', imgIds.awardsCover ?? imgIds.merchApparel],
      ['baton', imgIds.merchKit],
      ['bottle', imgIds.merchKit],
      ['backpack', imgIds.merchKit],
    ];
    for (const [slug, fileId] of productMap) {
      if (!fileId) continue;
      await db.$executeRaw`
        UPDATE products
        SET images = CAST(${JSON.stringify([fileId])} AS JSON), version = version + 1, updated_at = NOW(3)
        WHERE slug = ${'demo-' + slug} AND deleted_at IS NULL
      `;
    }

    // 7. Update Show & Work covers so SeasonReview, /shows, and /community SHOW cards are rich
    const workCovers = [
      [
        'work:0',
        imgIds.fieldCover ?? imgIds.showSilkBrass,
        '《晨光破晓》全编制交响行进展演',
        'Dawn Over the Field — Full Corps Show',
      ],
      [
        'work:1',
        imgIds.showPercussion,
        '《鼓动津门》室内行进打击乐剧场',
        'Pulse of Percussion — Indoor Drumline',
      ],
      [
        'work:2',
        imgIds.showSilkBrass,
        '《风起长空》旗舞与铜管融合编创',
        'Silk & Brass — Visual Ensemble',
      ],
      [
        'work:3',
        imgIds.paradeCover ?? imgIds.courseConducting,
        '《绿茵回响》行进管乐盛装巡游展演',
        'Echoes on the Avenue — Grand Marching Parade',
      ],
    ];
    for (const [wKey, cId, zh, en] of workCovers) {
      if (!cId) continue;
      await db.work.updateMany({
        where: { id: demoId(wKey) },
        data: {
          title: ltext(zh, en),
          description: ltext(
            '2026 赛季精选实况展演：展示对称几何队形变换、声部平衡与视觉旗舞齐抛。',
            '2026 Season featured field performance showcasing geometric drill and ensemble balance.',
          ),
          coverFileId: cId,
        },
      });
    }

    if (team) {
      const showcaseShows = [
        {
          sourceKey: 'showcase:dawn-over-field-2026',
          zh: '《晨光破晓》2026 赛季全编制室外展演',
          en: 'Dawn Over the Field — 2026 Outdoor Corps Production',
          themeZh: '以日出铜管圣咏引出 168 BPM 对称 X 队形冲刺',
          themeEn: 'Sunrise brass chorale building to a 168 BPM symmetrical X-drill push',
          bpm: 160,
          cover: imgIds.fieldCover,
        },
        {
          sourceKey: 'showcase:pulse-of-jinmen-2026',
          zh: '《鼓动津门》室内行进打击乐剧场',
          en: 'Pulse of Jinmen — Indoor Percussion Theatre',
          themeZh: '融合前排马林巴旋律织体与高张力鼓线横向蟹行阵列',
          themeEn: 'Front-ensemble marimba textures woven with high-tension battery drill',
          bpm: 144,
          cover: imgIds.showPercussion,
        },
      ];
      for (const s of showcaseShows) {
        await db.show.upsert({
          where: { sourceKey: s.sourceKey },
          update: {
            title: ltext(s.zh, s.en),
            theme: ltext(s.themeZh, s.themeEn),
            description: ltext(s.themeZh, s.themeEn),
            coverFileId: s.cover ?? null,
            bpm: s.bpm,
            status: 'PUBLISHED',
          },
          create: {
            id: showcaseId(s.sourceKey),
            teamId: team.id,
            seasonId: season.id,
            title: ltext(s.zh, s.en),
            theme: ltext(s.themeZh, s.themeEn),
            description: ltext(s.themeZh, s.themeEn),
            coverFileId: s.cover ?? null,
            bpm: s.bpm,
            status: 'PUBLISHED',
            source: 'ADMIN',
            sourceKey: s.sourceKey,
          },
        });
      }
    }

    // 8. Populate Public Community Q&A (within current week for Door 3!), Knowledge Cards, Clinic & Opportunities
    let seededQuestions = 0;
    if (primaryUser) {
      const square = await db.space.upsert({
        where: { code: 'marching-square' },
        update: { name: '行进艺术公开广场', status: 'ACTIVE', tier: 'PUBLIC' },
        create: {
          id: showcaseId('space:marching-square'),
          code: 'marching-square',
          name: '行进艺术公开广场',
          kind: 'SQUARE',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          tier: 'PUBLIC',
          status: 'ACTIVE',
          sort: 1,
        },
      });

      const snapshotOf = (u, roleBadge) => ({
        userId: u.id,
        displayName: u.nickname || '行进乐手',
        roleBadge,
        scopeRoles: [],
      });

      const questions = [
        {
          key: 'q-glide-brass',
          sec: 'BRASS',
          title: '8 步 5 码滑步（144 BPM）吹长音时高音区气息总是跟着脚步发抖，有什么针对性训练法？',
          body: '我们校团今年第一次排室外 8-to-5 行进曲目，站立合奏时第一小号组 G5 很稳，但一旦加上后退滑步和斜线横移，长音就会出现明显的“一步一颤”。大家平时热身是怎么把脚下滚转和横膈膜支撑隔离开的？附图是我们上周在排练场的队列走位。',
          files: imgIds.fieldCover ? [imgIds.fieldCover] : [],
          useful: 28,
          offsetMin: 95,
          answers: [
            {
              key: 'a-glide-brass-1',
              body: '核心诀窍是“脚尖先上勾 45°、膝盖不锁死、髋部走直线”：先做不吹奏的纸杯头顶滑步练习，再做“走 4 拍 + 吹 4 拍持续 F 大调音阶长音”，用手机慢动作拍号口末端有没有上下晃动，两周就能明显消除颤音。',
              useful: 19,
            },
            {
              key: 'a-glide-brass-2',
              body: '补充一点：很多同学后退步（Backward March）发抖是因为脚跟落地了！后退滑步必须全程前脚掌着地、重心微向前倾，号口保持 10° 仰角，声音立刻就平顺了。',
              useful: 11,
            },
          ],
        },
        {
          key: 'q-snare-heights',
          sec: 'PERCUSSION',
          title: '中学打击乐队 4 台小鼓 + 2 台多音鼓，如何快速统一 3 英寸 Piano 与 12 英寸重音的颗粒度？',
          body: '备战冬季室内锦标赛中！目前慢速 96 BPM 单击还能对齐，一到 132 BPM 重音移位（Accent-Tap）左右手起槌高度就开始飘，求教各团声部长日常必练的校准练习谱或对镜打卡流程。',
          files: imgIds.hallCover ? [imgIds.hallCover] : [],
          useful: 21,
          offsetMin: 180,
          answers: [
            {
              key: 'a-snare-heights-1',
              body: '建议每天排练前固定 12 分钟练《8-8-16》和《Bucks》：在鼓腔正前方拉一根荧光标高线（距鼓皮 3 英寸和 9 英寸），先关闭响弦只听鼓皮击点共鸣，录 120fps 侧面视频逐帧对齐槌珠最高点。',
              useful: 15,
            },
          ],
        },
        {
          key: 'q-guard-wind-toss',
          sec: 'COLOR_GUARD',
          title: '户外草坪侧风环境下，6 英尺配重真丝旗做 45° 抛接总是往右偏怎么修正出手点？',
          body: '室内体育馆成功率已经有 90%，但一到室外真草球场遇到 2–3 级侧风，旗面展开瞬间就会把杆尾带偏半步。请问配重块克数和左手推杆角度需要怎么微调？',
          files: imgIds.courseGuard ? [imgIds.courseGuard] : [],
          useful: 16,
          offsetMin: 260,
          answers: [
            {
              key: 'a-guard-wind-1',
              body: '户外赛场建议旗杆顶端用 1.5 英寸配重螺栓、底端用 1 英寸配重，出手瞬间右手切莫往身体外侧甩，而是严格沿着额前 45° 斜平面向上“刺出”，接杆手第一时间抓牢中心旋转点（Tab）即可稳住。',
              useful: 12,
            },
          ],
        },
      ];

      for (const q of questions) {
        const qId = showcaseId('post:' + q.key);
        const qCreatedAt = new Date(now - q.offsetMin * 60_000);
        const firstAnsId = q.answers[0] ? showcaseId('post:' + q.answers[0].key) : null;
        await db.communityPost.upsert({
          where: { id: qId },
          update: {
            title: q.title,
            body: q.body,
            structured: { sectionCode: q.sec, tags: ['行进训练', '备赛实录'] },
            fileIds: q.files,
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            usefulCount: q.useful,
            createdAt: qCreatedAt,
          },
          create: {
            id: qId,
            spaceId: square.id,
            type: 'QUESTION',
            authorUserId: primaryUser.id,
            personaSnapshot: snapshotOf(primaryUser, '声部长'),
            title: q.title,
            body: q.body,
            structured: { sectionCode: q.sec, tags: ['行进训练', '备赛实录'] },
            fileIds: q.files,
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            usefulCount: q.useful,
            createdAt: qCreatedAt,
          },
        });
        for (const [aIdx, ans] of q.answers.entries()) {
          const ansAuthor = aIdx % 2 === 0 && replyUser ? replyUser : primaryUser;
          const aId = showcaseId('post:' + ans.key);
          await db.communityPost.upsert({
            where: { id: aId },
            update: {
              body: ans.body,
              status: 'PUBLISHED',
              visibility: 'PUBLIC',
              usefulCount: ans.useful,
              createdAt: new Date(+qCreatedAt + (aIdx + 1) * 15 * 60_000),
            },
            create: {
              id: aId,
              spaceId: square.id,
              type: 'ANSWER',
              parentId: qId,
              authorUserId: ansAuthor.id,
              personaSnapshot: snapshotOf(ansAuthor, '指导教师'),
              body: ans.body,
              structured: {},
              fileIds: [],
              visibility: 'PUBLIC',
              status: 'PUBLISHED',
              usefulCount: ans.useful,
              createdAt: new Date(+qCreatedAt + (aIdx + 1) * 15 * 60_000),
            },
          });
        }
        if (firstAnsId) {
          await db.communityPost.update({
            where: { id: qId },
            data: { acceptedAnswerId: firstAnsId },
          });
        }
        seededQuestions += 1;
      }

      // Knowledge Cards for /community & /knowledge
      const cards = [
        {
          slug: 'eight-to-five-glide-step-checklist',
          title: '8 步 5 码滑步（Glide Step）五秒自检清单',
          summary: '适用于室外 5 码分线球场的标准步伐校准法：每步精确 22.5 英寸，脚跟触地滚转至前脚掌，保持腰腹核心与号口水平零起伏。',
          keyPoints: [
            '第 1 拍左脚跟正落码线，脚尖勾起约 45°',
            '第 4 拍双脚交错经过两码线正中点（2.5 码处）',
            '上半身呼吸胸廓与下半身迈步完全解耦',
          ],
          mistakes: ['步幅忽大忽小到第 7 拍才临时凑线', '重心随步伐上下弹跳导致吹奏音色抖动'],
        },
        {
          slug: 'battery-accent-tap-height-system',
          title: '行进鼓线四档起槌高度（3/6/9/12 英寸）训练规范',
          summary: '将强弱记号量化为肉眼可对齐的槌珠高度，是 6–12 人行进打击乐组实现“十鼓如一”声学清晰度的基石。',
          keyPoints: [
            '3" (p)：纯手腕微幅受控回弹，构成密集内声部底色',
            '6" (mp) / 9" (mf)：手腕主导配合手指自然开合',
            '12" (f/ff)：前臂协同发力，击皮瞬间放松绝不压死鼓皮',
          ],
          mistakes: ['重音后紧跟的弱拍未能瞬间刹回 3 英寸', '左右手预备抬槌时机不一致'],
        },
      ];
      for (const card of cards) {
        await db.knowledgeCard.upsert({
          where: { slug: card.slug },
          update: {
            title: card.title,
            summary: card.summary,
            keyPoints: card.keyPoints,
            mistakes: card.mistakes,
            gearIds: createdGearIds.slice(0, 2),
            courseIds: createdCourseIds.slice(0, 2),
            status: 'PUBLISHED',
          },
          create: {
            id: showcaseId('card:' + card.slug),
            slug: card.slug,
            title: card.title,
            summary: card.summary,
            keyPoints: card.keyPoints,
            mistakes: card.mistakes,
            demoAnchors: [],
            sourcePostIds: [],
            authorPersonIds: [],
            skillTags: [],
            gearIds: createdGearIds.slice(0, 2),
            courseIds: createdCourseIds.slice(0, 2),
            status: 'PUBLISHED',
            createdBy: primaryUser.id,
          },
        });
      }
    }

    // Clinic Session, Challenge & Opportunity for /community tabs
    await db.clinicSession.upsert({
      where: { id: showcaseId('clinic:winter-2026-drill') },
      update: {
        title: '冬季锦标赛赛前队形与打击乐对齐公开问诊（第 4 期）',
        date: new Date(now + 6 * 86_400_000),
        audience: 'PUBLIC',
        status: 'PUBLISHED',
      },
      create: {
        id: showcaseId('clinic:winter-2026-drill'),
        title: '冬季锦标赛赛前队形与打击乐对齐公开问诊（第 4 期）',
        date: new Date(now + 6 * 86_400_000),
        mode: 'ASYNC',
        expertPersonIds: [],
        audience: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });

    await db.challenge.upsert({
      where: { id: showcaseId('challenge:120bpm-glide-7days') },
      update: {
        title: '7 天 120 BPM 8-to-5 滑步与双击等高跟练打卡赛',
        kind: 'FESTIVAL',
        status: 'OPEN',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 12 * 86_400_000),
      },
      create: {
        id: showcaseId('challenge:120bpm-glide-7days'),
        title: '7 天 120 BPM 8-to-5 滑步与双击等高跟练打卡赛',
        kind: 'FESTIVAL',
        rules: '每日上传 30 秒节拍器跟练视频或完成学堂核心课打卡，连续 7 天点亮赛季训练印章。',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        sectionCode: 'PERCUSSION',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 12 * 86_400_000),
        status: 'OPEN',
      },
    });

    if (team && primaryUser) {
      await db.opportunity.upsert({
        where: { id: showcaseId('opp:winter-guard-coach-2026') },
        update: {
          title: '2026 冬季室内锦标赛青年乐团招募行进铜管分排助教与旗舞客座编导',
          status: 'OPEN',
          deadline: new Date(now + 21 * 86_400_000),
        },
        create: {
          id: showcaseId('opp:winter-guard-coach-2026'),
          posterType: 'TEAM',
          posterId: team.id,
          createdBy: primaryUser.id,
          type: 'COACH_RECRUIT',
          title: '2026 冬季室内锦标赛青年乐团招募行进铜管分排助教与旗舞客座编导',
          description: '周末集中排练（每周六日 09:00–16:30），负责铜管呼吸合奏校准与 16 人现代旗舞视觉段落细排。',
          requirements: '具备 DCI / WGI / 津宝大赛参赛或带队经验，熟悉 Pyware 队形图识读者优先。',
          regionCode: 'CN-TJ',
          startsAt: new Date(now + 5 * 86_400_000),
          endsAt: new Date(now + 45 * 86_400_000),
          compensation: '提供往返差旅补贴与联盟认证指导课时津贴',
          deadline: new Date(now + 21 * 86_400_000),
          acceptsMinors: false,
          needsGuardianConsent: false,
          status: 'OPEN',
        },
      });
    }

    // 9. Scan docs/showcase-videos/ for any Muse MP4s placed by user
    const videoDir = join(ROOT, 'docs/showcase-videos');
    const mp4Files = existsSync(videoDir)
      ? (await readdir(videoDir)).filter((f) => f.toLowerCase().endsWith('.mp4')).sort()
      : [];

    console.log(
      JSON.stringify(
        {
          ok: true,
          vodProvider,
          uploadedPhotos: Object.entries(imgIds)
            .filter(([, v]) => Boolean(v))
            .map(([k]) => k),
          upcomingEventSeeded: winterEventSlug,
          coursesSeeded: showcaseCourses.length,
          gearModelsSeeded: gearModels.length,
          communityQuestionsSeeded: seededQuestions,
          detectedMuseVideos: mp4Files,
        },
        null,
        2,
      ),
    );
  } finally {
    providers.close?.();
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
