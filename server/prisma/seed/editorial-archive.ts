import { PrismaClient } from '../../src/generated/prisma/client';
import { DemoAssets, demoId, ltext } from './demo-assets';
import source from './jinbao-2026.json';

const report = 'https://news.cri.cn/2026-07-22/60fa5fd3-a60d-4861-98c2-d67e6ed075f7.html';
const articles = [
  {
    slug: 'jinbao-2026-parade-recap',
    category: 'NEWS',
    reference: 'event',
    photo: 'jinbao-cover.jpg',
    alt: ltext('天津宝坻体育馆全景', 'Panorama of Baodi District Gymnasium'),
    title: ltext(
      '从潮白河畔到宝坻体育馆：2026 津宝巡游回顾',
      'From the Chaobai River to Baodi Gymnasium: the 2026 Jinbao parade',
    ),
    summary: ltext(
      '7 月 21 日上午，各地乐团在潮白河国家湿地公园巡游；当晚的文艺展演与颁奖典礼在宝坻体育馆举行。',
      'Bands paraded in Chaobai River National Wetland Park on July 21. That evening, the gala and awards ceremony took place at Baodi Gymnasium.',
    ),
    body: ltext(
      '<p>2026 年 7 月 21 日，津宝音乐嘉年华把演出从赛场带到了潮白河畔。管乐、打击乐和旗舞队伍参加了上午的盛装巡游，市民和游客沿途观看。晚间，演出移至天津宝坻体育馆，举行文艺展演和颁奖典礼。</p><p>本届嘉年华包括行进艺术比赛、盛装巡游和文艺展演。想了解竞赛和巡游分别在哪一天举行，可从下方本届赛事档案查看组委会日程。</p><p>报道来源：<a href="' +
        report +
        '">天津日报，2026 年 7 月 22 日，国际在线转载</a>。配图为项目资料库中的宝坻体育馆全景。</p>',
      '<p>On July 21, 2026, ensembles took the Jinbao Music Carnival beyond the competition venue. Winds, percussion and color guard appeared in the morning parade at Chaobai River National Wetland Park. Performers reconvened at Baodi Gymnasium for the evening gala and awards ceremony.</p><p>The carnival comprised a marching arts competition, a parade and a gala. The event archive below gives the organizing committee’s dates for each part.</p><p>Source: <a href="' +
        report +
        '">Tianjin Daily, July 22, 2026, republished by CRI Online</a>. The cover is a project-supplied photograph of the gymnasium.</p>',
    ),
  },
  {
    slug: 'jinbao-2026-rules-guide',
    category: 'ANNOUNCEMENT',
    reference: 'event',
    photo: 'gallery-3.jpg',
    alt: ltext('资料图：DCA 锦标赛奖杯', 'Archive image: DCA championship trophy'),
    title: ltext(
      '章程导读：津宝 2026 怎样区分团体、组合和个人项目',
      'Reading the 2026 Jinbao rules: bands, ensembles and soloists',
    ),
    summary: ltext(
      '从人数、表演区域和参赛费三个角度，读懂已结束的这一届大赛。',
      'A guide to performer counts, field dimensions and entry fees for this past edition.',
    ),
    body: ltext(
      '<p>本届章程将不少于 30 名实际表演者的队伍列为团体项目，5 至 29 人参加组合项目。个人项目包括行进小鼓、多音鼓、旗舞和指挥杖。团体和组合完成一套 5 至 10 分钟的节目，最大表演区域为 40 米 × 30 米。</p><p>团体每队每项 6,000 元，组合每队每项 2,000 元，个人每人每项 800 元。章程另列国外参赛队伍每人 200 美元，含参赛费及规定行程内的餐费、住宿费和交通费。</p><p>本届报名与缴费已于 2026 年 7 月 1 日截止。资料依据为组委会 2026 年 3 月 6 日章程第七、十及十七条。完整项目、奖项和器材清单见本届赛事档案。</p>',
      '<p>Under this edition’s rules, bands had at least 30 performers and ensembles had 5–29. Solo categories included marching snare, multi-tenors, flag and drum major mace. Bands and ensembles presented a 5–10 minute show within a maximum area of 40 by 30 metres.</p><p>The fee per entry was CNY 6,000 per band, CNY 2,000 per ensemble and CNY 800 per soloist. A separate fee of USD 200 per person applied to overseas teams and included entry, meals, accommodation and transport on the official itinerary.</p><p>Entry and payment closed on July 1, 2026. Source: articles 7, 10 and 17 of the committee’s March 6 regulations. The event archive lists the full divisions, awards and equipment.</p>',
    ),
  },
  {
    slug: 'training-base-rehearsal-rooms',
    category: 'TRAINING',
    reference: 'base',
    photo: 'base-hall.jpg',
    alt: ltext('行进艺术培训基地操练室', 'Rehearsal room at the marching arts training base'),
    title: ltext(
      '走进实训基地：操练室和多媒体教室',
      'Inside the training base: the rehearsal room and multimedia classroom',
    ),
    summary: ltext(
      '从基地铭牌和两处教学空间认识联盟的师资培训工作。',
      'The base plaque and photographs introduce two spaces used for marching arts education.',
    ),
    body: ltext(
      '<p>基地铭牌记录了与天津市津宝乐器有限公司联合打造行进艺术培训基地的合作。资料照片展示了操练室和行进多媒体教室：一处留有排练所需的活动空间，另一处配备课堂展示设备。下方的基地档案收录了两处空间的照片。</p><p>联盟基础文案还记载，2025 年联盟协助中央音乐学院、浙江音乐学院组织行进艺术师资培训。这是对既有教学工作的介绍。希望了解新一期培训的读者，可通过本站培训咨询联系联盟。</p><p>资料来源：联盟《网站基础文案内容》及客户提供的实训基地铭牌与教室照片。</p>',
      '<p>The plaque records a collaboration with Tianjin Jinbao Musical Instrument Co., Ltd. to establish the training base. The photographs show a rehearsal room with space to move and a multimedia classroom equipped for teaching. Both can be viewed in the base profile below.</p><p>The alliance’s website brief also records its support for teacher training organized by the Central Conservatory of Music and Zhejiang Conservatory of Music in 2025. Readers can contact the alliance about future training opportunities.</p><p>Sources: the alliance’s website brief and the supplied photographs of the base plaque and teaching spaces.</p>',
    ),
  },
  {
    slug: 'japan-2024-study-visit',
    category: 'STUDY_TOUR',
    reference: null,
    photo: null,
    alt: null,
    title: ltext(
      '研学档案：2024 年中国行进艺术师资代表团赴日观摩',
      'Study archive: the Chinese marching arts teachers’ visit to Japan in 2024',
    ),
    summary: ltext(
      '联盟在 2024 年组织中国行进艺术师资代表团赴日本观摩交流。',
      'In 2024, the alliance organized a visit to Japan for a delegation of Chinese marching arts educators.',
    ),
    body: ltext(
      '<p>据联盟基础文案，2024 年联盟组织中国行进艺术师资代表团赴日本观摩交流。邀请国际专家来华培训与组织中国教师出访，是联盟开展专业交流的两种方式。</p><p>同年，联盟将公众号、视频号、抖音和小红书用于发布行进艺术内容。平台原名可在“关于我们”查阅。本条记录的是 2024 年的师资交流，不受理新行程报名。</p><p>资料来源：联盟《网站基础文案内容》“关于我们”。</p>',
      '<p>The alliance’s website brief records a visit to Japan in 2024 for a delegation of Chinese marching arts educators. Overseas observation visits complement the alliance’s work inviting international specialists to teach in China.</p><p>That year the alliance also brought together its WeChat, WeChat Channels, Douyin and Xiaohongshu accounts for publishing marching arts material. Account names appear in About Us. This entry documents the 2024 visit.</p><p>Source: the About Us section of the alliance’s website brief.</p>',
    ),
  },
  {
    slug: 'liu-xinbo-marching-profile',
    category: 'NEWS',
    reference: null,
    photo: 'liu-xinbo.jpg',
    alt: source.expert.name,
    title: ltext('人物档案：刘新波与行进指挥', 'Profile: Liu Xinbo and marching command'),
    summary: ltext(
      '刘新波曾任中国人民解放军军乐团编导、行进指挥。名人堂收录了他的肖像与履历。',
      'The Hall of Fame records Liu Xinbo’s work as a choreographer and marching conductor with the PLA Military Band.',
    ),
    body: ltext(
      `<p>刘新波来自北京，担任 XMarching 国际行进艺术联盟主席，曾在中国人民解放军军乐团从事编导和行进指挥工作。</p><p>《刘新波简介》还记载了他担任亚洲鼓乐联盟（DCA）董事和中国音协行进管乐联合会副会长的经历。可在<a href="/zh-cn/experts/${source.expert.id}">名人堂人物档案</a>查阅他的肖像和完整简介。</p><p>资料来源：《刘新波简介》与人物原照。</p>`,
      `<p>Beijing-based Liu Xinbo is president of Xmarching Arts International and a former choreographer and marching conductor with the PLA Military Band.</p><p>His biography also lists his service on the board of Drum Corps Asia and as vice president of the marching band federation of the Chinese Musicians Association. The <a href="/en/experts/${source.expert.id}">Hall of Fame profile</a> includes his portrait and biography.</p><p>Source: Liu Xinbo’s biography and portrait.</p>`,
    ),
  },
] as const;

