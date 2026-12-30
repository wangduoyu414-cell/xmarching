import { isDeepStrictEqual } from 'node:util';
import { scenarioId } from './scenario-records.mjs';
import { localOptions, scenarioInputs, scenarioRuntime } from './seed-scenarios.mjs';

const id = (part) => scenarioId('views:' + part);
const noticeKey = 'LEGAL_NOTICE';
const hour = 3600000;
const localized = (zh, en) => ({ 'zh-CN': zh, en });

class SampleError extends Error {}
function ensure(valid, message) {
  if (!valid) throw new SampleError(message);
}

export function viewSamples({ admin, course, now, event, images, gear }) {
  const day = Math.floor((+event.startAt + 8 * hour) / (24 * hour));
  const start = new Date((day * 24 + 1) * hour);
  if (start < event.startAt) start.setUTCDate(start.getUTCDate() + 1);
  const slots = [
    [
      '领队报到与分区核对',
      'Check-in',
      '领队到一号门领取入场顺序表，按队名核对候场区。',
      'Collect the running order at Gate 1 and confirm the staging area.',
      30,
    ],
    [
      '铜管分组走场',
      'Brass rehearsal',
      '由东侧入口进场，依次核对起点、转向和收步位置。',
      'Enter from the east and check the starting line, turns and finish.',
      45,
    ],
    [
      '全团合排与场地交接',
      'Full ensemble rehearsal',
      '全团从起点连排一遍，退场后由领队确认器材交接。',
      'Run the show from the top, then hand over the equipment.',
      60,
    ],
  ].map(([title, en, note, detail, minutes], sort) => ({
    id: id('slot:' + sort),
    eventId: event.id,
    title: localized(title, en),
    description: localized(note, detail),
    sort,
    startAt: new Date(+start + hour * sort),
    endAt: new Date(+start + hour * sort + minutes * 60000),
  }));
  ensure(slots.at(-1).endAt <= event.endAt, '本季赛事时间不足，保留现有日程。');
  const photos = [
    localized('分组排练场地', 'Section rehearsal hall'),
    localized('室外合排队形参考', 'Outdoor ensemble rehearsal formation'),
    localized('往届巡游队形参考', 'Parade formation from a previous season'),
  ].map((caption, sort) => ({
    id: id('photo:' + sort),
    eventId: event.id,
    type: 'PHOTO',
    fileId: images[sort],
    caption,
    sort,
  }));
  const userId = id('reviewer'),
    proof = id('proof'),
    author = id('author');
  const records = new Map([
    ['eventScheduleItem', slots],
    ['eventMedia', photos],
    [
      'user',
      [
        {
          id: userId,
          nickname: '冬训复核员（模拟）',
          status: 'ACTIVE',
          birthDate: new Date('1989-03-01T00:00:00Z'),
          isMinor: false,
          locale: 'zh-CN',
          registeredIp: '127.0.0.1',
          registerChannel: 'EMAIL',
          createdAt: new Date(+now - 96 * hour),
        },
      ],
    ],
    [
      'verification',
      [
        {
          id: proof,
          subjectType: 'USER',
          subjectId: userId,
          applicantId: userId,
          type: 'EXPERT',
          evidenceFileIds: [],
          status: 'APPROVED',
          reviewerId: admin,
          createdAt: new Date(+now - 95 * hour),
          reviewedAt: new Date(+now - 80 * hour),
          validTo: new Date(+now + 365 * 24 * hour),
        },
      ],
    ],
    [
      'userPersona',
      [
        {
          id: id('persona'),
          userId,
          persona: 'EXPERT',
          primary: true,
          status: 'VERIFIED',
          verificationId: proof,
          createdAt: new Date(+now - 80 * hour),
        },
      ],
    ],
    [
      'person',
      [
        {
          id: author,
          slug: 'indoor-brass-instructor',
          displayName: '林教练（模拟）',
          names: { en: 'Coach Lin (sample)' },
          bio: localized(
            '负责冬季铜管分排和队列训练。',
            'Leads the winter brass section and drill practice.',
          ),
          isMinor: false,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
        },
      ],
    ],
    [
      'knowledgeCard',
      [
        {
          id: id('card'),
          slug: 'brass-eight-count-spacing',
          title: '铜管排练时，怎样用八拍检查横排间距？',
          summary: '先在地面标出起点与终点。四人一排，分别从正面和侧面观察同一段八拍练习。',
          keyPoints: [
            '第一拍同步迈步，视线看向前方固定参照物。',
            '第四拍检查横排和相邻队员的间距。',
            '第八拍一起收步，再核对脚尖与终点线。',
          ],
          mistakes: [
            '转头找旁边的队员，导致上身跟着偏转。',
            '最后两拍突然加大步幅，掩盖前半段的偏差。',
          ],
          demoAnchors: [],
          sourcePostIds: [],
          authorPersonIds: [author],
          skillTags: ['铜管', '队列', '八拍练习'],
          gearIds: [gear],
          courseIds: [course],
          status: 'PUBLISHED',
          createdBy: admin,
          reviewerUserId: userId,
          expertCheckedBy: userId,
          createdAt: new Date(+now - 60 * hour),
          lastCheckedAt: new Date(+now - 24 * hour),
          nextReviewAt: new Date(+now + 90 * 24 * hour),
        },
      ],
    ],
  ]);
  const notice = {
    id: id('notice'),
    pageKey: noticeKey,
    versionNo: 1,
    requireReconsent: false,
    publishedAt: now,
    publishedBy: admin,
    title: localized('本机演练说明', 'Local rehearsal notes'),
    content: localized(
      '<h2>演练范围</h2><p>本机使用虚构队员、排练记录和订单检查页面布局。参与演练时请使用指定的测试文件。</p><h2>检查顺序</h2><ol><li>切换语言，核对标题和版本日期。</li><li>在横屏和竖屏下检查正文与列表。</li></ol>',
      '<h2>Scope</h2><p>The local site uses fictional participants, rehearsals and orders. Use only the supplied sample files.</p><h2>Review</h2><ol><li>Switch languages and check the title and version date.</li><li>Check paragraphs and lists in portrait and landscape.</li></ol>',
    ),
  };
  return { records, notice };
}

