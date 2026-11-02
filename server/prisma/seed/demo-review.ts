import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId, ltext } from './demo-assets';

export async function seedDemoReview(
  db: PrismaClient,
  adminId: string,
  seasonId: string,
  coverFileId: string,
  now: Date,
) {
  const by = { createdBy: adminId, updatedBy: adminId },
    eventId = demoId('event:asia-indoor-2026'),
    campaignId = demoId('vote:favorite-program');
  for (let i = 0; i < 3; i++) {
    const id = demoId('team:' + i);
    await db.team.upsert({
      where: { id },
      update: {},
      create: {
        id,
        slug: 'demo-team-' + (i + 1),
        name: ltext(
          ['晨光演示乐团', '海风演示乐团', '星河演示乐团'][i],
          ['Dawn Demo Band', 'Sea Breeze Demo Band', 'Galaxy Demo Band'][i],
        ),
        country: 'CN',
        city: ltext('上海', 'Shanghai'),
        type: 'COMMUNITY',
        intro: ltext(
          '<p>虚构演示乐团，仅用于开发联调。</p>',
          '<p>Fictional band for development and integration.</p>',
        ),
        socials: [],
        status: 'PUBLISHED',
        sort: i,
        ...by,
      },
    });
    await db.eventResult.upsert({
      where: { eventId_divisionCode_teamId: { eventId, divisionCode: '', teamId: id } },
      update: {},
      create: {
        id: demoId('result:' + i),
        eventId,
        divisionCode: '',
        teamId: id,
        place: i + 1,
        totalScore: 95 - i * 3,
        captions: [],
        published: true,
        sort: i,
      },
    });
  }
  await db.voteCampaign.upsert({
    where: { id: campaignId },
    update: {},
    create: {
      id: campaignId,
      title: ltext('最喜爱节目演示投票', 'Favorite Program Demo Vote'),
      description: ltext(
        '<p>开发演示投票，每日最多10票，同一作品1票。</p>',
        '<p>Demo voting: 10 votes per day, one per work.</p>',
      ),
      seasonId,
      coverFileId,
      startAt: new Date(+now - 86400000),
      endAt: new Date(+now + 30 * 86400000),
      rules: {
        votesPerUserPerDay: 10,
        maxVotesPerItemPerUserPerDay: 1,
        requirePhoneVerified: true,
        captchaAfterVotes: 5,
        resultVisibility: 'ALWAYS',
      },
      status: 'PUBLISHED',
      ...by,
    },
  });
  for (let i = 0; i < 4; i++) {
    const id = demoId('work:' + i);
    await db.work.upsert({
      where: { id },
      update: {},
      create: {
        id,
        title: ltext('行进节目演示 ' + (i + 1), 'Marching Program Demo ' + (i + 1)),
        description: ltext(
          '开发演示作品，播放4秒测试图与提示音。',
          'Development demo: a four-second test pattern and tone.',
        ),
        seasonId,
        eventId,
        teamId: demoId('team:' + (i % 3)),
        coverFileId,
        video: {
          provider: 'MOCK',
          videoId: demoId('video:' + i),
          status: 'READY',
          duration: 4,
          uploadStartedAt: now.toISOString(),
        },
        featured: true,
        status: 'PUBLISHED',
        publishedAt: now,
        sort: i,
        ...by,
      },
    });
    await db.voteItem.upsert({
      where: { campaignId_workId: { campaignId, workId: id } },
      update: {},
      create: { id: demoId('vote-item:' + i), campaignId, workId: id, sort: i },
    });
  }
}