export async function seedEditorialArchive(
  db: PrismaClient,
  assets: DemoAssets,
  adminId: string,
  seasonId: string,
  baseId: string,
) {
  const targets = {
    event: { type: 'EVENT', id: source.event.id },
    base: { type: 'BASE', id: baseId },
  };
  const publishedAt = new Date();
  for (const item of articles) {
    const id = demoId('source:article:' + item.slug);
    const coverFileId =
      item.photo && item.alt ? await assets.sourceFile(item.photo, item.alt) : null;
    await db.$transaction(async (tx) => {
      await tx.article.createMany({
        skipDuplicates: true,
        data: {
          id,
          slug: item.slug,
          categoryCode: item.category,
          seasonId: item.reference === 'event' ? seasonId : null,
          title: item.title,
          summary: item.summary,
          content: item.body,
          coverFileId,
          tags: [],
          seo: { title: item.title, description: item.summary },
          pinned: item.slug === 'jinbao-2026-parade-recap',
          status: 'PUBLISHED',
          publishedAt,
          createdBy: adminId,
          updatedBy: adminId,
        },
      });
      if (
        !item.reference ||
        !(await tx.article.findUnique({ where: { id }, select: { id: true } }))
      )
        return;
      const target = targets[item.reference];
      await tx.editorialRelation.createMany({
        skipDuplicates: true,
        data: {
          id: demoId('source:article-link:' + item.slug),
          ownerType: target.type,
          ownerId: target.id,
          targetType: 'ARTICLE',
          targetId: id,
          evidence: item.title['zh-CN'],
          enabled: true,
          updatedBy: adminId,
        },
      });
    });
  }

  for (const [sort, slug] of [
    'jinbao-2026-parade-recap',
    'training-base-rehearsal-rooms',
  ].entries()) {
    const item = articles.find((article) => article.slug === slug)!;
    const article = await db.article.findUnique({
      where: { id: demoId('source:article:' + slug) },
      select: { id: true },
    });
    if (!article || !item.photo || !item.alt) continue;
    const cover = await assets.sourceFile(item.photo, item.alt, 'BANNER_IMAGE');
    await db.banner.createMany({
      skipDuplicates: true,
      data: {
        id: demoId('source:banner:' + slug),
        position: 'HOME_HERO',
        title: item.title,
        subtitle: item.summary,
        imagePc: { 'zh-CN': cover, en: cover },
        imageMobile: { 'zh-CN': cover, en: cover },
        linkType: 'ARTICLE',
        linkTarget: article.id,
        openInNewTab: false,
        enabled: true,
        sort,
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
  }
}