export function emptyNotice(page) {
  return (
    page?.key === noticeKey &&
    !page.requiresConsent &&
    page.currentVersion === 0 &&
    page.version === 0 &&
    page.publishedAt === null &&
    isDeepStrictEqual(page.content, {})
  );
}

async function run(tx, runtime, mode) {
  const inputs = await scenarioInputs(tx, runtime);
  ensure(inputs.prior, '请先导入冬训业务样本。');
  const event = await tx.event.findUniqueOrThrow({
    where: { id: inputs.event.id },
    select: { id: true, startAt: true, endAt: true, timezone: true },
  });
  ensure(event.timezone === 'Asia/Shanghai' && event.endAt, '需要完整的本季赛程。');
  const gear = await tx.gearModel.findFirstOrThrow({
    where: { slug: 'silver-bb-marching-trumpet', status: 'PUBLISHED', deletedAt: null },
    select: { id: true },
  });
  const { records, notice } = viewSamples({ ...inputs, event, gear: gear.id });
  const missing = [];
  for (const [model, rows] of records) {
    const found = await tx[model].findMany({ where: { id: { in: rows.map((r) => r.id) } } });
    for (const sample of rows) {
      const row = found.find((r) => r.id === sample.id);
      if (!row) {
        missing.push([model, sample]);
        continue;
      }
      ensure(
        Object.entries(sample).every(([key, value]) => isDeepStrictEqual(row[key], value)),
        model + ' 样本已有变动，保留人工修改。',
      );
      if (model === 'user')
        ensure(
          !row.username && !row.email && !row.phone && !row.passwordHash,
          '复核样本已绑定登录方式。',
        );
    }
  }
  const total = Array.from(records.values()).flat().length;
  ensure(!missing.length || missing.length === total, '样本缺损，停止写入，保留当前数据。');
  const page = await tx.page.findUniqueOrThrow({ where: { key: noticeKey } });
  const versions = await tx.pageVersion.findMany({ where: { pageKey: noticeKey }, take: 2 });
  const initialize = emptyNotice(page) && !versions.length;
  const ours = versions.length === 1 && versions[0].id === notice.id;
  if (ours)
    ensure(
      !page.requiresConsent &&
        page.currentVersion === 1 &&
        page.version === 1 &&
        isDeepStrictEqual(page.content, notice.content) &&
        isDeepStrictEqual(page.title, notice.title) &&
        Object.entries(notice).every(([k, v]) => isDeepStrictEqual(versions[0][k], v)),
      '说明页已有变动，保留现有版本。',
    );
  if (missing.length) {
    for (const model of ['eventScheduleItem', 'eventMedia'])
      ensure(
        !(await tx[model].count({ where: { eventId: event.id } })),
        '本季赛事已有场次或资料，保留原记录。',
      );
  }
  const apply = mode === 'apply';
  if (apply) {
    for (const [model, data] of missing) await tx[model].create({ data });
    if (initialize) {
      const updated = await tx.page.updateMany({
        where: {
          key: noticeKey,
          currentVersion: 0,
          version: 0,
          publishedAt: null,
          requiresConsent: false,
          updatedAt: page.updatedAt,
        },
        data: {
          title: notice.title,
          content: notice.content,
          version: 1,
          currentVersion: 1,
          publishedAt: notice.publishedAt,
          updatedBy: inputs.admin,
        },
      });
      ensure(updated.count === 1, '说明页发生并发修改。');
      await tx.pageVersion.create({ data: notice });
    }
  }
  const pending = missing.length + Number(initialize);
  return {
    mode,
    expected: total + Number(initialize || ours),
    inserted: apply ? pending : 0,
    missing: apply ? 0 : pending,
    notice: ours || initialize ? '本机演练说明' : '保留现有说明页',
  };
}

async function main() {
  const { url, mode } = localOptions(process.env, process.argv.slice(2));
  const runtime = scenarioRuntime();
  const db = runtime.createPrisma(url);
  try {
    const report = await db.$transaction((tx) => run(tx, runtime, mode), {
      timeout: 90000,
      maxWait: 15000,
    });
    console.log(JSON.stringify(report));
    if (mode === 'verify' && report.missing) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
if (import.meta.main)
  main().catch((error) => {
    console.error(
      error instanceof SampleError
        ? error.message
        : '本机页面样本未完成，请核对专用数据库和基础样本。',
      /^P[0-9]{4}$/.test(error.code) ? error.code : '',
    );
    process.exitCode = 1;
  });
