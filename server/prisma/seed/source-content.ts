import { seedEditorialArchive } from './editorial-archive';
import { refreshSeedContent } from './refresh-content';
import { Env } from '../../src/config/env';
import { ulid } from 'ulid';
import { PrismaClient } from '../../src/generated/prisma/client';
import { DemoAssets, demoId, ltext } from './demo-assets';
import source from './jinbao-2026.json';

export const sourceExpertId = source.expert.id;

// These public records also exist in the original development DB. Reuse their IDs
// and leave subsequent editorial updates (including unpublishing) intact.
export async function seedSourceContent(
  db: PrismaClient,
  assets: DemoAssets,
  seasonId: string,
  adminId: string,
) {
  const by = { createdBy: adminId, updatedBy: adminId };
  const { event, expert } = source;
  if (!(await db.event.findUnique({ where: { slug: event.slug } }))) {
    const coverFileId = await assets.sourceFile('jinbao-cover.jpg', event.name);
    const media = await Promise.all(
      source.gallery.map(async ({ filename, caption }, sort) => ({
        id: demoId('jinbao-photo:' + sort),
        eventId: event.id,
        type: 'PHOTO' as const,
        sort,
        caption,
        fileId: await assets.sourceFile(filename, caption),
      })),
    );
    await db.$transaction(async (tx) => {
      const { count } = await tx.event.createMany({
        skipDuplicates: true,
        data: {
          ...event,
          seasonId,
          coverFileId,
          feeUnit: 'PER_TEAM',
          registrationMode: 'CONTACT',
          allianceRole: 'CO_ORGANIZER',
          organizer: ltext('津宝音乐嘉年华组委会', 'Jinbao Music Carnival Organizing Committee'),
          status: 'PUBLISHED',
          publishedAt: new Date(),
          ...by,
        },
      });
      if (!count) return;
      await tx.eventScheduleItem.createMany({
        data: source.schedule.map((item, sort) => ({
          ...item,
          sort,
          eventId: event.id,
          id: demoId('jinbao-schedule:' + sort),
        })),
      });
      await tx.eventMedia.createMany({ data: media });
    });
  }
  if (!(await db.expert.findUnique({ where: { id: expert.id } }))) {
    const photoFileId = await assets.sourceFile('liu-xinbo.jpg', expert.name);
    await db.expert.upsert({
      where: { id: expert.id },
      update: {},
      create: { ...expert, photoFileId, status: 'PUBLISHED', ...by },
    });
  }
}

