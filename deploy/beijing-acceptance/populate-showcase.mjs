#!/usr/bin/env node
/**
 * XMarching 全站真实感素材（摄影图 + 19 条 Muse MP4 视频）+ 统一验收账号一键幂等灌入脚本
 *
 * 支持在本地开发机或北京验收站 api 容器内运行：
 *   SHOWCASE_ADMIN_PASSWORD=… SHOWCASE_MEMBER_PASSWORD=… node populate-showcase.mjs \
 *     --allow-acceptance --art-dir /tmp/showcase-art --video-dir /tmp/showcase-videos
 *
 * 口令安全约束：
 *   - 脚本不内置任何口令。后台管理员口令取自环境变量 SHOWCASE_ADMIN_PASSWORD，公开站演示用户
 *     口令取自 SHOWCASE_MEMBER_PASSWORD；两者都必须至少 16 位，不得是常见弱口令或由常见弱口令
 *     重复拼接而成，且两者不得相同。启动时先校验，任一缺失或不合规即拒绝运行（不连库、不写数据），
 *     提示中不回显口令值；
 *   - 已存在的后台管理员默认不重置口令，也不动两步验证、登录锁定、账号状态与删除标记；仅显式
 *     传入 --reset-admin-password 时才重置其口令（同时清零失败次数、解除锁定并要求首次登录改密）；
 *   - 新建后台管理员首次登录须改密；脚本所有输出都不打印口令。
 *
 * 安全约束：
 *   - 本机只允许独立 xmarching_showcase、模拟点播和本机对象存储。默认拒绝在非本机库运行，必须显式传入 --allow-acceptance；
 *   - 严禁修改或清空已有业务订单/交易/审计记录，全部采用幂等 upsert / updateMany；
 *   - 仅开启展示/社区/学堂/互动类非付费特性开关，不开启外部付费支付、真实 OAuth 或第三方推送通道。
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {
    allowAcceptance: false,
    resetAdminPassword: false,
    artDir: '',
    videoDir: '',
    serverDir: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--allow-acceptance') out.allowAcceptance = true;
    else if(a==='--keep-bucket-policy') out.keepBucketPolicy=true;
    else if (a === '--reset-admin-password') out.resetAdminPassword = true;
    else if (a === '--art-dir') out.artDir = argv[++i] ?? '';
    else if (a === '--video-dir') out.videoDir = argv[++i] ?? '';
    else if (a === '--server-dir') out.serverDir = argv[++i] ?? '';
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

// 口令校验：必须在加载服务端模块、创建任何数据库连接之前完成；提示中绝不回显口令值。
const SHOWCASE_PASSWORD_MIN_LENGTH = 16;
const SHOWCASE_WEAK_TOKENS = ['2026', 'admin', 'password', '12345678'];

function isWeakShowcasePassword(password) {
  const normalized = password.toLowerCase();
  if (SHOWCASE_WEAK_TOKENS.includes(normalized)) return true;
  const compact = normalized.replace(/[^a-z0-9]/g, '');
  if (!compact) return false;
  for (const token of SHOWCASE_WEAK_TOKENS) {
    const repeated = token.repeat(Math.ceil(compact.length / token.length));
    if (compact.length > token.length && compact === repeated.slice(0, compact.length)) {
      return true;
    }
  }
  return new RegExp(`^(${SHOWCASE_WEAK_TOKENS.join('|')})+$`).test(compact);
}

function validateShowcasePasswords() {
  const adminPassword = process.env.SHOWCASE_ADMIN_PASSWORD ?? '';
  const memberPassword = process.env.SHOWCASE_MEMBER_PASSWORD ?? '';
  const problems = [];
  const entries = [
    ['SHOWCASE_ADMIN_PASSWORD', adminPassword],
    ['SHOWCASE_MEMBER_PASSWORD', memberPassword],
  ];
  for (const [name, value] of entries) {
    if (!value) {
      problems.push(`缺少环境变量 ${name}`);
    } else if (value.length < SHOWCASE_PASSWORD_MIN_LENGTH) {
      problems.push(`${name} 长度不足 ${SHOWCASE_PASSWORD_MIN_LENGTH} 位`);
    } else if (isWeakShowcasePassword(value)) {
      problems.push(`${name} 是常见弱口令，或由常见弱口令重复拼接而成`);
    }
  }
  if (adminPassword && memberPassword && adminPassword === memberPassword) {
    problems.push('SHOWCASE_ADMIN_PASSWORD 与 SHOWCASE_MEMBER_PASSWORD 不能相同');
  }
  if (problems.length > 0) {
    console.error('拒绝运行：展示脚本口令校验未通过，未连接数据库、未写入任何数据。');
    for (const problem of problems) console.error(`- ${problem}`);
    console.error(
      `请设置至少 ${SHOWCASE_PASSWORD_MIN_LENGTH} 位的非弱口令环境变量后再运行` +
        '（后台管理员与公开站演示用户须分别设置，且不得相同）。',
    );
    process.exit(1);
  }
  return { adminPassword, memberPassword };
}

const { adminPassword, memberPassword } = validateShowcasePasswords();

const SERVER_DIR = args.serverDir
  ? resolve(args.serverDir)
  : existsSync('/app/server/package.json')
    ? '/app/server'
    : resolve(__dirname, '../../server');

const ART_DIR = args.artDir
  ? resolve(args.artDir)
  : resolve(__dirname, '../../apps/web/public');
const VIDEO_DIR = args.videoDir
  ? resolve(args.videoDir)
  : resolve(__dirname, '../../docs/showcase-videos');

const requireServer = createRequire(join(SERVER_DIR, 'package.json'));
const dotenv = requireServer('dotenv');
const argon2 = requireServer('argon2');
const { PutBucketPolicyCommand, PutObjectCommand, HeadObjectCommand } = requireServer('@aws-sdk/client-s3');
const { imageSize } = requireServer('image-size');

if (existsSync(join(SERVER_DIR, '.env'))) {
  dotenv.config({ path: join(SERVER_DIR, '.env') });
}

const dbUrl = process.env.DATABASE_URL ?? '';
const target = URL.canParse(dbUrl) ? new URL(dbUrl) : null;
const isLocalDb = ['localhost','127.0.0.1','[::1]'].includes(target?.hostname);
if (target?.protocol!=='mysql:' || target.pathname.includes('_test') ||
    (isLocalDb ? target.pathname !== '/xmarching_showcase' : !args.allowAcceptance) ||
    process.env.NODE_ENV==='production' || process.env.SEED_DEMO==='true' ||
    process.env.SEED_PUBLIC_CONTENT==='true') {
  console.error(
    'Refusing to run: use a dedicated local xmarching_showcase database, or an approved acceptance host with --allow-acceptance. Do not combine with other seeds or production.',
  );
  process.exit(1);
}

const distPrisma = join(SERVER_DIR, 'dist/src/infra/prisma.js');
const distEnv = join(SERVER_DIR, 'dist/src/config/env.js');
const distProviders = join(SERVER_DIR, 'dist/src/infra/providers.js');
const distTimeline = join(SERVER_DIR, 'dist/src/domain/courses/timeline.js');

const { createPrisma } = await import(pathToFileURL(distPrisma).href);
const { Env } = await import(pathToFileURL(distEnv).href);
const { Providers } = await import(pathToFileURL(distProviders).href);
const {cloudBinary}=await import(pathToFileURL(join(SERVER_DIR,'dist/src/infra/cloud-band-renderer.js')).href);
function mediaTool(name) {
  const localBinary = '/opt/homebrew/bin/' + name;
  return isLocalDb && process.platform === 'darwin' && existsSync(localBinary)
    ? localBinary : cloudBinary(name);
}

async function probeDuration(filename) {
  const { stdout } = await execFileAsync(mediaTool('ffprobe'), [
    '-v','error','-select_streams','v:0','-show_entries','stream=codec_type:format=duration','-of','json',filename
  ], { timeout: 120000, maxBuffer: 1024 * 1024, killSignal: 'SIGKILL' });
  const metadata=JSON.parse(stdout);
  const seconds= Math.round(Number(metadata.format?.duration));
  if(metadata.streams?.[0]?.codec_type!=='video'|| !Number.isSafeInteger(seconds)||seconds<=0) throw new Error('无法读取视频时长 '+filename);
  return seconds;
}

const { timelineContent } = await import(pathToFileURL(distTimeline).href);

// Deterministic Crockford-Base32-safe 26-char IDs (matches /^[0-9A-HJKMNP-TV-Z]{26}$/)
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function crockfordId(prefix, key) {
  const digest = createHash('sha256').update(`${prefix}:${key}`).digest();
  let id = '01';
  for (let i = 0; i < 24; i++) {
    id += CROCKFORD[digest[i] & 31];
  }
  return id;
}
const scId = (key) => crockfordId('xmarching-showcase-v2', key);
const ltext = (zh, en) => ({ 'zh-CN': zh, en });

async function main() {
  const env = new Env();
  if(isLocalDb && (!['localhost','127.0.0.1','[::1]'].includes(new URL(env.get('STORAGE_ENDPOINT')).hostname)||env.get('STORAGE_PROVIDER')!=='MOCK'||env.get('VOD_PROVIDER')!=='MOCK')) throw new Error('本机展示库只允许本机测试存储和模拟点播');
  if(args.videoDir&&!existsSync(VIDEO_DIR)) throw new Error('指定的视频目录不存在');
  const durations = new Map();
  const db = createPrisma(dbUrl);
  const providers = new Providers(env);
  const publicBucket = env.get('STORAGE_PUBLIC_BUCKET');
  const privateBucket = env.get('STORAGE_PRIVATE_BUCKET');
  const vodProvider = env.get('VOD_PROVIDER') || 'MOCK';
  const now = Date.now();
  const nowDate = new Date(now);
  const retainUntil = new Date(now + 180 * 86_400_000);
  const stats = {
    photosUploaded: 0,
    videosUploaded: 0,
    videosReused: 0,
    worksSeeded: 0,
    coursesSeeded: 0,
    lessonsSeeded: 0,
    clinicsSeeded: 0,
    cloudBandMixRendered: false,
  };

  let tmpDir;
  try {
    // -------------------------------------------------------------------------
    // 1. 后台管理员（Admin）：口令只取自环境变量；已有管理员默认不重置
    // -------------------------------------------------------------------------
    const superRole = await db.role.findFirst({ where: { code: 'SUPER_ADMIN' } });
    const existingAdmin = await db.admin.findUnique({
      where: { username: 'admin' },
      select: { id: true },
    });
    let adminUser;
    let adminAccountStatus;
    if (existingAdmin && args.resetAdminPassword) {
      // 显式重置：只更新口令、强制改密标记与锁定状态；不动两步验证、状态与删除标记。
      const adminPasswordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });
      adminUser = await db.admin.update({
        where: { username: 'admin' },
        data: {
          passwordHash: adminPasswordHash,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      adminAccountStatus = '后台管理员已存在，口令已按 --reset-admin-password 重置，首次登录须改密';
    } else if (existingAdmin) {
      // 已存在且未要求重置：只更新展示名，不动口令、两步验证、锁定、状态与删除标记。
      adminUser = await db.admin.update({
        where: { username: 'admin' },
        data: { displayName: 'XMarching 管理员' },
      });
      adminAccountStatus = '后台管理员已存在，未重置口令';
    } else {
      // 新建管理员：口令取自环境变量，首次登录须改密。
      const adminPasswordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });
      adminUser = await db.admin.create({
        data: {
          id: scId('admin:root'),
          username: 'admin',
          passwordHash: adminPasswordHash,
          displayName: 'XMarching 管理员',
          email: 'admin@xmarching.local',
          status: 'ACTIVE',
          mustChangePassword: true,
          totpEnabled: false,
        },
      });
      adminAccountStatus = '后台管理员已新建，首次登录须改密';
    }
    if (superRole) {
      await db.adminRole.upsert({
        where: { adminId_roleId: { adminId: adminUser.id, roleId: superRole.id } },
        update: {},
        create: { adminId: adminUser.id, roleId: superRole.id },
      });
    }

    // -------------------------------------------------------------------------
    // 1b. 公开站演示用户：口令只取自 SHOWCASE_MEMBER_PASSWORD，与后台口令彼此独立
    // -------------------------------------------------------------------------
    const memberPasswordHash = await argon2.hash(memberPassword, { type: argon2.argon2id });
    const existingAdminMember = await db.user.findUnique({
      where: { verifiedEmailKey: 'admin@xmarching.local' },
    });
    const primaryUserId = existingAdminMember?.id ?? scId('user:admin');
    const primaryUser = await db.user.upsert({
      where: { id: primaryUserId },
      update: {
        nickname: 'admin',
        realName: 'XMarching 联盟管理员',
        email: 'admin@xmarching.local',
        verifiedEmailKey: 'admin@xmarching.local',
        emailVerifiedAt: nowDate,
        phoneCountryCode: '+86',
        phone: '13800002026',
        verifiedPhoneKey: '+8613800002026',
        phoneVerifiedAt: nowDate,
        passwordHash: memberPasswordHash,
        isMinor: false,
        birthDate: new Date('1990-06-15T00:00:00.000Z'),
        occupation: '乐团总指导 / 联盟管理员',
        country: 'CN',
        region: '北京',
        locale: 'zh-CN',
        currency: 'CNY',
        status: 'ACTIVE',
      },
      create: {
        id: primaryUserId,
        nickname: 'admin',
        realName: 'XMarching 联盟管理员',
        email: 'admin@xmarching.local',
        verifiedEmailKey: 'admin@xmarching.local',
        emailVerifiedAt: nowDate,
        phoneCountryCode: '+86',
        phone: '13800002026',
        verifiedPhoneKey: '+8613800002026',
        phoneVerifiedAt: nowDate,
        passwordHash: memberPasswordHash,
        isMinor: false,
        birthDate: new Date('1990-06-15T00:00:00.000Z'),
        occupation: '乐团总指导 / 联盟管理员',
        country: 'CN',
        region: '北京',
        locale: 'zh-CN',
        currency: 'CNY',
        status: 'ACTIVE',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });

    const existingBrass = await db.user.findUnique({
      where: { verifiedEmailKey: 'brass@xmarching.local' },
    });
    const partnerUserId = existingBrass?.id ?? scId('user:member-brass');
    const partnerUser = await db.user.upsert({
      where: { id: partnerUserId },
      update: {
        nickname: '林晨 · 铜管声部长',
        realName: '林晨',
        email: 'brass@xmarching.local',
        verifiedEmailKey: 'brass@xmarching.local',
        emailVerifiedAt: nowDate,
        passwordHash: memberPasswordHash,
        isMinor: false,
        status: 'ACTIVE',
      },
      create: {
        id: partnerUserId,
        nickname: '林晨 · 铜管声部长',
        realName: '林晨',
        email: 'brass@xmarching.local',
        verifiedEmailKey: 'brass@xmarching.local',
        emailVerifiedAt: nowDate,
        passwordHash: memberPasswordHash,
        isMinor: false,
        birthDate: new Date('2004-09-01T00:00:00.000Z'),
        occupation: '行进铜管声部长',
        country: 'CN',
        region: '天津',
        locale: 'zh-CN',
        currency: 'CNY',
        status: 'ACTIVE',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });

    // -------------------------------------------------------------------------
    // 2. Enable all non-paid display/community/academy feature flags
    // -------------------------------------------------------------------------
    const allEcosystemFlags = [
      'identity',
      'policies',
      'schools',
      'graph',
      'claims',
      'learning',
      'community',
      'organizations',
      'gear',
      'matching',
      'live',
      'im',
      'companion',
      'season',
      'market',
      'knowledge',
      'operations',
      'analytics',
      'yearbook',
      'commercial',
      'cloudBand',
    ];
    for (const key of allEcosystemFlags) {
      await db.featureFlag.upsert({
        where: { key },
        update: { enabled: true, updatedBy: adminUser.id },
        create: { key, enabled: true, version: 1, updatedBy: adminUser.id },
      });
    }

    const existingFeatures = await db.siteSetting.findUnique({ where: { key: 'features' } });
    const prevFeatures =
      existingFeatures?.value && typeof existingFeatures.value === 'object'
        ? existingFeatures.value
        : {};
    await db.siteSetting.upsert({
      where: { key: 'features' },
      update: {
        value: {
          ...prevFeatures,
          eventOnlineRegistration: true,
          voting: true,
          likes: true,
          favorites: true,
          messages: true,
          newsletter: true,
          notificationsInbox: true,
          machineTranslation: false,
          wechatLogin: false,
          qqLogin: false,
          xhsLogin: false,
          googleLogin: false,
          appleLogin: false,
          onlinePayment: false,
        },
        updatedBy: adminUser.id,
      },
      create: {
        key: 'features',
        value: {
          eventOnlineRegistration: true,
          voting: true,
          likes: true,
          favorites: true,
          messages: true,
          newsletter: true,
          notificationsInbox: true,
          machineTranslation: false,
          wechatLogin: false,
          qqLogin: false,
          xhsLogin: false,
          googleLogin: false,
          appleLogin: false,
          onlinePayment: false,
        },
        updatedBy: adminUser.id,
      },
    });

    // -------------------------------------------------------------------------
    // 3. Helper to upload public WebP photos and showcase MP4 videos to MinIO
    // -------------------------------------------------------------------------
    // Ensure public bucket policy allows anonymous GET for showcase-videos/* as well as standard prefixes
    if (env.get('STORAGE_PROVIDER') === 'MOCK' && !args.keepBucketPolicy) {
      const publicPrefixes = [
        'avatar',
        'content_image',
        'banner_image',
        'qr_code',
        'document',
        'showcase-videos',
      ];
      await providers.s3.send(
        new PutBucketPolicyCommand({
          Bucket: publicBucket,
          Policy: JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              {
                Effect: 'Allow',
                Principal: '*',
                Action: ['s3:GetObject'],
                Resource: publicPrefixes.map((p) => `arn:aws:s3:::${publicBucket}/${p}/*`),
              },
            ],
          }),
        }),
      );
    }
    async function uploadPublicImage(relPath, zhAlt, enAlt, purpose = 'CONTENT_IMAGE') {
      const full = join(ART_DIR, relPath);
      if (!existsSync(full)) return null;
      const bytes = await readFile(full);
      const dim = imageSize(bytes);
      const name = relPath.split('/').pop();
      const id = scId(`img:${purpose}:${name}`);
      const objectKey = `${purpose.toLowerCase()}/showcase/v2/${name}`;
      const existing = await db.file.findUnique({ where: { id } });
      if (existing) {
        if (existing.objectKey !== objectKey || existing.bucket !== 'PUBLIC' || existing.status !== 'READY')
          throw new Error('请核对展示图片状态 ' + name);
        return id;
      }
      const mime = name.endsWith('.webp')
        ? 'image/webp'
        : name.endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';

      await providers.s3.send(
        new PutObjectCommand({
          Bucket: publicBucket,
          Key: objectKey,
          Body: bytes,
          ContentType: mime,
          CacheControl: 'public, max-age=604800',
        }),
      );

      await db.file.upsert({
        where: { id },
        update: {},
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
          ownerId: adminUser.id,
          status: 'READY',
          readyAt: nowDate,
          alt: ltext(zhAlt, enAlt),
        },
      });
      stats.photosUploaded++;
      return id;
    }

    async function uploadPublicVodMp4(filename, vodKey) {
      const full = join(VIDEO_DIR, filename);
      if (!existsSync(full)) return null;
      const { size } = await stat(full);
      const digest = createHash('sha256');
      for await (const chunk of createReadStream(full)) digest.update(chunk);
      const hash = digest.digest('hex');
      const videoId = scId(`vod:${vodKey}:${hash}`);
      const objectKey = `showcase-videos/${videoId}.mp4`;
      let cached;
      try {
        cached = await providers.s3.send(new HeadObjectCommand({ Bucket: publicBucket, Key: objectKey }));
      } catch (error) {
        if (error?.$metadata?.httpStatusCode !== 404) throw error;
      }
      const existingDuration = Number(cached?.Metadata?.['duration-sec']);
      if (cached?.ContentLength === size && cached?.Metadata?.sha256 === hash &&
          Number.isSafeInteger(existingDuration) && existingDuration > 0) {
        durations.set(videoId, existingDuration);
        stats.videosReused++;
        return videoId;
      }
      const durationSec = await probeDuration(full);
      durations.set(videoId, durationSec);
      await providers.s3.send(
        new PutObjectCommand({
          Bucket: publicBucket,
          Key: objectKey,
          Body: createReadStream(full),
          ContentLength: size,
          ContentType: 'video/mp4',
          Metadata: { 'duration-sec': String(durationSec), sha256: hash },
          CacheControl: 'public, max-age=604800',
        }),
      );
      stats.videosUploaded++;
      return videoId;
    }

    async function uploadPrivateVideoFile(filename, fileKey, purpose, ownerId) {
      const full = join(VIDEO_DIR, filename);
      if (!existsSync(full)) return null;
      const { size } = await stat(full);
      const fileId = scId(`priv-file:${fileKey}`);
      const objectKey = `showcase-private/${purpose.toLowerCase()}/${fileId}.mp4`;
      await providers.s3.send(
        new PutObjectCommand({
          Bucket: privateBucket,
          Key: objectKey,
          Body: createReadStream(full),
          ContentLength: size,
          ContentType: 'video/mp4',
        }),
      );
      await db.file.upsert({
        where: { id: fileId },
        update: {
          objectKey,
          mime: 'video/mp4',
          size,
          ownerType: 'USER',
          ownerId,
          status: 'READY',
          readyAt: nowDate,
        },
        create: {
          id: fileId,
          bucket: 'PRIVATE',
          objectKey,
          purpose,
          originalName: filename,
          mime: 'video/mp4',
          size,
          ownerType: 'USER',
          ownerId,
          status: 'READY',
          readyAt: nowDate,
        },
      });
      return { fileId, objectKey, size, fullPath: full };
    }

    // Upload realistic photographic covers
    const img = {
      bannerChamp: await uploadPublicImage(
        'art/demo/banner-championship.webp',
        '2026 国际行进艺术赛季铜管与旗舞展演现场',
        '2026 Marching Arts Championship field performance',
        'BANNER_IMAGE',
      ),
      bannerCamp: await uploadPublicImage(
        'art/demo/banner-camp.webp',
        '暑期行进艺术大师营与师资研学排练厅实景',
        'Summer Marching Arts Master Camp rehearsal hall',
        'BANNER_IMAGE',
      ),
      fieldCover: await uploadPublicImage(
        'art/demo/banner-championship.webp',
        '2026 国际行进艺术赛季日场 X 队形实景',
        '2026 Marching Arts season daylight X formation',
      ),
      hallCover: await uploadPublicImage(
        'art/scenes/practice-hall.webp',
        '行进打击乐排练厅分组授课实景',
        'Marching percussion rehearsal hall coaching',
      ),
      awardsCover: await uploadPublicImage(
        'art/scenes/awards.webp',
        '亚洲行进鼓乐锦标赛冠军奖杯实拍',
        'Drum Corps Asia Championship trophy',
      ),
      paradeCover: await uploadPublicImage(
        'art/scenes/parade.webp',
        '户外林荫大道行进盛装巡游航拍',
        'Outdoor avenue marching band parade',
      ),
      gymCover: await uploadPublicImage(
        'brand/season-wide.webp',
        '天津宝坻体育馆赛季主场馆航拍',
        'Tianjin Baodi Gymnasium aerial view',
      ),
      coursePercussion: await uploadPublicImage(
        'art/courses/percussion.webp',
        '行进打击乐声部齐奏实拍',
        'Marching percussion battery unison stroke',
      ),
      courseBrass: await uploadPublicImage(
        'art/courses/brass.webp',
        '行进铜管乐器标准号口展示',
        'Marching brass silver trumpet and mellophone',
      ),
      courseGuard: await uploadPublicImage(
        'art/courses/guard.webp',
        '现代旗舞双色真丝旗日场跃动',
        'Modern color guard silk flags',
      ),
      courseConducting: await uploadPublicImage(
        'editions/2a84f70/art/courses/conducting.webp',
        '主指挥统领与室内行进管乐列阵',
        'Drum major cue and indoor marching winds',
      ),
      showPercussion: await uploadPublicImage(
        'editions/2a84f70/art/demo/show-indoor-percussion.webp',
        '室内行进打击乐剧场《鼓动津门》演出现场',
        'Indoor marching percussion show',
      ),
      showSilkBrass: await uploadPublicImage(
        'editions/2a84f70/art/demo/show-silk-brass.webp',
        '全编制展演《风起长空》定拍高潮',
        'Marching show Silk and Brass climax',
      ),
      gearSnare: await uploadPublicImage(
        'editions/2a84f70/art/demo/gear-snare.webp',
        '14×12 英寸碳纤高张力行进小鼓',
        '14x12 Carbon Marching Snare Drum',
      ),
      gearTrumpet: await uploadPublicImage(
        'art/demo/gear-trumpet.webp',
        '降B调镀银专业行进小号与中音号',
        'Silver-Plated Bb Marching Trumpet',
      ),
      gearTenors: await uploadPublicImage(
        'art/demo/gear-tenors.webp',
        '四音连体行进多音鼓组（含铝合金背架）',
        '4-Drum Marching Tenor Quads',
      ),
      gearFlag: await uploadPublicImage(
        'editions/2a84f70/art/demo/gear-flag.webp',
        '6 英尺碳纤维配重比赛旗杆与双色真丝旗面',
        '6ft Carbon Flag Pole and Silk Flag',
      ),
      merchApparel: await uploadPublicImage(
        'editions/2a84f70/art/demo/merch-apparel.webp',
        '联盟赛季训练夹克与声部纪念服饰',
        'Season rehearsal track jacket',
      ),
      merchKit: await uploadPublicImage(
        'editions/2a84f70/art/demo/merch-kit.webp',
        '行进乐器护具与随行训练装备包',
        'Marching instrument cradle and kit',
      ),
      doorAcademy: await uploadPublicImage(
        'art/doors/academy.webp',
        'XMarching 在线学堂日场示范',
        'XMarching Online Academy',
      ),
    };

    // Upload ALL 19 Muse MP4 videos!
    const vod = {
      V01: await uploadPublicVodMp4('V01-season-2026-promo.mp4', 'V01'),
      V02: await uploadPublicVodMp4('V02-academy-intro.mp4', 'V02'),
      V03: await uploadPublicVodMp4('V03-training-base-documentary.mp4', 'V03'),
      V04: await uploadPublicVodMp4('V04-show-dawn-highcam.mp4', 'V04'),
      V05: await uploadPublicVodMp4('V05-show-indoor-percussion.mp4', 'V05'),
      V06: await uploadPublicVodMp4('V06-show-silk-and-brass.mp4', 'V06'),
      V07: await uploadPublicVodMp4('V07-show-school-parade-field.mp4', 'V07'),
      V08: await uploadPublicVodMp4('V08-lesson-glide-step.mp4', 'V08'),
      V09: await uploadPublicVodMp4('V09-lesson-snare-stick-control.mp4', 'V09'),
      V10: await uploadPublicVodMp4('V10-lesson-brass-horn-carriage.mp4', 'V10'),
      V11: await uploadPublicVodMp4('V11-lesson-guard-drop-spins.mp4', 'V11'),
      V12: await uploadPublicVodMp4('V12-lesson-drum-major-conducting.mp4', 'V12'),
      V13: await uploadPublicVodMp4('V13-clinic-submission-diagonal.mp4', 'V13'),
      V14: await uploadPublicVodMp4('V14-clinic-submission-drumline.mp4', 'V14'),
      V15: await uploadPublicVodMp4('V15-homework-student-vertical.mp4', 'V15'),
      V17: await uploadPublicVodMp4('V17-live-replay-masterclass.mp4', 'V17'),
      V18: await uploadPublicVodMp4('V18-community-tunnel-walkout.mp4', 'V18'),
    };
    const privV15 = await uploadPrivateVideoFile(
      'V15-homework-student-vertical.mp4',
      'V15-homework',
      'HOMEWORK_MEDIA',
      partnerUser.id,
    );
    const privV16a = await uploadPrivateVideoFile(
      'V16a-cloudband-track-snare.mp4',
      'V16a-snare',
      'CLOUD_BAND_MEDIA',
      primaryUser.id,
    );
    const privV16b = await uploadPrivateVideoFile(
      'V16b-cloudband-track-trumpet.mp4',
      'V16b-trumpet',
      'CLOUD_BAND_MEDIA',
      partnerUser.id,
    );
    if (privV16a) stats.videosUploaded++;
    if (privV16b) stats.videosUploaded++;

    // -------------------------------------------------------------------------
    // 4. Season, School, Team, Org, Expert, Personas, Workbenches for admin
    // -------------------------------------------------------------------------
    let season = await db.season.findFirst({ where: { isCurrent: true, deletedAt: null } });
    if (!season) {
      season = await db.season.upsert({
        where: { year: 2026 },
        update: { isCurrent: true, deletedAt: null },
        create: {
          id: scId('season:2026'),
          year: 2026,
          name: ltext('2026 国际行进艺术赛季', '2026 Marching Arts Season'),
          notice: ltext(
            '2026 全年行进管乐、行进打击乐与现代旗舞赛事及实训季。',
            '2026 season of marching winds, percussion, and color guard championships.',
          ),
          scheduleNote: ltext('具体赛程按各分站官方章程公布。', 'Schedules follow each stop charter.'),
          isCurrent: true,
          status: 'PUBLISHED',
          createdBy: adminUser.id,
        },
      });
    }

    await db.region.upsert({
      where: { code: 'CN-TJ' },
      update: { enabled: true },
      create: { code: 'CN-TJ', name: '天津', parentCode: 'CN', enabled: true },
    });

    const schoolId = scId('school:baodi-marching');
    await db.school.upsert({
      where: { id: schoolId },
      update: { status: 'ACTIVE', name: '天津宝坻行进艺术示范实验中学' },
      create: {
        id: schoolId,
        name: '天津宝坻行进艺术示范实验中学',
        aliases: ['宝坻实验中学', 'Baodi Marching Experimental School'],
        regionCode: 'CN-TJ',
        type: 'HIGH_SCHOOL',
        status: 'ACTIVE',
        source: 'ADMIN',
      },
    });

    const teamId = scId('team:baodi-youth-corps');
    const team = await db.team.upsert({
      where: { slug: 'baodi-youth-marching-corps' },
      update: {
        name: ltext('天津宝坻青年行进管乐团', 'Tianjin Baodi Youth Marching Corps'),
        schoolId,
        regionCode: 'CN-TJ',
        logoFileId: img.fieldCover,
        status: 'PUBLISHED',
        deletedAt: null,
      },
      create: {
        id: teamId,
        slug: 'baodi-youth-marching-corps',
        name: ltext('天津宝坻青年行进管乐团', 'Tianjin Baodi Youth Marching Corps'),
        schoolId,
        regionCode: 'CN-TJ',
        logoFileId: img.fieldCover,
        country: 'CN',
        city: ltext('天津 · 宝坻', 'Tianjin · Baodi'),
        type: 'SCHOOL',
        foundedYear: 2016,
        intro: ltext(
          '连续十年参与津宝音乐嘉年华暨行进艺术大赛的青年示范乐团，编制涵盖铜管、打击乐与现代旗舞声部。',
          'Flagship youth marching corps specializing in brass, battery percussion, and modern color guard.',
        ),
        socials: {},
        status: 'PUBLISHED',
        createdBy: adminUser.id,
      },
    });

    // Grant admin FULL personas + Teacher/School/Team/Org/Creator workbenches
    const personas = [
      ['TEACHER', true, 'VERIFIED'],
      ['STUDENT', false, 'SELF_DECLARED'],
      ['TEAM_LEADER', false, 'SELF_DECLARED'],
      ['ORG_MEMBER', false, 'SELF_DECLARED'],
      ['ENTHUSIAST', false, 'SELF_DECLARED'],
    ];
    for (const [persona, primary, status] of personas) {
      await db.userPersona.upsert({
        where: { userId_persona: { userId: primaryUser.id, persona } },
        update: { primary, status },
        create: {
          id: scId(`persona:admin:${persona}`),
          userId: primaryUser.id,
          persona,
          primary,
          status,
        },
      });
    }
    await db.userPersona.upsert({
      where: { userId_persona: { userId: partnerUser.id, persona: 'STUDENT' } },
      update: { primary: true, status: 'SELF_DECLARED' },
      create: {
        id: scId('persona:brass:STUDENT'),
        userId: partnerUser.id,
        persona: 'STUDENT',
        primary: true,
        status: 'SELF_DECLARED',
      },
    });

    // Team Members (both admin & partnerUser confirmed so Cloud Band & Homework work seamlessly!)
    const teamMemberships = [
      [scId('tm:admin'), primaryUser.id, 'DIRECTOR', 'CONDUCTING'],
      [scId('tm:brass'), partnerUser.id, 'MEMBER', 'BRASS'],
    ];
    for (const [tmId, uId, role, sectionCode] of teamMemberships) {
      await db.teamMember.upsert({
        where: { id: tmId },
        update: { teamId: team.id, userId: uId, role, sectionCode, status: 'CONFIRMED', graduatedAt: null },
        create: {
          id: tmId,
          teamId: team.id,
          userId: uId,
          role,
          sectionCode,
          fromYear: 2024,
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          confirmedBy: adminUser.id,
        },
      });
    }

    // ScopeRoles for admin (/teach + /manage)
    const scopes = [
      [scId('scope:team-teacher'), 'TEAM_COACH', 'TEAM', team.id, '乐团排练指导教师'],
      [scId('scope:team-admin'), 'TEAM_ADMIN', 'TEAM', team.id, '乐团负责人'],
      [scId('scope:school-admin'), 'SCHOOL_ADMIN', 'SCHOOL', schoolId, '学校艺术中心管理员'],
    ];
    for (const [srId, role, scopeType, scopeId, label] of scopes) {
      await db.scopeRole.upsert({
        where: { id: srId },
        update: { userId: primaryUser.id, role, scopeType, scopeId, status: 'ACTIVE', label },
        create: {
          id: srId,
          userId: primaryUser.id,
          role,
          scopeType,
          scopeId,
          status: 'ACTIVE',
          label,
          assignedBy: adminUser.id,
        },
      });
    }

    // Organization + OrgMember (/org)
    const org = await db.organization.upsert({
      where: { slug: 'xmarching-jinbao-training-base' },
      update: {
        name: ltext('XMarching × 津宝行进艺术实训基地', 'XMarching × Jinbao Marching Training Base'),
        logoFileId: img.gymCover,
        status: 'ACTIVE',
        claimStatus: 'CLAIMED',
        deletedAt: null,
      },
      create: {
        id: scId('org:jinbao-base'),
        slug: 'xmarching-jinbao-training-base',
        name: ltext('XMarching × 津宝行进艺术实训基地', 'XMarching × Jinbao Marching Training Base'),
        type: 'TRAINING_BASE',
        categories: ['INSTRUMENT', 'TRAINING'],
        regionCode: 'CN-TJ',
        city: '天津 · 宝坻',
        logoFileId: img.gymCover,
        intro: ltext(
          '国内首个行进艺术专业实训基地，配备室内操练厅、行进多媒体教室与完整声部乐器库。',
          'China’s first dedicated marching arts training base with rehearsal halls and full instrument inventory.',
        ),
        status: 'ACTIVE',
        claimStatus: 'CLAIMED',
        membershipStatus: 'ACTIVE',
        foundingPartner: true,
      },
    });
    await db.orgMember.upsert({
      where: { orgId_userId: { orgId: org.id, userId: primaryUser.id } },
      update: { role: 'OWNER', status: 'ACTIVE' },
      create: {
        id: scId('org-member:admin'),
        orgId: org.id,
        userId: primaryUser.id,
        role: 'OWNER',
        title: '实训基地负责人',
        status: 'ACTIVE',
      },
    });

    // CreatorProfile (/studio) + Sample MarketItem (/market)
    const creator = await db.creatorProfile.upsert({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: primaryUser.id } },
      update: { displayName: 'XMarching 官方案例编创工坊', status: 'ACTIVE' },
      create: {
        id: scId('creator:admin'),
        ownerType: 'USER',
        ownerId: primaryUser.id,
        displayName: 'XMarching 官方案例编创工坊',
        status: 'ACTIVE',
      },
    });
    await db.marketItem.upsert({
      where: { id: scId('market:dawn-drill-pack') },
      update: { status: 'PUBLISHED' },
      create: {
        id: scId('market:dawn-drill-pack'),
        creatorId: creator.id,
        kind: 'DRILL_PACK',
        title: '《晨光破晓》48 人编制校园行进乐团全套队形图与打击乐总谱',
        description:
          '适用于中小学及高校 40–60 人行进管乐团的 6 分钟比赛级编排方案，含 32 组对称几何队形坐标表与声部合排指导说明。',
        fileIds: img.fieldCover ? [img.fieldCover] : [],
        price: 198000,
        currency: 'CNY',
        status: 'PUBLISHED',
        reviewedBy: adminUser.id,
        reviewedAt: nowDate,
      },
    });

    // Assessment consents so AI pose/rhythm self-check opens immediately
    for (const kind of ['CAMERA', 'AUDIO']) {
      await db.assessmentConsent.upsert({
        where: { userId_kind: { userId: primaryUser.id, kind } },
        update: { accepted: true },
        create: {
          id: scId(`consent:admin:${kind}`),
          userId: primaryUser.id,
          kind,
          accepted: true,
          noticeVersion: 1,
        },
      });
    }

    // Expert & Person records
    // Never attribute sample lessons to a real expert or use a course still as their portrait.
    const expert = await db.expert.upsert({
      where: { id: scId('expert:chief-director') },
      update: {},
      create: {
        id: scId('expert:chief-director'),
        name: ltext('陈明远 · 国际行进艺术指导', 'Mingyuan Chen · International Marching Director'),
        title: ltext('联盟艺术委员会首席指导 / 国际赛事评委', 'Chief Artistic Advisor & International Judge'),
        bio: ltext(
          '深耕行进管乐与打击乐教学二十余年，多次执导全国及亚洲行进艺术锦标赛示范团并担任 DCI 交流团带队导师。',
          'Over 20 years directing championship marching ensembles and international adjudication clinics.',
        ),
        photoFileId: img.courseConducting,
        country: 'CN',
        city: ltext('北京 / 天津', 'Beijing / Tianjin'),
        specialties: ['CONDUCTING', 'PERCUSSION', 'DRILL'],
        featured: true,
        status: 'PUBLISHED',
        createdBy: adminUser.id,
      },
    });
    if (expert.deletedAt || expert.status !== 'PUBLISHED')
      throw new Error('展示教师已下线或删除，请先核对课程归属。');

    const adminPerson = await db.person.upsert({
      where: { userId: primaryUser.id },
      update: { displayName: '陈明远（主指导）', status: 'PUBLISHED', visibility: 'PUBLIC' },
      create: {
        id: scId('person:admin'),
        slug: 'admin-chief-director',
        displayName: '陈明远（主指导）',
        userId: primaryUser.id,
        country: 'CN',
        city: '北京',
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });

    // -------------------------------------------------------------------------
    // 5. Banners, Events, Articles, Bases, Products, Gear (Photographic WebPs)
    // -------------------------------------------------------------------------
    const winterEventSlug = 'jinbao-winter-indoor-championship-2026';
    const winterStart = now + 5 * 86_400_000;
    const winterDetails = {
      name: ltext(
        '2026 津宝国际行进艺术冬季室内锦标赛',
        '2026 Jinbao International Winter Indoor Marching Championship',
      ),
      summary: ltext(
        '面向全国大中小学与社会乐团，设室内行进打击乐、室内旗舞与校园管乐队列展演三个组别。',
        'Featuring Indoor Marching Percussion, Winter Guard, and Winds Ensemble divisions.',
      ),
      coverFileId: img.gymCover ?? img.fieldCover ?? null,
    };
    const winterEvent = await db.event.upsert({
      where: { slug: winterEventSlug },
      update: {
        seasonId: season.id,
        ...winterDetails,
        featured: true,
        status: 'PUBLISHED',
        publishedAt: nowDate,
        deletedAt: null,
      },
      create: {
        id: scId('event:' + winterEventSlug),
        slug: winterEventSlug,
        seasonId: season.id,
        ...winterDetails,
        // 只在新建样例时安排赛程，重跑时保留既有报名窗口和比赛日期。
        startAt: new Date(winterStart),
        endAt: new Date(winterStart + 2 * 86_400_000),
        registrationOpensAt: new Date(isLocalDb ? now - 86_400_000 : winterStart - 4 * 86_400_000),
        registrationClosesAt: new Date(winterStart - 2 * 86_400_000),
        description: ltext(
          '<p>本赛事于天津宝坻体育馆举行，采用国际标准室内赛场声学评估与双机位全景/近景录制，为参赛团队提供赛后完整评委语音点评与展演归档。</p>',
          '<p>Hosted at Tianjin Baodi Gymnasium with dual-angle recording and full adjudication feedback.</p>',
        ),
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
        allowInvitationLetter: true,
        notes: ltext(
          '参赛队伍请于报名截止前提交完整演职员名单与乐器托运清单。',
          'Submit the complete roster and instrument shipping list before registration closes.',
        ),
        featured: true,
        status: 'PUBLISHED',
        publishedAt: nowDate,
        seo: {},
        createdBy: adminUser.id,
      },
    });

    const banners = [
      {
        id: scId('banner:season-2026'),
        title: winterEvent.name,
        subtitle: ltext('室内打击乐 · 现代旗舞 · 行进管乐三大组别，赛场直击', 'Indoor Percussion · Winter Guard · Marching Winds'),
        image: img.bannerChamp,
        linkType: 'EVENT',
        link: winterEvent.id,
        sort: 1,
      },
      {
        id: scId('banner:academy-camp'),
        title: ltext('XMarching 在线学堂 × 暑期大师实训营', 'XMarching Academy & Master Rehearsal Camp'),
        subtitle: ltext('真拍示范视频、3D 队形跟练与名师逐拍点评一站打通', 'Real-footage lessons, 3D drill lab, and beat-anchored critiques'),
        image: img.bannerCamp,
        linkType: 'URL',
        link: '/learn',
        sort: 2,
      },
    ];
    for (const b of banners) {
      if (!b.image) continue;
      await db.banner.upsert({
        where: { id: b.id },
        update: {
          position: 'HOME_HERO',
          title: b.title,
          subtitle: b.subtitle,
          imagePc: ltext(b.image, b.image),
          imageMobile: ltext(b.image, b.image),
          linkType: b.linkType,
          linkTarget: b.link,
          openInNewTab: false,
          enabled: true,
          sort: b.sort,
          deletedAt: null,
        },
        create: {
          id: b.id,
          position: 'HOME_HERO',
          title: b.title,
          subtitle: b.subtitle,
          imagePc: ltext(b.image, b.image),
          imageMobile: ltext(b.image, b.image),
          linkType: b.linkType,
          linkTarget: b.link,
          openInNewTab: false,
          enabled: true,
          sort: b.sort,
          createdBy: adminUser.id,
        },
      });
    }

    // Update existing articles without covers to use realistic photographic covers
    const existingArticles = await db.article.findMany({
      where: { deletedAt: null, coverFileId: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true, version: true },
    });
    const articlePool = [
      img.fieldCover,
      img.hallCover,
      img.paradeCover,
      img.gymCover,
      img.awardsCover,
      img.courseConducting,
    ].filter(Boolean);
    for (const [i, art] of existingArticles.entries()) {
      const coverId = articlePool[i % articlePool.length];
      if (coverId) {
        await db.article.updateMany({
          where: { id: art.id, version: art.version, deletedAt: null, coverFileId: null },
          data: { coverFileId: coverId, version: { increment: 1 } },
        });
      }
    }

    // Bases
    const baseData = [
      ['tianjin-baodi-base', '天津宝坻行进艺术实训基地', 'Tianjin Baodi Marching Training Base', '天津 · 宝坻', img.gymCover],
      ['shanghai-practice-base', '上海长三角行进艺术合作基地', 'Shanghai Yangtze Marching Base', '上海', img.hallCover],
      ['parade-showcase-base', '国际行进文化交流巡游示范点', 'International Marching Exchange Base', '阿姆斯特丹', img.paradeCover],
    ];
    for (const [slug, zh, en, cityZh, coverId] of baseData) {
      if (!coverId) continue;
      await db.base.upsert({
        where: { slug },
        update: {
          name: ltext(zh, en),
          region: ltext(cityZh, en),
          coverFileId: coverId,
          gallery: [coverId],
          status: 'PUBLISHED',
          deletedAt: null,
        },
        create: {
          id: scId('base:' + slug),
          slug,
          name: ltext(zh, en),
          region: ltext(cityZh, en),
          summary: ltext(
            '国内领先的行进艺术综合实训与师资研修基地，配齐室内外操练场、多媒体教室及全声部教学器材。',
            'Comprehensive marching arts rehearsal and faculty training facility.',
          ),
          content: ltext(
            '<p>基地配备标准尺寸操练厅、行进打击乐隔音教室、多媒体复盘教室及全套合奏乐器库，常态化承接师资研修与赛前集训。</p>',
            '<p>Equipped with full-size drill halls, percussion studios, and multimedia classrooms.</p>',
          ),
          address: ltext(`${cityZh} 国际行进艺术实训中心`, `${en} Center`),
          coverFileId: coverId,
          gallery: [coverId],
          status: 'PUBLISHED',
          createdBy: adminUser.id,
        },
      });
    }

    // Gear Categories & 4 Realistic Gear Models
    await db.gearCategory.upsert({
      where: { code: 'MARCHING_INSTRUMENTS' },
      update: { name: ltext('行进乐器与视觉道具', 'Marching Instruments & Visual Gear') },
      create: {
        id: scId('gear-cat:main'),
        code: 'MARCHING_INSTRUMENTS',
        name: ltext('行进乐器与视觉道具', 'Marching Instruments & Visual Gear'),
        enabled: true,
      },
    });
    const gearSpecs = [
      ['carbon-marching-snare-14x12', '14×12 英寸碳纤高张力行进小鼓', '14×12" Carbon High-Tension Marching Snare', 'PERCUSSION', img.gearSnare],
      ['silver-bb-marching-trumpet', '降 B 调镀银专业行进小号', 'Silver-Plated Bb Marching Trumpet', 'BRASS', img.gearTrumpet],
      ['four-drum-marching-tenors', '四音连体行进多音鼓组（含铝背架）', '4-Drum Marching Tenor Quads with Carrier', 'PERCUSSION', img.gearTenors],
      ['carbon-6ft-guard-flag', '6 英尺碳纤配重旗杆与真丝旗', '6ft Carbon Weighted Guard Flag', 'COLOR_GUARD', img.gearFlag],
    ];
    const createdGearIds = [];
    const sectionLabel = { PERCUSSION: '打击乐', BRASS: '铜管', COLOR_GUARD: '旗舞' };
    for (const [slug, zh, en, sec, coverId] of gearSpecs) {
      // 与 server/prisma/seed/demo-gear.ts 一致：specs 是 [{ key, value }] 数组
      const specs = [
        { key: '品牌', value: 'XMarching × Jinbao' },
        { key: '声部', value: sectionLabel[sec] ?? sec },
        { key: '赛季', value: '2026' },
      ];
      const gm = await db.gearModel.upsert({
        where: { slug },
        update: {
          name: ltext(zh, en),
          specs,
          categoryCode: 'MARCHING_INSTRUMENTS',
          sectionCode: sec,
          imageFileIds: coverId ? [coverId] : [],
          status: 'PUBLISHED',
          deletedAt: null,
        },
        create: {
          id: scId('gear:' + slug),
          slug,
          categoryCode: 'MARCHING_INSTRUMENTS',
          sectionCode: sec,
          brandOrgId: org.id,
          name: ltext(zh, en),
          specs,
          imageFileIds: coverId ? [coverId] : [],
          status: 'PUBLISHED',
        },
      });
      createdGearIds.push(gm.id);
      await db.teamGear.upsert({
        where: { teamId_gearModelId_sectionCode: { teamId: team.id, gearModelId: gm.id, sectionCode: sec } },
        update: { status: 'IN_USE', verified: true },
        create: {
          id: scId(`team-gear:${slug}`),
          teamId: team.id,
          gearModelId: gm.id,
          sectionCode: sec,
          sinceYear: 2025,
          status: 'IN_USE',
          source: 'ADMIN',
          verified: true,
        },
      });
    }

    // Merchandise products (ensure /shop has photographic products!)
    const prodCat = await db.productCategory.upsert({
      where: { slug: 'season-2026-merch' },
      update: { name: ltext('2026 赛季官方文创', '2026 Official Season Merch'), enabled: true },
      create: {
        id: scId('prod-cat:season-2026'),
        slug: 'season-2026-merch',
        name: ltext('2026 赛季官方文创', '2026 Official Season Merch'),
        enabled: true,
        sort: 1,
      },
    });
    const merchItems = [
      ['season-2026-track-jacket', '2026 赛季行进训练防风夹克', '2026 Season Rehearsal Track Jacket', 32900, img.merchApparel],
      ['marching-rehearsal-kit', '行进乐手随行训练装备包（含节拍卡与护具）', 'Marching Rehearsal Kit & Instrument Cradle', 19800, img.merchKit],
      // 暂无礼盒实物图，保留后来补录的商品图片。
      ['season-2026-enamel-pins', '2026 赛季声部徽章纪念礼盒', '2026 Section Enamel Pin Collector Set', 9800, null],
    ];
    // 与 server/prisma/seed/demo.ts 一致：规格值带 code，SKU 用 { SIZE: code } 与 'SIZE=code'
    const productSpecs = [
      { code: 'SIZE', name: ltext('规格', 'Size'), values: [{ code: 'STD', name: ltext('标准款', 'Standard') }] },
    ];
    for (const [slug, zh, en, priceCents, coverId] of merchItems) {
      if (slug === 'season-2026-enamel-pins' && img.awardsCover) {
        await db.product.updateMany({
          where: { id: scId('prod:' + slug), slug, images: { equals: [img.awardsCover] } },
          data: { images: [] },
        });
      }
      const prod = await db.product.upsert({
        where: { slug },
        update: {
          name: ltext(zh, en),
          specs: productSpecs,
          badges: ['NEW'],
          ...(coverId ? { images: [coverId] } : {}),
          minPriceBase: priceCents,
          status: 'ON_SALE',
          deletedAt: null,
        },
        create: {
          id: scId('prod:' + slug),
          slug,
          categoryId: prodCat.id,
          name: ltext(zh, en),
          description: ltext(
            '<p>XMarching 国际行进艺术联盟 2026 赛季官方定制周边，采用日场队旗蓝与藤黄滚边设计。</p>',
            '<p>Official 2026 XMarching season merchandise with Day-Field navy and gold trim.</p>',
          ),
          images: coverId ? [coverId] : [],
          badges: ['NEW'],
          specs: productSpecs,
          minPriceBase: priceCents,
          status: 'ON_SALE',
          seo: {},
          createdBy: adminUser.id,
        },
      });
      // 每个商品一条标准款 SKU；按商品查找，避免截断后的 skuCode 在不同商品间撞车
      const skuCode = `XM2026-${slug.toUpperCase()}`;
      const skuData = { skuCode, priceBase: priceCents, stock: 50, enabled: true, specValues: { SIZE: 'STD' }, specKey: 'SIZE=STD' };
      const existingSku = await db.productSku.findFirst({ where: { productId: prod.id } });
      await db.productSku.upsert({
        where: { id: existingSku?.id ?? scId('sku:' + slug) },
        update: skuData,
        create: { id: scId('sku:' + slug), productId: prod.id, priceOverrides: {}, ...skuData },
      });
    }

    // -------------------------------------------------------------------------
    // 6. Works (V04-V07 + V01/V03/V18 + V13/V14 for Clinics) + Shows + Voting
    // -------------------------------------------------------------------------
    const workDefs = [
      {
        key: 'dawn',
        vod: vod.V04,
        cover: img.fieldCover ?? img.showSilkBrass,
        zh: '《晨光破晓》全编制交响行进展演',
        en: 'Dawn Over the Field — Full Corps Show',
        desc: '2026 赛季主赛场高机位实拍：对称 X 队形冲刺、铜管圣咏与现代旗舞齐抛。',
        featured: true,
        likes: 286,
        views: 1840,
        showKey: 'showcase:dawn-over-field-2026',
        bpm: 160,
        inVote: true,
        votes: 142,
      },
      {
        key: 'jinmen',
        vod: vod.V05,
        cover: img.showPercussion,
        zh: '《鼓动津门》室内行进打击乐剧场',
        en: 'Pulse of Jinmen — Indoor Drumline Theatre',
        desc: '室内行进打击乐剧场实录：高张力小鼓齐奏、四音多音鼓移位与视觉灯光切换。',
        featured: true,
        likes: 231,
        views: 1520,
        showKey: 'showcase:pulse-of-jinmen-2026',
        bpm: 144,
        inVote: true,
        votes: 118,
      },
      {
        key: 'silk-brass',
        vod: vod.V06,
        cover: img.showSilkBrass,
        zh: '《风起长空》旗舞与铜管融合编创',
        en: 'Silk & Brass — Visual Ensemble Feature',
        desc: '双色真丝旗阵 45° 高抛接拍与铜管强奏定拍的日场视听融合实录。',
        featured: true,
        likes: 194,
        views: 1290,
        showKey: 'showcase:silk-and-brass-2026',
        bpm: 132,
        inVote: true,
        votes: 96,
      },
      {
        key: 'school-parade',
        vod: vod.V07,
        cover: img.paradeCover ?? img.courseConducting,
        zh: '《少年行进曲》中学组盛装巡游展演',
        en: 'Youth March — School Band Parade Showcase',
        desc: '校园行进管乐团林荫大道巡游实景，展示规范步伐、排面齐整与朝气风貌。',
        featured: true,
        likes: 168,
        views: 1140,
        showKey: 'showcase:school-parade-2026',
        bpm: 120,
        inVote: true,
        votes: 84,
      },
      {
        key: 'season-promo',
        vod: vod.V01,
        cover: img.awardsCover ?? img.gymCover,
        zh: '《2026 国际行进艺术赛季》官方宣传片',
        en: '2026 International Marching Arts Season Official Trailer',
        desc: '从晨光入场到终场定拍，浓缩 2026 赛季全场高光时刻与赛事导览。',
        featured: true,
        likes: 312,
        views: 2450,
        inVote: false,
      },
      {
        key: 'training-base-doc',
        vod: vod.V03,
        cover: img.gymCover ?? img.hallCover,
        zh: '《走进国内首个行进艺术实训基地》纪实短片',
        en: 'Inside China’s First Marching Arts Training Base',
        desc: '实地探访天津宝坻行进艺术实训基地操练厅、多媒体教室与师资研修现场。',
        featured: false,
        likes: 124,
        views: 890,
        inVote: false,
      },
      {
        key: 'tunnel-walkout',
        vod: vod.V18,
        cover: img.hallCover ?? img.fieldCover,
        zh: '《上场前三分钟：系紧帽带，踏入晨光》赛场通道纪实',
        en: 'Three Minutes Before Kickoff — Tunnel Walkout',
        desc: '近距离跟拍乐团出通道瞬间的专注、击掌与踏入绿茵场的仪式感。',
        featured: false,
        likes: 205,
        views: 1380,
        inVote: false,
      },
      {
        key: 'clinic-diagonal',
        vod: vod.V13,
        cover: img.fieldCover,
        zh: '看片会素材：《斜线推进第 16 拍排面复盘》',
        en: 'Clinic Video: Diagonal Push Count-16 Alignment',
        desc: '提交供专家逐拍复盘的斜线穿插队形实拍片段。',
        featured: false,
        likes: 48,
        views: 310,
        inVote: false,
      },
      {
        key: 'clinic-drumline',
        vod: vod.V14,
        cover: img.gearTenors ?? img.coursePercussion,
        zh: '看片会素材：《打击乐八拍横向蟹行步合练实录》',
        en: 'Clinic Video: Battery 8-Count Crab Step Rehearsal',
        desc: '提交供打击乐导师点评的横向蟹行步起槌一致性实拍片段。',
        featured: false,
        likes: 52,
        views: 340,
        inVote: false,
      },
    ];

    const workMap = {};
    const showMap = {};
    for (const [idx, w] of workDefs.entries()) {
      let showId = null;
      if (w.showKey) {
        const sh = await db.show.upsert({
          where: { sourceKey: w.showKey },
          update: {
            title: ltext(w.zh, w.en),
            coverFileId: w.cover,
            bpm: w.bpm,
            status: 'PUBLISHED',
            deletedAt: null,
          },
          create: {
            id: scId('show:' + w.key),
            teamId: team.id,
            seasonId: season.id,
            title: ltext(w.zh, w.en),
            theme: ltext(w.desc, w.en),
            description: ltext(w.desc, w.en),
            coverFileId: w.cover,
            bpm: w.bpm,
            status: 'PUBLISHED',
            source: 'ADMIN',
            sourceKey: w.showKey,
          },
        });
        showId = sh.id;
        showMap[w.key] = sh.id;
      }

      const workId = scId('work:' + w.key);
      const videoObj = w.vod
        ? { provider: vodProvider, videoId: w.vod, status: 'READY', durationSec: durations.get(w.vod) }
        : { status: 'EMPTY' };

      await db.work.upsert({
        where: { id: workId },
        update: {},
        create: {
          id: workId,
          title: ltext(w.zh, w.en),
          description: ltext(w.desc, w.en),
          seasonId: season.id,
          eventId: winterEvent.id,
          teamId: team.id,
          showId,
          coverFileId: w.cover,
          video: videoObj,
          featured: w.featured,
          likeCount: w.likes,
          favoriteCount: Math.round(w.likes / 3),
          viewCount: w.views,
          status: 'PUBLISHED',
          publishedAt: nowDate,
          sort: idx + 1,
          createdBy: adminUser.id,
        },
      });
      if (w.vod) {
        await db.work.updateMany({
          where: { id: workId, version: 0, deletedAt: null, video: { equals: { status: 'EMPTY' } } },
          data: { video: videoObj, version: { increment: 1 } },
        });
      }
      workMap[w.key] = workId;
      stats.worksSeeded++;
    }

    // Active Vote Campaign for Works 1–4 (V04–V07)
    const voteCampaignId = scId('vote:2026-favorite-show');
    await db.voteCampaign.upsert({
      where: { id: voteCampaignId },
      update: {
        seasonId: season.id,
        coverFileId: img.fieldCover,
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 25 * 86_400_000),
        status: 'PUBLISHED',
        deletedAt: null,
      },
      create: {
        id: voteCampaignId,
        title: ltext('2026 赛季最受欢迎行进节目评选', '2026 Season Favorite Marching Program Vote'),
        description: ltext(
          '<p>为你喜爱的行进艺术展演节目投上一票，每日最多 10 票。</p>',
          '<p>Vote for your favorite 2026 marching program (up to 10 votes per day).</p>',
        ),
        seasonId: season.id,
        coverFileId: img.fieldCover,
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 25 * 86_400_000),
        rules: {
          votesPerUserPerDay: 10,
          maxVotesPerItemPerUserPerDay: 1,
          requirePhoneVerified: false,
          captchaAfterVotes: 5,
          resultVisibility: 'ALWAYS',
        },
        status: 'PUBLISHED',
        createdBy: adminUser.id,
      },
    });
    for (const [i, w] of workDefs.filter((x) => x.inVote).entries()) {
      const wId = workMap[w.key];
      await db.voteItem.upsert({
        where: { campaignId_workId: { campaignId: voteCampaignId, workId: wId } },
        update: { sort: i + 1, voteCount: w.votes },
        create: {
          id: scId(`vote-item:${w.key}`),
          campaignId: voteCampaignId,
          workId: wId,
          sort: i + 1,
          voteCount: w.votes,
        },
      });
    }

    // -------------------------------------------------------------------------
    // 7. Courses & Video Lessons (V02, V08–V12, V14, V17) + 3D Timeline Lab
    // -------------------------------------------------------------------------
    const courseDefs = [
      {
        slug: 'glide-step-and-brass-foundation',
        track: 'MARCHING',
        level: 'BEGINNER',
        zh: '8 步 5 码滑步与行进铜管稳定核心课',
        en: '8-to-5 Glide Step & Marching Brass Stability',
        summaryZh: '从脚跟落地滚转、重心水平锁定到 10° 仰角持号呼吸配合。',
        summaryEn: 'Master heel-to-toe roll steps, upper-body isolation, and steady 10-degree horn carriage.',
        cover: img.courseBrass,
        lessons: [
          {
            key: 'academy-intro-v02',
            vod: vod.V02,
            zh: '导学片：XMarching 学堂与练习路线',
            en: 'Orientation: XMarching Academy Overview',
            tips: ['看完示范后，打开 3D 队形练习，按老师的点评重练指定拍点'],
            mistakes: ['跳过基本功步法直接高速跑动合排'],
          },
          {
            key: 'glide-v08',
            vod: vod.V08,
            zh: '第一讲：8 步 5 码滑步（Glide Step）脚尖高度与髋部隔离',
            en: 'Lesson 1: 8-to-5 Glide Step Toe Height & Hip Isolation',
            tips: ['脚跟轻触地面瞬间脚尖勾起约 45°', '想象头顶端着一杯水，跨步时髋部高度零起伏'],
            mistakes: ['膝盖弯曲弹跳导致吹奏气息颤抖', '第 1 拍迈左脚前身体提前前倾抢拍'],
          },
          {
            key: 'brass-v10',
            vod: vod.V10,
            zh: '第二讲：号口仰角 10° 三角支撑与行进换气点规划',
            en: 'Lesson 2: 10-Degree Bell Angle & Breathing Checkpoints',
            tips: ['双肘外展约 45° 形成稳定三角架构', '在乐句休止前一拍用腹式快吸补满气息'],
            mistakes: ['疲劳后号口下垂低于水平线', '耸肩吸气导致高音区音准偏高紧绷'],
          },
        ],
      },
      {
        slug: 'battery-snare-and-quads-technique',
        track: 'PERCUSSION',
        level: 'INTERMEDIATE',
        zh: '行进打击乐声部：小鼓双击等高与蟹行步齐奏',
        en: 'Marching Battery: Stick Heights & Crab-Step Unison',
        summaryZh: '系统训练 3/6/9/12 英寸四档起槌高度、传统握法手腕回弹与蟹行步横向走位。',
        summaryEn: 'Build razor-sharp stick heights, rebound control, and crab-step battery movement.',
        cover: img.coursePercussion,
        lessons: [
          {
            key: 'snare-v09',
            vod: vod.V09,
            zh: '第一讲：传统握法支点放松与 8-on-a-Hand 左右等高校准',
            en: 'Lesson 1: Traditional Grip Fulcrum & Stick Heights',
            tips: ['左手虎口支点轻握，靠鼓皮自然回弹带动鼓槌起落', '对镜检查左右手槌珠最高点是否在同一水平线'],
            mistakes: ['食指中指死扣鼓槌导致手腕僵硬', '右手匹配握与左手传统握音色颗粒度不一致'],
          },
          {
            key: 'crab-v14',
            vod: vod.V14,
            zh: '第二讲：116 BPM 横向蟹行步（Crab Step）与鼓腔水平稳定',
            en: 'Lesson 2: 116 BPM Crab Step & Drum Level Control',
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
        cover: img.courseGuard,
        lessons: [
          {
            key: 'guard-v11',
            vod: vod.V11,
            zh: '第一讲：肚脐旋转点（Tab Point）连续 Drop Spin 与定杆收势',
            en: 'Lesson 1: Tab-Point Drop Spins & Crisp Stops',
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
        cover: img.courseConducting,
        lessons: [
          {
            key: 'cond-v12',
            vod: vod.V12,
            zh: '第一讲：主指挥预备拍起拍、声学延迟应对与全场收拍定音',
            en: 'Lesson 1: Podium Prep Beat & Stadium Acoustic Delay',
            tips: ['击拍点（Ictus）保持在胸前同一水平线', '白手套对比深色制服，动作幅度随场地纵深放大'],
            mistakes: ['跟着后场传来的回声被动打拍导致全团越吹越慢', '预备拍缺少呼吸上提提示'],
          },
          {
            key: 'live-replay-v17',
            vod: vod.V17,
            zh: '大师直播回放：15 分钟统一全团起拍与呼吸合奏',
            en: 'Masterclass Replay: Unifying Ensemble Attack & Breathing',
            tips: ['起奏前两拍用肩胸同步吸气统一全团发声瞬态'],
            mistakes: ['打击乐先于管乐半拍进拍导致合奏分层'],
          },
        ],
      },
    ];

    const createdCourseIds = [];
    const lessonIdMap = {};
    for (const [idx, c] of courseDefs.entries()) {
      const cId = scId('course:' + c.slug);
      const stId = scId('stage:' + c.slug);
      const course = await db.course.upsert({
        where: { slug: c.slug },
        update: {},
        create: {
          id: cId,
          slug: c.slug,
          track: c.track,
          level: c.level,
          title: ltext(c.zh, c.en),
          summary: ltext(c.summaryZh, c.summaryEn),
          description: ltext(c.summaryZh, c.summaryEn),
          coverFileId: c.cover,
          teacherId: expert.id,
          access: 'LOGIN',
          learnAccess: 'FREE',
          learningSystem: 'XMarching 标准课程体系',
          status: 'PUBLISHED',
          publishedAt: nowDate,
          sort: idx + 1,
          createdBy: adminUser.id,
        },
      });
      if (course.id !== cId || course.deletedAt || course.status !== 'PUBLISHED')
        throw new Error('请核对展示课程归属及发布状态 ' + c.slug);
      createdCourseIds.push(course.id);

      const stage = await db.courseStage.upsert({
        where: { id: stId },
        update: {},
        create: {
          id: stId,
          courseId: course.id,
          title: '核心技法与视频实训',
          sort: 0,
          unlockRule: 'OPEN',
        },
      });

      if (stage.courseId !== course.id) throw new Error('展示章节归属不一致 ' + c.slug);
      for (const [lIdx, l] of c.lessons.entries()) {
        const lId = scId('lesson:' + l.key);
        const videoPayload = l.vod
          ? { provider: vodProvider, videoId: l.vod, status: 'READY', durationSec: durations.get(l.vod) }
          : { status: 'EMPTY' };
        await db.lesson.upsert({
          where: { id: lId },
          update: {},
          create: {
            id: lId,
            courseId: course.id,
            stageId: stId,
            sort: lIdx + 1,
            kind: 'VIDEO',
            title: ltext(l.zh, l.en),
            summary: ltext(c.summaryZh, c.summaryEn),
            durationSec: videoPayload.durationSec ?? null,
            freePreview: true,
            tips: l.tips,
            mistakes: l.mistakes,
            video: videoPayload,
            createdBy: adminUser.id,
          },
        });
        // Only fill untouched placeholders. Edited titles, trial settings and media stay intact.
        if (l.vod) {
          await db.lesson.updateMany({
            where: {
              id: lId, courseId: cId, stageId: stId, kind: 'VIDEO',
              deletedAt: null, version: 0, video: { equals: { status: 'EMPTY' } },
            },
            data: { video: videoPayload, durationSec: videoPayload.durationSec, version: { increment: 1 } },
          });
        }
        lessonIdMap[l.key] = lId;
        stats.lessonsSeeded++;
      }
      stats.coursesSeeded++;
    }

    // 3D Interactive Practice Lab Course (AVATAR_3D + DRILL_3D + QUIZ with valid XM_TIMELINE_V1)
    const labCourseSlug = 'interactive-drill-3d-lab';
    const labCourse = await db.course.upsert({
      where: { slug: labCourseSlug },
      update: {
        title: ltext('3D 互动跟练实验室：八拍步法与队列变换', '3D Interactive Drill & Movement Lab'),
        coverFileId: img.fieldCover ?? img.doorAcademy,
        access: 'LOGIN',
        learnAccess: 'FREE',
        status: 'PUBLISHED',
        publishedAt: nowDate,
        deletedAt: null,
      },
      create: {
        id: scId('course:' + labCourseSlug),
        slug: labCourseSlug,
        track: 'MARCHING',
        level: 'BEGINNER',
        title: ltext('3D 互动跟练实验室：八拍步法与队列变换', '3D Interactive Drill & Movement Lab'),
        summary: ltext(
          '可自由旋转视角与调速播放的 3D 示范、四人队列走位和拍点互动自测课。',
          'Interactive 3D movement, four-performer drill, and beat-cue quiz.',
        ),
        description: ltext(
          '结合三维场地图、节拍器与多机位视角，帮助队员在家也能直观理解队列坐标与拍点对齐。',
          'Practice drill coordinates and beat timing with interactive 3D playback.',
        ),
        coverFileId: img.fieldCover ?? img.doorAcademy,
        teacherId: expert.id,
        access: 'LOGIN',
        learnAccess: 'FREE',
        learningSystem: 'XMarching 3D 互动实训',
        avatarId: 'drummer-01',
        status: 'PUBLISHED',
        publishedAt: nowDate,
        sort: 5,
        createdBy: adminUser.id,
      },
    });
    const labStageId = scId('stage:' + labCourseSlug);
    await db.courseStage.upsert({
      where: { id: labStageId },
      update: { courseId: labCourse.id, title: '3D 动作与队形实训', unlockRule: 'OPEN' },
      create: {
        id: labStageId,
        courseId: labCourse.id,
        title: '3D 动作与队形实训',
        sort: 0,
        unlockRule: 'OPEN',
      },
    });
    const labSpecs = [
      ['avatar', 'AVATAR_3D', '3D 单人八拍步法示范'],
      ['drill', 'DRILL_3D', '3D 四人对称队列变换'],
      ['quiz', 'QUIZ', '八拍预备拍节奏自测'],
    ];
    for (const [idx, [k, kind, titleZh]] of labSpecs.entries()) {
      const lId = scId('lesson:3d:' + k);
      const tlId = scId('timeline:3d:' + k);
      const data = {
        lesson: 'showcase-3d-' + k,
        bpm: 96,
        meter: '4/4',
        avatar: 'drummer-01',
        field: { width: 24, depth: 16, unit: 'm' },
        sets: [
          { id: 'A', count: 0 },
          { id: 'B', count: 32 },
        ],
        segments: [
          {
            from: 0,
            to: 32,
            type: 'exercise',
            id: 'march_in_place',
            cue: { 'zh-CN': '听清预备四拍，随后按八拍匀速推进' },
            camera: [
              { at: 0, preset: 'front' },
              { at: 16, preset: 'top' },
            ],
          },
        ],
        tracks: {
          performers: Array.from({ length: k === 'drill' ? 4 : 1 }, (_, i) => ({
            id: 'p' + i,
            section: i % 2 === 0 ? 'PERCUSSION' : 'BRASS',
            positions: { A: [i * 2 - 3, 0], B: [i * 2 - 3, 4] },
            actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
          })),
          narration: [{ from: 0, to: 8, text: { 'zh-CN': '保持上身挺拔，脚跟先落，对齐码线' } }],
          practice: [{ from: 0, to: 32, type: 'follow_along' }],
        },
      };
      // 与 server/scripts/dev-batch5-preview.ts 相同的格式：timelineContent(cues, data)，
      // cue 用 atMs/durationMs/kind，自测题放在 QUIZ cue 的 payload 里（data 不允许额外字段）。
      const cues =
        k === 'quiz'
          ? [
              {
                atMs: 0,
                durationMs: 20000,
                kind: 'QUIZ',
                label: '八拍预备拍节奏自测',
                payload: [
                  { key: 'question', value: '听完预备四拍后，第 1 拍迈出的是哪一只脚？' },
                  { key: 'options', value: '["左脚","右脚"]' },
                  { key: 'correctIndex', value: '0' },
                  { key: 'explanation', value: '行进步法统一左脚起步。此自测答案公开，仅用于练习。' },
                ],
              },
            ]
          : [];
      const packed = { cues, data, ...timelineContent(cues, data) };

      await db.lesson.upsert({
        where: { id: lId },
        update: {
          courseId: labCourse.id,
          stageId: labStageId,
          kind,
          title: ltext(titleZh, titleZh),
          durationSec: packed.durationSec,
          freePreview: true,
          timelineId: tlId,
          tips: ['可拖动 3D 场景旋转观察步幅与队形间距', '点击下方倍速按钮切换慢速跟练'],
          mistakes: ['起步第 1 拍重心后仰或间距不均'],
          deletedAt: null,
        },
        create: {
          id: lId,
          courseId: labCourse.id,
          stageId: labStageId,
          sort: idx + 1,
          kind,
          title: ltext(titleZh, titleZh),
          summary: ltext('互动三维时间轴实训课时', 'Interactive 3D timeline lesson'),
          video: { status: 'EMPTY' },
          durationSec: packed.durationSec,
          freePreview: true,
          timelineId: tlId,
          tips: ['可拖动 3D 场景旋转观察步幅与队形间距', '点击下方倍速按钮切换慢速跟练'],
          mistakes: ['起步第 1 拍重心后仰或间距不均'],
          createdBy: adminUser.id,
        },
      });

      await db.lessonTimeline.upsert({
        where: { lessonId: lId },
        update: {
          format: packed.format ?? 'XM_TIMELINE_V1',
          cues,
          data,
          durationSec: packed.durationSec,
          checksum: packed.checksum,
          status: 'PUBLISHED',
        },
        create: {
          id: tlId,
          lessonId: lId,
          format: packed.format ?? 'XM_TIMELINE_V1',
          cues,
          data,
          durationSec: packed.durationSec,
          checksum: packed.checksum,
          status: 'PUBLISHED',
        },
      });
      stats.lessonsSeeded++;
    }
    stats.coursesSeeded++;

    // -------------------------------------------------------------------------
    // 8. Public Clinics (V13 & V14) + Time-Anchored Expert Critiques (2s/5s/8s)
    // -------------------------------------------------------------------------
    const clinicSessionId = scId('clinic:session:winter-2026');
    await db.clinicSession.upsert({
      where: { id: clinicSessionId },
      update: {
        title: '2026 冬季锦标赛赛前队形与打击乐公开看片会（第 4 期）',
        date: new Date(now + 4 * 86_400_000),
        expertPersonIds: [adminPerson.id],
        audience: 'PUBLIC',
        status: 'PUBLISHED',
      },
      create: {
        id: clinicSessionId,
        title: '2026 冬季锦标赛赛前队形与打击乐公开看片会（第 4 期）',
        date: new Date(now + 4 * 86_400_000),
        mode: 'ASYNC',
        expertPersonIds: [adminPerson.id],
        audience: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });

    const clinicSubmissions = [
      {
        id: scId('clinic:sub:diagonal'),
        workId: workMap['clinic-diagonal'],
        showId: showMap['dawn'],
        questions: '请专家重点点评斜线推进第 2 秒至第 8 秒区间内，中段队员的排面直线与间隔控制。',
        anchors: [
          { startMs: 2000, set: '斜线起步对齐点' },
          { startMs: 5000, set: '中段穿插间距检查' },
          { startMs: 8000, set: '定拍收势对齐' },
        ],
        comments: [
          {
            id: scId('clinic:comment:diag-1'),
            startMs: 2000,
            set: '起步对齐',
            body: '【00:02 起步】外侧两位铜管队员第 1 拍步幅略大，建议统一用 22.5 英寸标准 8-to-5 步伐起步，避免斜线前端拉长。',
            tags: ['DRILL_ALIGNMENT', 'STEP_SIZE'],
          },
          {
            id: scId('clinic:comment:diag-2'),
            startMs: 5000,
            set: '中段穿插',
            body: '【00:05 中段】整体肩线保持得很好，目光保持平视前方参照点，不要低头看地面码线。',
            tags: ['POSTURE', 'DRILL_ALIGNMENT'],
          },
          {
            id: scId('clinic:comment:diag-3'),
            startMs: 8000,
            set: '定拍收势',
            body: '【00:08 定拍】最后两拍刹停非常干脆，铜管号口高度一致性达到决赛水准！',
            tags: ['HORN_CARRIAGE'],
          },
        ],
      },
      {
        id: scId('clinic:sub:drumline'),
        workId: workMap['clinic-drumline'],
        showId: showMap['jinmen'],
        questions: '打击乐八拍横向蟹行步合练中，小鼓组左右手重音高度与横向移动稳定性如何进一步提升？',
        anchors: [
          { startMs: 3000, set: '横向交叉步起始' },
          { startMs: 7000, set: '强奏齐击定拍' },
        ],
        comments: [
          {
            id: scId('clinic:comment:drum-1'),
            startMs: 3000,
            set: '蟹行步',
            body: '【00:03 蟹行步】前脚掌发力很稳，注意 3 号鼓手腰部随横移轻微起伏，核心再收紧 10% 鼓面会更平。',
            tags: ['CRAB_STEP', 'BATTERY'],
          },
          {
            id: scId('clinic:comment:drum-2'),
            startMs: 7000,
            set: '强奏定拍',
            body: '【00:07 强奏定拍】6 支小鼓起槌高度非常整齐，弱拍回弹控制在 3 英寸以内，声学颗粒感极佳！',
            tags: ['STICK_HEIGHT', 'UNISON'],
          },
        ],
      },
    ];

    for (const sub of clinicSubmissions) {
      await db.work.update({
        where: { id: sub.workId },
        data: { showId: sub.showId },
      });

      await db.clinicSubmission.upsert({
        where: { sessionId_workId: { sessionId: clinicSessionId, workId: sub.workId } },
        update: {
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          publishedAt: nowDate,
          anchors: sub.anchors,
        },
        create: {
          id: sub.id,
          sessionId: clinicSessionId,
          workId: sub.workId,
          showId: sub.showId,
          teamId: team.id,
          submittedBy: primaryUser.id,
          questions: sub.questions,
          anchors: sub.anchors,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          publishedAt: nowDate,
        },
      });
      for (const c of sub.comments) {
        const anchorJson = { startMs: c.startMs, set: c.set };
        const personaJson = {
          persona: 'TEACHER',
          displayName: '陈明远（主指导）',
          verificationStatus: 'VERIFIED',
        };
        await db.comment.upsert({
          where: { id: c.id },
          update: {
            body: c.body,
            anchor: anchorJson,
            personaSnapshot: personaJson,
            skillTags: c.tags,
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
          },
          create: {
            id: c.id,
            targetType: 'WORK',
            targetId: sub.workId,
            authorUserId: primaryUser.id,
            personaSnapshot: personaJson,
            body: c.body,
            anchor: anchorJson,
            skillTags: c.tags,
            visibility: 'PUBLIC',
            clinicSessionId,
            status: 'PUBLISHED',
          },
        });
      }
      stats.clinicsSeeded++;
    }

    // -------------------------------------------------------------------------
    // 9. Homework (V15 vertical 9:16 student submission + teacher beat critique)
    // -------------------------------------------------------------------------
    const homeworkId = scId('homework:glide-step-vertical');
    await db.homework.upsert({
      where: { id: homeworkId },
      update: {
        status: 'OPEN',
        dueAt: new Date(now + 10 * 86_400_000),
        lessonId: lessonIdMap['glide-v08'] ?? null,
      },
      create: {
        id: homeworkId,
        scopeType: 'TEAM',
        scopeId: team.id,
        sectionCode: 'BRASS',
        lessonId: lessonIdMap['glide-v08'] ?? null,
        title: '8 步 5 码滑步与持号竖屏自拍作业（第 1 周）',
        instructions: '使用手机竖屏录制 10 秒 120 BPM 行进滑步视频，正面或 45° 侧面拍摄全身步伐与上身稳定性。',
        kind: 'VIDEO',
        dueAt: new Date(now + 10 * 86_400_000),
        createdBy: primaryUser.id,
        creatorType: 'user',
        status: 'OPEN',
      },
    });
    if (privV15 && vod.V15) {
      const subId = scId('hw-sub:v15');
      await db.homeworkSubmission.upsert({
        where: { id: subId },
        update: {
          fileId: privV15.fileId,
          videoId: vod.V15,
          vodProvider,
          mediaStatus: 'READY',
          durationSec: durations.get(vod.V15),
          retainUntil,
          status: 'GRADED',
          grade: 94,
          feedback: '脚跟落地滚转流畅，第 4 秒持号稳定度极佳；第 7 秒收步时注意保持号口水平不下沉。',
          gradedBy: primaryUser.id,
        },
        create: {
          id: subId,
          homeworkId,
          userId: partnerUser.id,
          attempt: 1,
          fileId: privV15.fileId,
          note: '按 120 BPM 节拍器完成 8 步 5 码竖屏录制，请老师点评第 4 秒与第 7 秒转身稳定性。',
          status: 'GRADED',
          grade: 94,
          feedback: '脚跟落地滚转流畅，第 4 秒持号稳定度极佳；第 7 秒收步时注意保持号口水平不下沉。',
          gradedBy: primaryUser.id,
          mediaStatus: 'READY',
          vodProvider,
          videoId: vod.V15,
          durationSec: durations.get(vod.V15),
          retainUntil,
        },
      });
    }

    // -------------------------------------------------------------------------
    // 10. Cloud Band Challenge (V16a snare + V16b trumpet + FFmpeg split-screen)
    // -------------------------------------------------------------------------
    const cbChallengeId = scId('challenge:cloud-band-2026');
    await db.challenge.upsert({
      where: { id: cbChallengeId },
      update: {
        title: '2026 云乐团合奏挑战 · 行进小鼓 × 铜管双声部合排',
        status: 'OPEN',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 30 * 86_400_000),
      },
      create: {
        id: cbChallengeId,
        title: '2026 云乐团合奏挑战 · 行进小鼓 × 铜管双声部合排',
        kind: 'CLOUD_BAND',
        rules: '按 120 BPM 统一起拍录制个人声部视频并提交分轨，导师选中分轨后自动由 FFmpeg 合成双画幅云合奏成片。',
        scopeType: 'TEAM',
        scopeId: team.id,
        sectionCode: 'PERCUSSION',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 30 * 86_400_000),
        status: 'OPEN',
      },
    });

    if (privV16a && privV16b) {
      const t1Id = scId('cb-track:snare');
      const t2Id = scId('cb-track:trumpet');
      await db.cloudBandTrack.upsert({
        where: { id: t1Id },
        update: {
          status: 'SELECTED',
          offsetMs: 0,
          gain: 1,
          retainUntil,
          version: 1,
        },
        create: {
          id: t1Id,
          challengeId: cbChallengeId,
          userId: primaryUser.id,
          fileId: privV16a.fileId,
          note: '行进小鼓主节奏声部（120 BPM · V16a 实拍）',
          status: 'SELECTED',
          offsetMs: 0,
          gain: 1,
          retainUntil,
          version: 1,
        },
      });
      await db.cloudBandTrack.upsert({
        where: { id: t2Id },
        update: {
          status: 'SELECTED',
          offsetMs: 0,
          gain: 1,
          retainUntil,
          version: 1,
        },
        create: {
          id: t2Id,
          challengeId: cbChallengeId,
          userId: partnerUser.id,
          fileId: privV16b.fileId,
          note: '行进小号主旋律声部（120 BPM · V16b 实拍）',
          status: 'SELECTED',
          offsetMs: 0,
          gain: 1,
          retainUntil,
          version: 1,
        },
      });

      // Render a real FFmpeg side-by-side split-screen duet MP4 from V16a + V16b!
      tmpDir = await mkdtemp(join(tmpdir(), 'xm-cloudband-'));
      const mixOut = join(tmpDir, 'duet-mix.mp4');
      try {
        await execFileAsync(mediaTool('ffmpeg'), [
          '-y',
          '-v',
          'error',
          '-threads',
          '1',
          '-i',
          privV16a.fullPath,
          '-threads',
          '1',
          '-i',
          privV16b.fullPath,
          '-filter_complex_threads',
          '1',
          '-filter_complex',
          '[0:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,setsar=1[v0];' +
            '[1:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,setsar=1[v1];' +
            '[v0][v1]hstack=inputs=2[v];' +
            '[0:a][1:a]amix=inputs=2:duration=shortest:normalize=0[a]',
          '-map',
          '[v]',
          '-map',
          '[a]',
          '-c:v',
          'libx264',
          '-threads:v',
          '2',
          '-preset',
          'veryfast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          '-shortest',
          '-t',
          '60',
          mixOut,
        ], { timeout: 600000, killSignal: 'SIGKILL' });
        const mixBytes = await readFile(mixOut);
        const mixInfo = await stat(mixOut);
        const mixDuration = await probeDuration(mixOut);
        const mixId = scId('cb-mix:duet-v16');
        const mixKey = `cloud-band/mixes/${mixId}.mp4`;
        await providers.s3.send(
          new PutObjectCommand({
            Bucket: privateBucket,
            Key: mixKey,
            Body: mixBytes,
            ContentType: 'video/mp4',
          }),
        );
        const mixInputs = [
          { trackId: t1Id, version: 1, fileId: privV16a.fileId, offsetMs: 0, gain: 1 },
          { trackId: t2Id, version: 1, fileId: privV16b.fileId, offsetMs: 0, gain: 1 },
        ];
        await db.cloudBandMix.upsert({
          where: { id: mixId },
          update: {
            status: 'READY',
            objectKey: mixKey,
            size: mixInfo.size,
            inputs: mixInputs,
            durationSeconds: mixDuration,
            retainUntil,
          },
          create: {
            id: mixId,
            challengeId: cbChallengeId,
            createdBy: primaryUser.id,
            creatorType: 'user',
            durationSeconds: mixDuration,
            inputs: mixInputs,
            status: 'READY',
            objectKey: mixKey,
            size: mixInfo.size,
            retainUntil,
          },
        });
        stats.cloudBandMixRendered = true;
      } catch (err) {
        console.warn('FFmpeg cloud-band mix warning:', err.message);
      }
    }

    // -------------------------------------------------------------------------
    // 11. Live Sessions (V17 REPLAY_READY + Upcoming SCHEDULED Masterclass)
    // -------------------------------------------------------------------------
    const replayLiveId = scId('live:masterclass-replay-v17');
    await db.liveSession.upsert({
      where: { id: replayLiveId },
      update: {},
      create: {
        id: replayLiveId,
        title: '大师公开课 · 统一全团起拍与呼吸合奏',
        hostUserId: primaryUser.id,
        assistantIds: [],
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        courseId: createdCourseIds[3] ?? createdCourseIds[0] ?? null,
        startAt: new Date(now - 3 * 86_400_000),
        endAt: new Date(now - 3 * 86_400_000 + 3600_000),
        startedAt: new Date(now - 3 * 86_400_000),
        endedAt: new Date(now - 3 * 86_400_000 + 3600_000),
        status: 'ENDED',
        presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
        quizzes: [],
        createdBy: primaryUser.id,
      },
    });
    if (vod.V17) {
      // Attach only a matching demo lesson to a still-empty replay, atomically.
      await db.$transaction(async (tx) => {
        const replay = await tx.lesson.findUnique({ where: { id: lessonIdMap['live-replay-v17'] } });
        if (
          !replay || replay.deletedAt || replay.liveSessionId || replay.kind !== 'VIDEO' ||
          replay.courseId !== createdCourseIds[3] || replay.video?.videoId !== vod.V17 ||
          replay.video?.status !== 'READY' || replay.video?.provider !== vodProvider
        ) return;
        const linked = await tx.liveSession.updateMany({
          where: {
            id: replayLiveId, version: 1, status: 'ENDED', courseId: replay.courseId,
            replayLessonId: null, replayVideoId: null,
          },
          data: { status: 'REPLAY_READY', replayLessonId: replay.id, replayVideoId: vod.V17, version: { increment: 1 } },
        });
        if (linked.count) {
          await tx.lesson.update({
            where: { id: replay.id, version: replay.version, deletedAt: null, liveSessionId: null },
            data: { liveSessionId: replayLiveId, version: { increment: 1 } },
          });
        }
      }, { timeout: 45000 });
    }

    await db.liveSession.upsert({
      where: { id: scId('live:upcoming-drill-qna') },
      update: {
        startAt: new Date(now + 2 * 86_400_000),
        endAt: new Date(now + 2 * 86_400_000 + 5400_000),
        status: 'SCHEDULED',
      },
      create: {
        id: scId('live:upcoming-drill-qna'),
        title: '2026 冬季锦标赛赛前规则解读与编导答疑直播',
        hostUserId: primaryUser.id,
        assistantIds: [],
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        courseId: createdCourseIds[0] ?? null,
        startAt: new Date(now + 2 * 86_400_000),
        endAt: new Date(now + 2 * 86_400_000 + 5400_000),
        status: 'SCHEDULED',
        presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
        quizzes: [],
        createdBy: primaryUser.id,
      },
    });

    if (isLocalDb) {
      const sessionId = scId('live:team-brass-rehearsal');
      await db.liveSession.upsert({
        where: { id: sessionId },
        update: {},
        create: {
          id: sessionId,
          title: '铜管分部合排 · 八拍换位与呼吸',
          hostUserId: primaryUser.id,
          assistantIds: [],
          scopeType: 'TEAM',
          scopeId: team.id,
          startAt: new Date(now + 86400000),
          endAt: new Date(now + 86400000 + 2700000),
          status: 'SCHEDULED',
          presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
          quizzes: [],
          createdBy: primaryUser.id,
        },
      });
    }

    // -------------------------------------------------------------------------
    // 12. Community Spaces, Posts (incl. V18 showcase), Q&A, Knowledge, Streak, Opp
    // -------------------------------------------------------------------------
    let publicSpace = await db.space.findFirst({ where: { tier: 'PUBLIC', status: 'ACTIVE' } });
    if (!publicSpace) {
      publicSpace = await db.space.upsert({
        where: { code: 'marching-square' },
        update: { status: 'ACTIVE', tier: 'PUBLIC' },
        create: {
          id: scId('space:marching-square'),
          code: 'marching-square',
          name: '行进艺术公开广场',
          kind: 'SQUARE',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          tier: 'PUBLIC',
          status: 'ACTIVE',
        },
      });
    }

    const q1Id = scId('post:q1-snare-rebound');
    const a1Id = scId('post:a1-snare-rebound');
    await db.communityPost.upsert({
      where: { id: q1Id },
      update: { status: 'PUBLISHED', visibility: 'PUBLIC', acceptedAnswerId: a1Id },
      create: {
        id: q1Id,
        spaceId: publicSpace.id,
        type: 'QUESTION',
        authorUserId: partnerUser.id,
        personaSnapshot: { persona: 'STUDENT', displayName: partnerUser.nickname },
        title: '120 BPM 行进小鼓 16 分音符双击总感觉右手压死鼓皮，怎么练弹性回弹？',
        body: '合排《鼓动津门》中段 120 BPM 连续双击时，第 3 拍开始前臂发紧导致第二击声音发闷，求各位打击乐导师指点分解练习方法。',
        structured: { section: 'PERCUSSION', bpm: 120 },
        fileIds: img.coursePercussion ? [img.coursePercussion] : [],
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        usefulCount: 19,
      },
    });
    await db.communityPost.upsert({
      where: { id: a1Id },
      update: { status: 'PUBLISHED', visibility: 'PUBLIC' },
      create: {
        id: a1Id,
        spaceId: publicSpace.id,
        type: 'ANSWER',
        parentId: q1Id,
        authorUserId: primaryUser.id,
        personaSnapshot: { persona: 'TEACHER', displayName: '陈明远（主指导）', verified: true },
        body: '核心是把“向下砸两下”改成“一次手腕起落 + 手指轻托第二次自然回弹”。建议先降速到 84 BPM 练 8-on-a-Hand 与双跳分解（Daddy-Mammy），每击完成后鼓槌立刻自然弹回 6 英寸预备位，绝不压皮。',
        structured: { expertVerified: true },
        fileIds: [],
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        expertCheckedBy: primaryUser.id,
        expertCheckedAt: nowDate,
        usefulCount: 27,
      },
    });
    await db.communityPost.update({
      where: { id: q1Id },
      data: { acceptedAnswerId: a1Id },
    });

    await db.communityPost.upsert({
      where: { id: scId('post:share-tunnel-v18') },
      update: { status: 'PUBLISHED', visibility: 'PUBLIC' },
      create: {
        id: scId('post:share-tunnel-v18'),
        spaceId: publicSpace.id,
        type: 'SHARE',
        authorUserId: primaryUser.id,
        personaSnapshot: { persona: 'TEACHER', displayName: '陈明远（主指导）', verified: true },
        title: '上场前三分钟：系紧帽带，踏入晨光（2026 赛季实录花絮）',
        body: '每一次踏出赛场通道前的深呼吸，都是整个赛季数百小时排练的凝聚。完整实拍短片已同步上线赛季回顾《上场前三分钟》，欢迎各位队员在评论区打卡你们的赛前仪式！',
        structured: { linkedWorkId: workMap['tunnel-walkout'], videoKey: 'V18' },
        fileIds: img.fieldCover ? [img.fieldCover] : [],
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        usefulCount: 42,
      },
    });

    // Knowledge Cards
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
          id: scId('card:' + card.slug),
          slug: card.slug,
          title: card.title,
          summary: card.summary,
          keyPoints: card.keyPoints,
          mistakes: card.mistakes,
          demoAnchors: [],
          sourcePostIds: [q1Id],
          authorPersonIds: [adminPerson.id],
          skillTags: ['MARCHING', 'PERCUSSION'],
          gearIds: createdGearIds.slice(0, 2),
          courseIds: createdCourseIds.slice(0, 2),
          status: 'PUBLISHED',
          createdBy: primaryUser.id,
        },
      });
    }

    // Festival Challenge + Open Opportunity
    await db.challenge.upsert({
      where: { id: scId('challenge:120bpm-glide-7days') },
      update: {
        kind: 'FESTIVAL',
        status: 'OPEN',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 12 * 86_400_000),
      },
      create: {
        id: scId('challenge:120bpm-glide-7days'),
        title: '7 天 120 BPM 8-to-5 滑步与双击等高跟练打卡赛',
        kind: 'FESTIVAL',
        rules: '每日完成一节学堂核心视频课或 3D 跟练打卡，连续 7 天点亮 2026 赛季训练印章。',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        sectionCode: 'PERCUSSION',
        startAt: new Date(now - 2 * 86_400_000),
        endAt: new Date(now + 12 * 86_400_000),
        status: 'OPEN',
      },
    });

    const coachRecruitment = {
      type: 'COACH_JOB',
      status: 'OPEN',
      deadline: new Date(now + 21 * 86_400_000),
      startsAt: new Date(now + 28 * 86_400_000),
      endsAt: new Date(now + 45 * 86_400_000),
    };
    await db.opportunity.upsert({
      where: { id: scId('opp:winter-guard-coach-2026') },
      update: coachRecruitment,
      create: {
        id: scId('opp:winter-guard-coach-2026'),
        posterType: 'TEAM',
        posterId: team.id,
        createdBy: primaryUser.id,
        ...coachRecruitment,
        title: '2026 冬季室内锦标赛青年乐团招募行进铜管分排助教与旗舞客座编导',
        description: '周末集中排练（每周六日 09:00–16:30），负责铜管呼吸合奏校准与 16 人现代旗舞视觉段落细排。',
        requirements: '具备 DCI / WGI / 津宝大赛参赛或带队经验，熟悉队形坐标图识读者优先。',
        regionCode: 'CN-TJ',
        compensation: '提供往返差旅补贴与联盟认证指导课时津贴',
        acceptsMinors: false,
        needsGuardianConsent: false,
      },
    });

    console.log(
      JSON.stringify(
        {
          ok: true,
          adminUsername: 'admin',
          adminAccountStatus,
          frontendUsername: 'admin',
          frontendEmail: 'admin@xmarching.local',
          vodProvider,
          ...stats,
          vodKeysBound: Object.entries(vod)
            .filter(([, v]) => Boolean(v))
            .map(([k, v]) => `${k}:${v}`),
        },
        null,
        2,
      ),
    );
  } finally {
    if (tmpDir) await rm(tmpDir, { recursive: true, force: true });
    providers.close?.();
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
