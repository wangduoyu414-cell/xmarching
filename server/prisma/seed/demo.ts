import { seedKnowledgeDemo } from './demo-knowledge';
import { seedMarketDemo } from './demo-market';
import { seedAssessmentsDemo } from './demo-assessments';
import { seedAlumniDemo } from './demo-alumni';
import { seedEventOperationsDemo } from './demo-event-operations';
import { seedCompanionDemo } from './demo-companion';
import { seedInquiriesDemo } from './demo-inquiries';
import { seedContentPacksDemo } from './demo-content-packs';
import { seedResumeDemo } from './demo-resume';
import { seedSettlementsDemo } from './demo-settlements';
import { seedImDemo } from './demo-im';
import { seedLiveDemo } from './demo-live';
import { seedChecklistsDemo } from './demo-checklists';
import { seedOpportunitiesDemo } from './demo-opportunities';
import { seedMatchingDemo } from './demo-matching';
import argon2 from 'argon2';
import { nextNumber } from '../../src/common/concurrency';
import { encrypt } from '../../src/common/crypto';
import { Env } from '../../src/config/env';
import { identityHash, maskIdentity, membershipEnd } from '../../src/domain/memberships/identity';
import { LeaderPosition, Prisma, PrismaClient } from '../../src/generated/prisma/client';
import { seedAnalyticsDemo } from './demo-analytics';
import { seedAnnualDemo } from './demo-annual';
import { DemoAssets, demoId, ltext } from './demo-assets';
import { seedCampsDemo } from './demo-camps';
import { seedCheckInsDemo } from './demo-checkins';
import { seedClaimsDemo } from './demo-claims';
import { seedCommunityDemo } from './demo-community';
import { seedGearDemo } from './demo-gear';
import { seedOrgBillingDemo } from './demo-org-billing';
import { seedCurriculumDemo } from './demo-curriculum';
import { upgradeDemoArtwork } from './demo-daytime';
import { seedGraphDemo } from './demo-graph';
import { seedHomeworkDemo } from './demo-homework';
import { seedIdentityDemo } from './demo-identity';
import { seedLearningCommerceDemo } from './demo-learning-commerce';
import { seedOperationsDemo } from './demo-operations';
import { seedPolicyDemo } from './demo-policies';
import { seedDemoReview } from './demo-review';
import { seedSchoolsDemo } from './demo-schools';
import { seedDemoTransactions } from './demo-transactions';
import { refreshSeedContent } from './refresh-content';
import { seedSourceContent, sourceExpertId } from './source-content';
export function demoEnabled(env = process.env) {
  if (env.SEED_DEMO !== 'true') return false;
  if (!['development', 'test'].includes(env.NODE_ENV ?? ''))
    throw new Error('SEED_DEMO is restricted to explicit development/test environments');
  return true;
}
const legacyNotice = ltext(
  '<ul><li>所有参赛团队必须在赛事开始前至少60天完成在线报名及费用缴纳。</li><li>联盟会员可享报名费8.5折优惠，请在报名时提供会员编号。</li><li>如因不可抗力导致赛事取消，提供全额退款或顺延至下一赛季的选项。</li><li>国际参赛团队需自行负责签证办理，联盟提供必要的邀请函支持。</li></ul>',
  '<ul><li>Complete registration and payment at least 60 days before the event.</li><li>Members receive a 15% discount with their membership number.</li><li>Cancelled events due to force majeure offer a full refund or transfer to the next season.</li><li>International teams arrange their own visas; invitation letters are available.</li></ul>',
);
const notice = ltext(
  '<p>请查阅各场赛事的章程，核对报名方式、收费标准与截止日期。联系组委会报名的赛事按其章程办理。</p>',
  '<p>Check each event’s rules for entry instructions, fees and deadlines. For events accepting entries through the organizer, follow the organizer’s instructions.</p>',
);
const demoBody = ltext(
  '<p>开发演示内容，用于页面展示与接口验收。正式发布前请替换为经审核的内容。</p>',
  '<p>Development demo content for display and integration testing. Replace with reviewed content before launch.</p>',
);
export async function seedDemo(db: PrismaClient, adminId: string) {
  if (!demoEnabled()) return;
  const env = new Env(),
    assets = new DemoAssets(db, env, adminId),
    now = new Date();
  const by = { createdBy: adminId, updatedBy: adminId };
  try {
    const stage = await assets.file('stage.jpg');
    // Never replace an editor's existing season or current-season selection on reruns.
    const season = await db.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('season-current',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
      const hasCurrent = await tx.season.count({ where: { isCurrent: true, deletedAt: null } });
      return tx.season.upsert({
        where: { year: 2026 },
        update: {},
        create: {
          id: demoId('season:2026'),
          year: 2026,
          name: ltext('2026赛季', '2026 Season'),
          isCurrent: !hasCurrent,
          notice,
          scheduleNote: ltext(
            '下半年赛事日程正在最终确认中，敬请期待。',
            'The second-half schedule is being finalized.',
          ),
          status: 'PUBLISHED',
          ...by,
        },
      });
    });
    await db.season.updateMany({
      where: { id: demoId('season:2026'), notice: { equals: legacyNotice } },
      data: { notice, version: { increment: 1 } },
    });
    await db.season.upsert({
      where: { year: 2027 },
      update: {},
      create: {
        id: demoId('season:2027'),
        year: 2027,
        name: ltext('2027赛季', '2027 Season'),
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'DRAFT',
        ...by,
      },
    });
    const events = [
      [
        'asia-indoor-2026',
        '亚洲室内邀请赛',
        'Asian Indoor Invitational',
        '2026-02-15T09:00:00+08:00',
        'CN',
        '上海',
        'Shanghai',
        'Asia/Shanghai',
      ],
      [
        'europe-marching-2026',
        '欧洲行进艺术锦标赛',
        'European Marching Arts Championship',
        '2026-05-20T09:00:00+02:00',
        'NL',
        '凯尔克拉德',
        'Kerkrade',
        'Europe/Amsterdam',
      ],
      [
        'north-america-2026',
        '北美夏季巡回赛首站',
        'North American Summer Tour Opening',
        '2026-06-12T09:00:00-04:00',
        'US',
        '印第安纳波利斯',
        'Indianapolis',
        'America/Indiana/Indianapolis',
      ],
      [
        'future-online-demo',
        '未来在线报名演示赛',
        'Future Online Registration Demo',
        new Date(+now + 90 * 86400000).toISOString(),
        'CN',
        '上海',
        'Shanghai',
        'Asia/Shanghai',
      ],
    ];
    let futureEventId = '';
    for (const [
      index,
      [slug, zh, en, date, country, cityZh, cityEn, timezone],
    ] of events.entries()) {
      const startAt = new Date(date),
        endAt = new Date(+startAt + 8 * 3600000);
      const event = await db.event.upsert({
        where: { slug: 'demo-' + slug },
        update: {},
        create: {
          id: demoId('event:' + slug),
          slug: 'demo-' + slug,
          seasonId: season.id,
          name: ltext(zh, en),
          summary: ltext('开发演示赛事', 'Development demonstration event'),
          description: demoBody,
          coverFileId: stage,
          startAt,
          endAt,
          timezone,
          country,
          city: ltext(cityZh, cityEn),
          venue: {
            name: ltext('演示场馆', 'Demo venue'),
            address: ltext('地址待确认', 'Address to be confirmed'),
            lat: null,
            lng: null,
          },
          divisions: [],
          priceBase: 100000,
          priceOverrides: {},
          feeUnit: 'PER_TEAM',
          feeNote: ltext('仅为验收演示金额', 'Test price only'),
          registrationMode: 'ONLINE',
          registrationOpensAt:
            index === 2
              ? null
              : new Date(index === 3 ? +now - 86400000 : +startAt - 120 * 86400000),
          registrationClosesAt: index === 2 ? null : new Date(+startAt - 60 * 86400000),
          allowInvitationLetter: true,
          notes: notice,
          featured: index === 3,
          status: 'PUBLISHED',
          publishedAt: now,
          seo: { title: {}, description: {} },
          ...by,
        },
      });
      if (index === 3) futureEventId = event.id;
    }
    const articles = [
      [
        'season-registration',
        'NEWS',
        '2026赛季全球报名通道正式开启',
        '2026 season registration is open worldwide',
        '2026-06-15',
        'news-1.jpg',
      ],
      [
        'new-experts',
        'NEWS',
        '专家团队扩充：欢迎5位国际大师加入名人堂',
        'Five international experts join the Hall of Fame',
        '2026-06-10',
        'news-2.jpg',
      ],
      [
        'summer-study-news',
        'NEWS',
        '夏季国际研学营：探索行进艺术的发源地',
        'Summer study tour: explore the roots of marching arts',
        '2026-06-05',
        'news-3.jpg',
      ],
      [
        'season-notice',
        'ANNOUNCEMENT',
        '2026赛季参赛须知发布',
        '2026 season participation notice',
        '2026-06-01',
        'news-1.jpg',
      ],
      [
        'demo-notice',
        'ANNOUNCEMENT',
        '开发演示站点说明',
        'Development demo site notice',
        '2026-06-02',
        'news-2.jpg',
      ],
      [
        'basic-training',
        'TRAINING',
        '行进乐团基础训练营',
        'Marching band fundamentals camp',
        '2026-06-03',
        'news-3.jpg',
      ],
      [
        'online-training',
        'TRAINING',
        '在线报名训练营（演示）',
        'Online registration training camp (demo)',
        '2026-11-28',
        'news-3.jpg',
      ],
      [
        'advanced-workshop',
        'TRAINING',
        '评审与编排进阶工作坊',
        'Advanced judging and drill workshop',
        '2026-06-04',
        'news-2.jpg',
      ],
      [
        'summer-study-tour',
        'STUDY_TOUR',
        '暑期国际研学营',
        'International summer study tour',
        '2026-06-05',
        'news-3.jpg',
      ],
    ];
    let firstNewsId = '';
    for (const [index, [slug, categoryCode, zh, en, date, photo]] of articles.entries()) {
      const row = await db.article.upsert({
        where: { slug: 'demo-' + slug },
        update: {},
        create: {
          id: demoId('article:' + slug),
          slug: 'demo-' + slug,
          categoryCode,
          seasonId: season.id,
          title: ltext(zh, en),
          summary: ltext(
            '来自设计稿的开发示例，请在上线前审核替换。',
            'Development sample; review and replace before launch.',
          ),
          content: demoBody,
          coverFileId: await assets.file(photo),
          tags: ['demo'],
          pinned: index === 0,
          status: 'PUBLISHED',
          publishedAt: new Date(date + 'T00:00:00+08:00'),
          seo: { title: {}, description: {} },
          ...(['TRAINING', 'STUDY_TOUR'].includes(categoryCode)
            ? {
                activity: {
                  startAt: new Date(+now + 21 * 86400000).toISOString(),
                  endAt: new Date(+now + 23 * 86400000).toISOString(),
                  timezone: 'Asia/Shanghai',
                  location: ltext('演示地点', 'Demo location'),
                  priceBase: null,
                  priceOverrides: {},
                  quota: slug === 'online-training' ? 50 : null,
                  ...(slug === 'online-training'
                    ? {
                        registrationMode: 'ONLINE',
                        registrationClosesAt: new Date(+now + 14 * 86400000).toISOString(),
                        collectParticipants: true,
                        maxPerEnrollment: 5,
                        priceBase: 0,
                      }
                    : {}),
                },
              }
            : {}),
          ...by,
        },
      });
      if (!index) firstNewsId = row.id;
    }
    const bases = [
      [
        'shanghai',
        '亚洲·上海训练基地',
        'Asia · Shanghai Training Base',
        '亚洲',
        'Asia',
        31.2304,
        121.4737,
      ],
      [
        'amsterdam',
        '欧洲·阿姆斯特丹艺术中心',
        'Europe · Amsterdam Arts Center',
        '欧洲',
        'Europe',
        52.3676,
        4.9041,
      ],
      [
        'indianapolis',
        '北美·印第安纳波利斯总部',
        'North America · Indianapolis Headquarters',
        '北美',
        'North America',
        39.7684,
        -86.1581,
      ],
    ] as const;
    for (const [sort, [key, zh, en, regionZh, regionEn, lat, lng]] of bases.entries())
      await db.base.upsert({
        where: { slug: 'demo-' + key },
        update: {},
        create: {
          id: demoId('base:' + key),
          slug: 'demo-' + key,
          name: ltext(zh, en),
          region: ltext(regionZh, regionEn),
          coverFileId: await assets.file('base-' + key + '.jpg'),
          gallery: [],
          summary: ltext('设计稿训练基地示例', 'Training base from the design draft'),
          content: demoBody,
          address: ltext('详细地址待确认', 'Address to be confirmed'),
          lat,
          lng,
          status: 'PUBLISHED',
          sort,
          ...by,
        },
      });
    const leaders: [string, string, string, LeaderPosition, string, string, string][] = [
      ['张伟', 'Zhang Wei', 'CN', 'PRESIDENT', '林杭', '浙江', 'CN-ZJ'],
      ['Sarah Johnson', 'Sarah Johnson', 'US', 'VICE_PRESIDENT', '陈甬', '浙江', 'CN-ZJ'],
      ['李明', 'Li Ming', 'CN', 'SECRETARY_GENERAL', '周苏', '江苏', 'CN-JS'],
      ['Michael Brown', 'Michael Brown', 'GB', 'DEPUTY_SECRETARY_GENERAL', '王宁', '江苏', 'CN-JS'],
      ['王芳', 'Wang Fang', 'CN', 'COUNCIL', '李粤', '广东', 'CN-GD'],
      ['David Garcia', 'David Garcia', 'ES', 'COUNCIL', '赵蜀', '四川', 'CN-SC'],
      ['田中一郎', 'Ichiro Tanaka', 'JP', 'COUNCIL', '吴鲁', '山东', 'CN-SD'],
      ['Elena Petrova', 'Elena Petrova', 'RU', 'COUNCIL', '郑齐', '山东', 'CN-SD'],
    ];
    for (const [
      sort,
      [oldZh, key, oldCountry, oldPosition, name, region, regionCode],
    ] of leaders.entries()) {
      const id = demoId('leader:' + key),
        data = {
          name: ltext(name + '（演示）', 'Demo representative ' + (sort + 1)),
          country: 'CN',
          position: 'COUNCIL' as const,
          positionLabel: ltext('区域理事', 'Regional council member'),
          region: ltext(region, regionCode),
          regionCode,
          bio: ltext('虚构演示人物，仅用于页面验收。', 'Fictional demo person for page testing.'),
        };
      await db.leader.upsert({
        where: { id },
        update: {},
        create: { id, ...data, enabled: true, sort, ...by },
      });
      // Only replace untouched legacy fixtures; retain all editorial changes on reruns.
      await db.leader.updateMany({
        where: {
          id,
          version: 0,
          name: { equals: ltext(oldZh, key) },
          country: oldCountry,
          position: oldPosition,
          regionCode: null,
          deletedAt: null,
        },
        data: { ...data, version: { increment: 1 } },
      });
    }
    const experts = [
      [
        'Michael Johnson',
        'US',
        '印第安纳波利斯',
        'Indianapolis',
        'VISUAL',
        'DCI资深视觉评委',
        'DCI senior visual judge',
        'expert-michael.jpg',
      ],
      [
        'Sarah Chen',
        'CN',
        '上海',
        'Shanghai',
        'BRASS_WOODWIND',
        '国际管乐协会理事',
        'International band association council member',
        'expert-sarah.jpg',
      ],
      [
        'David Müller',
        'DE',
        '柏林',
        'Berlin',
        'JUDGING',
        'WMC凯尔克拉德艺术总监',
        'WMC Kerkrade artistic director',
        'expert-david.jpg',
      ],
      [
        'Elena Rossi',
        'IT',
        '罗马',
        'Rome',
        'PERCUSSION',
        '打击乐教学专家',
        'Percussion education specialist',
        'expert-elena.jpg',
      ],
      [
        'Kenji Sato',
        'JP',
        '东京',
        'Tokyo',
        'MUSIC_ARRANGING',
        '行进管乐编舞大师',
        'Marching band choreography master',
        'expert-kenji.jpg',
      ],
      [
        'Robert Williams',
        'US',
        '印第安纳波利斯',
        'Indianapolis',
        'PERCUSSION',
        'DCI名人堂成员',
        'DCI Hall of Fame member',
        'avatar.png',
      ],
      [
        'Maria Garcia',
        'ES',
        '马德里',
        'Madrid',
        'VISUAL',
        '欧洲行进艺术锦标赛评委',
        'European marching arts championship judge',
        'avatar.png',
      ],
      [
        '李明',
        'CN',
        '北京',
        'Beijing',
        'BRASS_WOODWIND',
        '国家一级指挥',
        'National first-class conductor',
        'avatar.png',
      ],
      [
        'James O’Connor',
        'GB',
        '伦敦',
        'London',
        'DRILL_DESIGN',
        '国际行进教练协会主席',
        'International marching coaches association president',
        'avatar.png',
      ],
    ];
    for (const [
      sort,
      [name, country, cityZh, cityEn, specialty, titleZh, titleEn, photo],
    ] of experts.entries())
      await db.expert.upsert({
        where: { id: demoId('expert:' + name) },
        update: {},
        create: {
          id: demoId('expert:' + name),
          name: ltext(name, name === '李明' ? 'Li Ming' : name),
          photoFileId: await assets.file(photo),
          country,
          city: ltext(cityZh, cityEn),
          specialties: [specialty],
          title: ltext(titleZh, titleEn),
          bio: demoBody,
          featured: sort < 5,
          status: 'PUBLISHED',
          sort,
          ...by,
        },
      });
    await seedSourceContent(db, assets, season.id, adminId);
    await db.event.updateMany({
      where: {
        slug: 'jinbao-2026',
        coverFileId: demoId('asset:CONTENT_IMAGE:jinbao-cover.jpg'),
        allianceRole: 'HOST',
        OR: [
          { organizer: { equals: Prisma.DbNull } },
          { organizer: { equals: Prisma.JsonNull } },
          { organizer: { equals: {} } },
        ],
      },
      data: {
        allianceRole: 'CO_ORGANIZER',
        organizer: ltext('津宝音乐嘉年华组委会', 'Jinbao Music Carnival Organizing Committee'),
        version: { increment: 1 },
      },
    });
    // Retire only untouched records generated by the older development fixture.
    await db.aboutStat.updateMany({
      where: {
        version: 0,
        enabled: true,
        OR: [
          { id: demoId('stat:members'), value: '150+' },
          { id: demoId('stat:countries'), value: '30+' },
        ],
      },
      data: { enabled: false, version: { increment: 1 } },
    });
    await db.partner.updateMany({
      where: {
        id: {
          in: ['WGI', 'DCI', 'BOA', 'MEI', 'Yamaha', 'Pearl', 'Ludwig'].map((name) =>
            demoId('partner:' + name),
          ),
        },
        version: 0,
        enabled: true,
      },
      data: { enabled: false, version: { increment: 1 } },
    });
    await db.customerService.upsert({
      where: { id: demoId('service') },
      update: {},
      create: {
        id: demoId('service'),
        name: ltext('开发演示客服', 'Demo customer service'),
        phone: '+1 (555) 123-4567',
        email: 'info@xmarching.org',
        wechatId: 'demo-only',
        wechatQrFileId: await assets.file('qr-demo.jpg', 'QR_CODE'),
        languages: ['zh-CN', 'en'],
        scenes: ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP'],
        workingHours: ltext('工作日9:00–18:00（演示）', 'Weekdays 09:00–18:00 (demo)'),
        autoReply: ltext(
          '请联系{name}，邮箱{email}，电话{phone}。仅为演示联系方式。',
          'Contact {name} at {email} or {phone}. Demo contact details only.',
        ),
        enabled: true,
        ...by,
      },
    });
    await db.customerService.upsert({
      where: { id: demoId('service:scene-links') },
      update: {},
      create: {
        id: demoId('service:scene-links'),
        name: ltext('客服场景配置示例（未接账号）', 'Service link example (not connected)'),
        languages: ['zh-CN', 'en'],
        scenes: ['SHOP', 'TRAINING', 'COURSE', 'ORG'],
        workingHours: {},
        autoReply: {},
        enabled: false,
        serviceUrl: 'https://work.weixin.qq.com/kfid/demo-only?enc_scene=DEMO',
        sceneParamTemplate: '{scene}:{targetId}',
        ...by,
      },
    });

    for (const [key, photo, linkType, linkTarget, zh, en] of [
      [
        'event',
        'hero.jpg',
        'EVENT',
        futureEventId,
        '行进艺术，从这里出发',
        'Your marching arts journey starts here',
      ],
      ['news', 'news-1.jpg', 'ARTICLE', firstNewsId, '2026赛季资讯', '2026 season news'],
    ] as const) {
      const file = await assets.file(photo, 'BANNER_IMAGE');
      await db.banner.upsert({
        where: { id: demoId('banner:' + key) },
        update: {},
        create: {
          id: demoId('banner:' + key),
          position: 'HOME_HERO',
          title: ltext(zh, en),
          subtitle: ltext('开发演示', 'Development demo'),
          imagePc: { 'zh-CN': file, en: file },
          imageMobile: { 'zh-CN': file, en: file },
          linkType,
          linkTarget,
          openInNewTab: false,
          enabled: true,
          ...by,
        },
      });
    }
    await seedProducts(db, assets, adminId);
    await upgradeDemoArtwork(db, assets);
    await seedUsers(db, env, adminId, now);
    await seedIdentityDemo(db, adminId);
    await seedPolicyDemo(db, adminId);
    await seedOperationsDemo(db, adminId);
    await seedSchoolsDemo(db, adminId);
    await seedGraphDemo(db, adminId, season.id);
    await seedClaimsDemo(db, env);
    await seedAnnualDemo(db, season.year);
    await seedCurriculumDemo(db);
    await seedCheckInsDemo(db);
    await seedHomeworkDemo(db, adminId);
    await seedCampsDemo(db, adminId);
    await seedLearningCommerceDemo(db);
    await seedCommunityDemo(db);
    await seedGearDemo(db);
    await seedOrgBillingDemo(db);
    await seedMatchingDemo(db);
    await seedOpportunitiesDemo(db);
    await seedChecklistsDemo(db);
    await seedLiveDemo(db, adminId);
    await seedImDemo(db, adminId);
    await seedCompanionDemo(db, adminId);
    await seedKnowledgeDemo(db, adminId);
    await seedInquiriesDemo(db);
    await seedContentPacksDemo(db);
    await seedResumeDemo(db, adminId);
    await seedSettlementsDemo(db);
    await seedEventOperationsDemo(db, adminId);
    await seedAnalyticsDemo(db, adminId);
    await seedAlumniDemo(db, adminId);
    await seedAssessmentsDemo(db);
    await seedMarketDemo(db);
    await seedDemoTransactions(db, now);
    await seedDemoReview(db, adminId, season.id, stage, now);
    // Publish the built-in About placeholder only if it has never been published or edited.
    await db.$transaction(async (tx) => {
      const page = await tx.page.findUnique({ where: { key: 'ABOUT_INTRO' } });
      if (!page || page.currentVersion || page.version) return;
      const title = ltext('联结世界，舞动行进', 'Connecting the world through marching arts');
      await tx.pageVersion.create({
        data: {
          id: demoId('page:about'),
          pageKey: page.key,
          versionNo: 1,
          title,
          content: demoBody,
          requireReconsent: false,
          publishedAt: now,
          publishedBy: adminId,
        },
      });
      await tx.page.update({
        where: { key: page.key },
        data: {
          title,
          content: demoBody,
          currentVersion: 1,
          publishedAt: now,
          version: { increment: 1 },
          updatedBy: adminId,
        },
      });
    });
    await refreshSeedContent(
      env,
      [
        'site',
        'home',
        'seasons',
        'events',
        'articles',
        'about',
        'experts',
        'partners',
        'banners',
        'products',
        'product-categories',
        'customer-services',
        'pages',
        'teams',
        'works',
        'votes',
        'rankings',
        'season:2026',
        'event:jinbao-2026',
        'expert:' + sourceExpertId,
      ],
      'demo-search-rebuild',
    );
  } finally {
    assets.close();
  }
}
async function seedProducts(db: PrismaClient, assets: DemoAssets, adminId: string) {
  const by = { createdBy: adminId, updatedBy: adminId };
  const categoryIds: Record<string, string> = {};
  for (const [sort, [slug, zh, en]] of [
    ['apparel', '服装', 'Apparel'],
    ['souvenirs', '纪念品', 'Souvenirs'],
    ['accessories', '配件', 'Accessories'],
    ['limited', '限定版', 'Limited Edition'],
  ].entries()) {
    const row = await db.productCategory.upsert({
      where: { slug: 'demo-' + slug },
      update: {},
      create: {
        id: demoId('category:' + slug),
        slug: 'demo-' + slug,
        name: ltext(zh, en),
        enabled: true,
        sort,
        ...by,
      },
    });
    categoryIds[slug] = row.id;
  }
  for (const [sort, [key, category, zh, en, price, sized]] of [
    ['tshirt', 'apparel', '2026赛季官方纪念T恤', '2026 Season Official T-shirt', 19900, true],
    [
      'baton',
      'limited',
      '专业级行进指挥棒（限定版）',
      'Professional Marching Baton (Limited Edition)',
      89900,
      false,
    ],
    ['bottle', 'accessories', '联盟定制运动水壶750ml', 'Alliance Sports Bottle 750ml', 7900, false],
    ['hoodie', 'apparel', '国际研学营同款连帽衫', 'International Study Camp Hoodie', 35900, true],
    ['pins', 'souvenirs', '经典徽章套装（一套5枚）', 'Classic Pin Set (5 pieces)', 12900, false],
    [
      'backpack',
      'accessories',
      '多功能行进艺术双肩包',
      'Multifunction Marching Arts Backpack',
      49900,
      false,
    ],
  ].entries()) {
    const name = String(key),
      categoryId = categoryIds[String(category)];
    const photo = await assets.file('product-' + name + '.jpg'),
      sizes = ['S', 'M', 'L', 'XL'];
    const specs = sized
      ? [
          {
            code: 'SIZE',
            name: ltext('尺码', 'Size'),
            values: sizes.map((code) => ({ code, name: ltext(code, code) })),
          },
        ]
      : [];
    await db.$transaction(async (tx) => {
      const slug = 'demo-' + name;
      // Do not append SKUs or restore stock after an editor changes an existing demo product.
      if (await tx.product.findUnique({ where: { slug } })) return;
      const productId = demoId('product:' + name);
      await tx.product.create({
        data: {
          id: productId,
          slug,
          categoryId,
          name: ltext(String(zh), String(en)),
          subtitle: ltext('开发演示商品', 'Development demo product'),
          images: [photo],
          description: demoBody,
          badges: sort === 0 ? ['NEW'] : [],
          specs,
          status: 'ON_SALE',
          minPriceBase: Number(price),
          seo: { title: {}, description: {} },
          sort,
          ...by,
        },
      });
      for (const [skuSort, size] of (sized ? sizes : ['DEFAULT']).entries()) {
        const skuId = demoId('sku:' + name + ':' + size);
        await tx.productSku.create({
          data: {
            id: skuId,
            productId,
            skuCode: 'DEMO-' + name.toUpperCase() + '-' + size,
            specValues: sized ? { SIZE: size } : {},
            specKey: sized ? 'SIZE=' + size : '',
            priceBase: Number(price),
            priceOverrides: {},
            stock: 100,
            enabled: true,
            sort: skuSort,
          },
        });
        await tx.inventoryLog.create({
          data: {
            id: demoId('stock:' + name + ':' + size),
            skuId,
            delta: 100,
            stockAfter: 100,
            reason: 'ADMIN_ADJUST',
            adminId,
            remark: 'Development demo initial stock',
          },
        });
      }
    });
  }
}
async function seedUsers(db: PrismaClient, env: Env, adminId: string, now: Date) {
  const hash = await argon2.hash('DemoPass1234!');
  const level = await db.membershipLevel.findUniqueOrThrow({ where: { code: 'REGULAR' } });
  for (const [index, kind] of ['approved', 'pending', 'minor'].entries()) {
    const userId = demoId('user:' + kind),
      email = kind + '@demo.example.test';
    await db.$transaction(async (tx) => {
      if (await tx.user.findUnique({ where: { id: userId } })) return;
      const birth = new Date(now);
      birth.setUTCFullYear(birth.getUTCFullYear() - (kind === 'minor' ? 13 : 30));
      await tx.user.create({
        data: {
          id: userId,
          nickname: 'Demo ' + kind,
          realName: '演示用户' + (index + 1),
          email,
          verifiedEmailKey: email,
          emailVerifiedAt: now,
          passwordHash: hash,
          birthDate: birth,
          country: 'CN',
          region: 'Shanghai',
          occupation: 'Demo musician',
          locale: 'zh-CN',
          currency: 'CNY',
          status: 'ACTIVE',
          isMinor: kind === 'minor',
          ...(kind === 'minor'
            ? { guardianName: '演示监护人', guardianPhone: '+15551234567', guardianConsentAt: now }
            : {}),
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      for (const docKey of [
        'USER_AGREEMENT',
        'PRIVACY_POLICY',
        ...(kind === 'minor' ? ['GUARDIAN_NOTICE'] : []),
      ] as ('USER_AGREEMENT' | 'PRIVACY_POLICY' | 'GUARDIAN_NOTICE')[]) {
        const page = await tx.page.findUniqueOrThrow({ where: { key: docKey } });
        await tx.consent.create({
          data: {
            id: demoId('consent:' + kind + ':' + docKey),
            userId,
            docKey,
            version: page.currentVersion,
            locale: 'zh-CN',
            acceptedAt: now,
            ip: '127.0.0.1',
            ua: 'demo-seed',
          },
        });
      }
      if (kind === 'minor') return;
      const identity = 'DEMO' + (index ? 'PENDING' : 'APPROVED'),
        encrypted = encrypt(identity, env),
        separator = encrypted.indexOf(':'),
        identityKey = identityHash('PASSPORT', identity, env),
        memberId = demoId('membership:' + kind);
      const consentVersions: Record<string, number> = {};
      for (const docKey of ['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'] as const) {
        const page = await tx.page.findUniqueOrThrow({ where: { key: docKey } });
        consentVersions[docKey] = page.currentVersion;
        await tx.consent.create({
          data: {
            id: demoId('consent:' + kind + ':' + docKey),
            userId,
            docKey,
            version: page.currentVersion,
            locale: 'zh-CN',
            acceptedAt: now,
            ip: '127.0.0.1',
            ua: 'demo-seed',
          },
        });
      }
      const status = kind === 'approved' ? 'APPROVED' : 'PENDING';
      await tx.membership.create({
        data: {
          id: memberId,
          userId,
          levelId: level.id,
          type: 'INDIVIDUAL',
          role: 'ENTHUSIAST',
          realName: '演示用户' + (index + 1),
          idType: 'PASSPORT',
          idNumberCipher: encrypted.slice(separator + 1),
          idNumberKeyVersion: Number(encrypted.slice(0, separator)),
          idNumberHash: identityKey,
          idNumberMasked: maskIdentity('PASSPORT', identity),
          email,
          country: 'CN',
          region: 'Shanghai',
          occupation: 'Demo musician',
          status,
          activeKey: userId,
          activeIdHash: identityKey,
          consentVersions,
          submittedAt: now,
          ...(status === 'APPROVED'
            ? {
                memberNo: await nextNumber(tx, 'member', now),
                validFrom: now,
                validTo: membershipEnd(now, 12),
                reviewedBy: adminId,
                reviewedAt: now,
              }
            : {}),
        },
      });
      await tx.statusLog.create({
        data: {
          id: demoId('membership-log:' + kind),
          entityType: 'MEMBERSHIP',
          entityId: memberId,
          toStatus: status,
          action: 'DEMO_SEED',
          actorType: 'SYSTEM',
          remark: 'Development demo fixture',
        },
      });
    });
  }
}