// Only client-supplied records belong in this dataset. Upserts keep later editorial changes.
export async function seedPublicContent(db: PrismaClient, adminId: string) {
  const env = new Env();
  const assets = new DemoAssets(db, env, adminId);
  const by = { createdBy: adminId, updatedBy: adminId };
  try {
    const season = await db.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('season-current',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
      const current = await tx.season.count({ where: { isCurrent: true, deletedAt: null } });
      return tx.season.upsert({
        where: { year: 2026 },
        update: {},
        create: {
          id: ulid(),
          year: 2026,
          name: ltext('2026 赛季', '2026 Season'),
          isCurrent: !current,
          status: 'PUBLISHED',
          notice: {},
          scheduleNote: {},
          ...by,
        },
      });
    });
    await seedSourceContent(db, assets, season.id, adminId);
    const baseName = ltext('行进艺术培训基地', 'Marching arts training base');
    const baseSlug = 'marching-arts-training-base';
    if (!(await db.base.findUnique({ where: { slug: baseSlug } }))) {
      const [coverFileId, hall, classroom] = await Promise.all([
        assets.sourceFile('base-entrance.jpg', baseName),
        assets.sourceFile('base-hall.jpg', ltext('操练室', 'Rehearsal room')),
        assets.sourceFile('base-classroom.jpg', ltext('行进多媒体教室', 'Multimedia classroom')),
      ]);
      await db.base.upsert({
        where: { slug: baseSlug },
        update: {},
        create: {
          id: demoId('source:training-base'),
          slug: baseSlug,
          name: baseName,
          region: ltext('中国', 'China'),
          coverFileId,
          gallery: [hall, classroom],
          summary: ltext(
            '天津市津宝乐器有限公司参与联合打造的行进艺术培训基地。',
            'A marching arts training base developed in collaboration with Tianjin Jinbao Musical Instrument Co., Ltd.',
          ),
          content: ltext(
            '<p>基地设有操练室和行进多媒体教室，用于行进艺术的培训与实践。</p>',
            '<p>The base has a rehearsal room and a multimedia classroom for marching arts training and practice.</p>',
          ),
          address: {},
          status: 'PUBLISHED',
          ...by,
        },
      });
    }
    const handles = [
      ['XIAOHONGSHU', '行进艺术'],
      ['WECHAT_CHANNELS', 'XMarching行进艺术'],
      ['DOUYIN', '行进艺术'],
      ['WECHAT_OFFICIAL', 'XMarching行进艺术'],
    ].map(([platform, accountName]) => ({ platform, accountName, enabled: true }));
    await db.siteSetting.updateMany({
      where: { key: 'site.social', version: 0, value: { equals: [] } },
      data: { value: handles, version: { increment: 1 } },
    });
    const { expert } = source;
    const photo = await assets.sourceFile('liu-xinbo.jpg', expert.name);
    await db.leader.upsert({
      where: { id: demoId('source:president') },
      update: {},
      create: {
        id: demoId('source:president'),
        name: expert.name,
        country: expert.country,
        avatarFileId: photo,
        position: 'PRESIDENT',
        enabled: true,
        ...by,
      },
    });
    const wechatQrFileId = await assets.sourceFile(
      'alliance-wechat.jpg',
      ltext('联盟企业微信客服', 'Alliance WeCom contact'),
      'QR_CODE',
    );
    await db.customerService.upsert({
      where: { id: demoId('source:contact') },
      update: {},
      create: {
        id: demoId('source:contact'),
        name: ltext('联盟咨询', 'Alliance enquiries'),
        email: 'xmarching@126.com',
        wechatQrFileId,
        workingHours: {},
        autoReply: {},
        languages: [],
        scenes: ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP'],
        enabled: true,
        ...by,
      },
    });
    await db.$transaction(async (tx) => {
      const title = ltext('联盟简介', 'About the alliance');
      const content = ltext(
        '<p>Xmarching 国际行进艺术联盟起始于一群国际行进艺术专家的朋友圈。历经二十余年，联盟逐步开展艺术展演、专业培训、国际交流与平台建设，推动中国行进艺术的发展。</p>',
        '<p>Xmarching Arts International began as a circle of marching arts specialists. Over more than two decades, its work has grown to include performances, professional training, international exchange and platforms for the marching arts in China.</p>',
      );
      const publishedAt = new Date();
      const claimed = await tx.page.updateMany({
        where: { key: 'ABOUT_INTRO', currentVersion: 0, version: 0 },
        data: {
          title,
          content,
          currentVersion: 1,
          version: { increment: 1 },
          publishedAt,
          updatedBy: adminId,
        },
      });
      if (claimed.count)
        await tx.pageVersion.create({
          data: {
            id: ulid(),
            pageKey: 'ABOUT_INTRO',
            title,
            content,
            versionNo: 1,
            requireReconsent: false,
            publishedAt,
            publishedBy: adminId,
          },
        });
    });
    const base = await db.base.findUniqueOrThrow({
      where: { slug: baseSlug },
      select: { id: true },
    });
    await seedEditorialArchive(db, assets, adminId, season.id, base.id);
    await db.season.updateMany({
      where: { id: season.id, deletedAt: null, notice: { equals: {} } },
      data: {
        notice: ltext(
          '<p>本赛季津宝大赛已结束。赛事档案保留组委会章程、当届费用、日程和相册。报名及缴费已于 2026 年 7 月 1 日截止。</p>',
          '<p>The 2026 Jinbao competition has ended. Its archive contains the regulations, fees, schedule and photographs. Entry and payment closed on July 1, 2026.</p>',
        ),
        version: { increment: 1 },
      },
    });
    await refreshSeedContent(
      env,
      [
        'site',
        'home',
        'about',
        'experts',
        'events',
        'seasons',
        'customer-services',
        'articles',
        'banners',
        'pages',
        'sitemap',
        'season:2026',
        'base:' + baseSlug,
        'expert:' + sourceExpertId,
        'event:' + source.event.slug,
      ],
      'public-search-rebuild',
    );
  } finally {
    assets.close();
  }
}
