import { createRequire } from 'node:module';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  rehearsalCategory,
  rehearsalTemplate,
  registrationTerms,
  scenarioId,
  scenarioRecords,
} from './scenario-records.mjs';
const req = createRequire(new URL('../../server/package.json', import.meta.url));

class ScenarioError extends Error {}
function check(ok, message) {
  if (!ok) throw new ScenarioError(message);
}

export function localOptions(env, args) {
  check(
    args.length === 0 || (args.length === 1 && ['--apply', '--verify'].includes(args[0])),
    '仅支持无参数预览、--apply 导入或 --verify 只读核验。',
  );
  const url = URL.parse(env.DATABASE_URL);
  check(
    env.NODE_ENV === 'development' &&
      url?.protocol === 'mysql:' &&
      ['127.0.0.1:43307', '127.0.0.1:53307'].includes(url.host) &&
      url.pathname === '/xmarching_showcase' &&
      !url.search &&
      !url.hash,
    '仅允许开发环境中的本机独立展示库。请检查 NODE_ENV 和 DATABASE_URL。',
  );
  return { url: url.href, mode: args[0]?.slice(2) ?? 'preview' };
}

async function required(tx, model, where, select = { id: true }) {
  const row = await tx[model].findFirst({ where, select });
  check(row, '展示库缺少必要的 ' + model + ' 样本，请核对原有展示数据。');
  return row;
}

async function archiveSource(tx, now) {
  const archive = await tx.event.findFirst({
    where: {
      slug: 'jinbao-2026',
      deletedAt: null,
      status: { in: ['PUBLISHED', 'ARCHIVED'] },
      publishedAt: { lte: now },
      endAt: { lte: now },
    },
    select: { id: true, name: true, endAt: true },
  });
  if (!archive) return null;
  const pack = await tx.contentPack.findUnique({
    where: { eventId: archive.id },
    select: { eventId: true },
  });
  if (
    pack &&
    !(await tx.opsTask.count({ where: { id: scenarioId('ops:pack'), refId: archive.id } }))
  )
    return null;
  const photos = await tx.eventMedia.findMany({
    where: { eventId: archive.id, type: 'PHOTO' },
    select: { id: true, fileId: true, caption: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    take: 6,
  });
  if (!photos.length) return null;
  const ready = await tx.file.count({
    where: {
      id: { in: photos.map((p) => p.fileId) },
      status: 'READY',
      bucket: 'PUBLIC',
      mime: { startsWith: 'image/' },
    },
  });
  check(ready === new Set(photos.map((p) => p.fileId)).size, '赛后图集含未就绪素材。');
  return { ...archive, photos };
}

export function scenarioRuntime() {
  process.env.TSX_TSCONFIG_PATH = req.resolve('./tsconfig.json');
  req('reflect-metadata');
  req('tsx/cjs');
  const { EcosystemPolicies, policyMinor } = req('./src/domain/ecosystem/policies.ts');
  const { GraphAccess } = req('./src/domain/ecosystem/graph-access.ts');
  const { MatchingAccess } = req('./src/domain/ecosystem/matching-access.ts');
  const { effectiveOrgSubscription } = req('./src/domain/ecosystem/org-billing.ts');
  const policies = new EcosystemPolicies();
  const access = new MatchingAccess(new GraphAccess(), undefined, policies);
  const { createPrisma } = req('./src/infra/prisma.ts');
  return { access, policies, policyMinor, effectiveOrgSubscription, createPrisma };
}

async function matchingInputs(tx, teamId, teacherId, studentId, now, runtime) {
  const { access, policies, policyMinor, effectiveOrgSubscription } = runtime;
  const buyer = { typ: 'user', id: teacherId };
  const seller = { typ: 'user', id: studentId };
  const orgId = scenarioId('org');
  const categoryCode = rehearsalCategory;
  if (
    !(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled ||
    !(await tx.region.count({ where: { code: 'CN-TJ', enabled: true } }))
  )
    return null;
  try {
    await access.buyer(tx, buyer, 'TEAM', teamId, true);
  } catch (error) {
    if (['FORBIDDEN', 'POLICY_DENIED', 'NOT_FOUND'].includes(error.code)) return null;
    throw error;
  }
  const category = await tx.orgCategory.findUnique({ where: { code: categoryCode } });
  const template = await tx.rfqTemplate.findUnique({ where: { categoryCode } });
  if (
    (category && category.id !== scenarioId('category')) ||
    (template &&
      (template.id !== scenarioId('rfq:hall') ||
        !template.enabled ||
        template.version !== 1 ||
        !isDeepStrictEqual(template.fields, rehearsalTemplate.fields) ||
        !isDeepStrictEqual(template.requiredAttachments, rehearsalTemplate.requiredAttachments)))
  )
    return null;
  const scope = category
    ? { scopeType: 'CATEGORY', scopeId: categoryCode }
    : { scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
  const ttlDays = (await policies.forScope(tx, 'matching.requestTtlDays', scope)).value.number;
  const pending = { ttlDays, providerUser: null };
  const org = await tx.organization.findUnique({ where: { id: orgId }, select: { slug: true } });
  if (
    org?.slug !== 'local-ensemble-studio' ||
    !(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled ||
    !(await access.owns(tx, seller, 'ORG', orgId)) ||
    (await access.owns(tx, seller, 'TEAM', teamId)) ||
    (await access.owns(tx, buyer, 'ORG', orgId)) ||
    policyMinor(
      await tx.user.findUnique({
        where: { id: studentId },
        select: { birthDate: true, isMinor: true },
      }),
      now,
    ) ||
    !(await access.orgMatches(
      tx,
      { buyerType: 'TEAM', buyerId: teamId, categoryCode, audience: 'ALL' },
      orgId,
    ))
  )
    return pending;
  const quotedAt = new Date(+now - 3 * 3600000);
  const subscription = await effectiveOrgSubscription(tx, orgId, quotedAt);
  const limit = subscription?.snapshot?.benefits?.monthlyQuotes;
  if (!Number.isInteger(limit) || limit < 1) return pending;
  const month = new Date(+quotedAt + 8 * 3600000);
  const start = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1) - 8 * 3600000);
  const used = await tx.matchingQuote.count({
    where: {
      providerType: 'ORG',
      providerId: orgId,
      createdAt: { gte: start },
      id: { not: scenarioId('quote:hall') },
    },
  });
  return used < limit ? { ttlDays, providerUser: studentId } : pending;
}

export async function scenarioInputs(tx, runtime) {
  const [connection] = await tx.$queryRaw`SELECT DATABASE() AS dbName`;
  check(connection.dbName === 'xmarching_showcase', '当前连接与指定展示库不一致。');
  const prior = await tx.article.findUnique({
    where: { id: scenarioId('training') },
    select: { publishedAt: true },
  });
  const now = prior?.publishedAt ? new Date(+prior.publishedAt + 48 * 3600000) : new Date();
  const course = await required(
    tx,
    'course',
    {
      id: '01Z3Q6QM71G3X7MN1WFTYDMJX8',
      slug: 'glide-step-and-brass-foundation',
      publishedAt: { lte: new Date() },
      status: 'PUBLISHED',
      deletedAt: null,
    },
    { id: true, createdBy: true },
  );
  check(course.createdBy, '展示课程缺少创建人。');
  const admin = await required(tx, 'admin', {
    id: course.createdBy,
    status: 'ACTIVE',
    deletedAt: null,
  });
  const team = await required(tx, 'team', {
    id: '01MM6RXCADN34PY298RZV25VYV',
    slug: 'baodi-youth-marching-corps',
    mergedIntoId: null,
    status: 'PUBLISHED',
    deletedAt: null,
  });
  const teacher = await required(tx, 'user', {
    verifiedEmailKey: 'admin@xmarching.local',
    status: 'ACTIVE',
    isMinor: false,
  });
  const student = await required(
    tx,
    'user',
    { verifiedEmailKey: 'brass@xmarching.local', status: 'ACTIVE', isMinor: false },
    { id: true, nickname: true },
  );
  await required(tx, 'teamMember', {
    userId: teacher.id,
    teamId: team.id,
    role: 'DIRECTOR',
    status: 'CONFIRMED',
  });
  const member = await required(tx, 'teamMember', {
    userId: student.id,
    teamId: team.id,
    sectionCode: 'BRASS',
    status: 'CONFIRMED',
  });
  await required(tx, 'assessmentConsent', { userId: teacher.id, kind: 'AUDIO', accepted: true });
  const lesson = await tx.lesson.findFirst({
    where: { courseId: course.id, kind: 'VIDEO', deletedAt: null },
    select: { id: true },
    orderBy: [{ sort: 'desc' }, { id: 'asc' }],
  });
  check(lesson, '请先导入铜管课时。');
  const event = await required(
    tx,
    'event',
    {
      slug: 'jinbao-winter-indoor-championship-2026',
      status: 'PUBLISHED',
      deletedAt: null,
    },
    { id: true, startAt: true, seasonId: true },
  );
  const work = await tx.work.findFirst({
    where: {
      eventId: event.id,
      teamId: team.id,
      status: 'PUBLISHED',
      deletedAt: null,
      publishedAt: { lte: new Date() },
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  check(work, '缺少可收藏的展示作品。');
  const space = await required(tx, 'space', { code: 'brass', status: 'ACTIVE' });
  const card = await required(tx, 'knowledgeCard', {
    slug: 'eight-to-five-glide-step-checklist',
  });
  const winter = !(await tx.camp.findFirst({
    where: {
      id: { not: scenarioId('camp') },
      title: '冬训营 · 铜管与行进步法',
      headTeacherId: teacher.id,
    },
    select: { id: true },
  }));
  const drafts = !(await tx.article.count({
    where: { slug: 'winter-draft-0', id: { not: scenarioId('draft:0') } },
  }));
  const year = Number(new Date(+now + 8 * 3600000).toISOString().slice(0, 4));
  const annualYear =
    new Date(+now + 8 * 3600000).getUTCMonth() === 11 &&
    !(await tx.annualReview.count({
      where: {
        year,
        OR: [
          { subjectType: 'TEAM', subjectId: team.id },
          { subjectType: 'USER', subjectId: student.id },
        ],
        id: { notIn: [scenarioId('annual:TEAM'), scenarioId('annual:USER')] },
      },
    }))
      ? year
      : null;
  const images = [];
  for (const name of ['practice-hall.webp', 'banner-championship.webp', 'parade.webp']) {
    const image = await required(tx, 'file', {
      objectKey: 'content_image/showcase/v2/' + name,
      purpose: 'CONTENT_IMAGE',
      bucket: 'PUBLIC',
      status: 'READY',
      mime: 'image/webp',
    });
    images.push(image.id);
  }
  check(
    (await tx.articleCategory.count({
      where: { code: { in: ['TRAINING', 'STUDY_TOUR'] }, enabled: true },
    })) === 2,
    '缺少培训和研学栏目。',
  );
  check(
    (await tx.currency.count({ where: { code: 'CNY', enabled: true } })) === 1,
    '缺少启用中的人民币。',
  );
  const product = await required(
    tx,
    'product',
    { slug: 'marching-rehearsal-kit', deletedAt: null },
    { id: true, name: true },
  );
  const sku = await required(
    tx,
    'productSku',
    { productId: product.id, enabled: true },
    { id: true, priceBase: true },
  );
  const rate = await tx.exchangeRateSnapshot.findFirst({
    where: { base: 'CNY' },
    select: { id: true, asOf: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  check(rate, '展示库缺少人民币汇率快照。');
  const [userA, userB] = [student.id, teacher.id].sort();
  const own = (row, key) => !row || row.id === scenarioId(key);
  const rehearsals = !(await tx.teamRehearsal.count({
    where: {
      teamId: team.id,
      createdBy: teacher.id,
      edition: { in: ['冬训 01', '冬训 02'] },
      id: { notIn: [scenarioId('plan:today'), scenarioId('plan:next')] },
    },
  }));
  const topic = own(
    await tx.knowledgeTopic.findUnique({
      where: { slug: 'winter-practice' },
      select: { id: true },
    }),
    'topic',
  );
  const recruit = !(await tx.opportunity.count({
    where: {
      posterType: 'TEAM',
      posterId: team.id,
      type: 'BAND_RECRUIT',
      title: { startsWith: '冬季联合排练招募铜管与打击乐队员' },
      id: { not: scenarioId('opportunity') },
    },
  }));
  const memberData = {
    product,
    sku,
    rate,
    matching: await matchingInputs(tx, team.id, teacher.id, student.id, now, runtime),
    channel: own(
      await tx.imChannel.findUnique({ where: { spaceId: space.id }, select: { id: true } }),
      'brass-channel',
    ),
    conversation: own(
      await tx.imConversation.findFirst({ where: { userA, userB }, select: { id: true } }),
      'sample-conversation',
    ),
    registration: own(
      await tx.event.findUnique({ where: { slug: 'rehearsal-open-day' }, select: { id: true } }),
      'open-day',
    ),
  };
  return {
    memberData,
    now,
    admin: admin.id,
    teacher: teacher.id,
    student: student.id,
    team: team.id,
    displayName: student.nickname,
    member: member.id,
    winter,
    rehearsals,
    topic,
    recruit,
    drafts,
    annualYear,
    section: 'BRASS',
    lesson: lesson.id,
    course: course.id,
    work: work.id,
    event,
    images,
    space: space.id,
    card: card.id,
    archive: await archiveSource(tx, now),
    prior: Boolean(prior),
  };
}

const identities = {
  order: ['orderNo', 'userId'],
  orderItem: ['orderId', 'productId', 'skuId'],
  message: ['userId'],
  event: ['slug', 'seasonId'],
  registration: ['targetId', 'userId', 'no'],
  imChannel: ['spaceId'],
  imConversation: ['userA', 'userB'],
  imMessage: ['senderId'],
  orgCategory: ['code'],
  rfqTemplate: ['categoryCode'],
  matchingRequest: ['buyerType', 'buyerId', 'createdBy', 'categoryCode'],
  matchingQuote: ['providerType', 'providerId', 'createdBy', 'requestId'],
  matchingDeal: ['requestId', 'quoteId', 'providerType', 'providerId', 'buyerType', 'buyerId'],
  camp: ['headTeacherId'],
  campEnrollment: ['campId', 'userId'],
  teamRehearsal: ['teamId'],
  teamMember: ['teamId', 'userId'],
  rehearsalSeat: ['userId'],
  knowledgeTopic: ['slug'],
  annualReview: ['year', 'subjectType', 'subjectId'],
  article: ['slug'],
  enrollment: ['articleId', 'userId'],
  statusLog: ['entityType', 'entityId'],
  opsTask: ['source', 'refType', 'refId'],
  leaveRequest: ['teamId', 'userId'],
  homework: ['scopeType', 'scopeId', 'createdBy'],
  checkIn: ['userId', 'scopeKey'],
  homeworkSubmission: ['homeworkId', 'userId', 'checkInId', 'attempt'],
  assessment: ['userId', 'lessonId'],
  seasonChecklist: ['teamId', 'eventId'],
  seasonChecklistItem: ['checklistId', 'itemKey'],
  checklistTemplate: ['itemKey'],
  organization: ['slug'],
  orgProduct: ['orgId'],
  claim: ['subjectId', 'claimantId'],
  communityPost: ['spaceId', 'authorUserId'],
  moderationCase: ['targetId'],
};

export function rowKey(model, row) {
  if (model === 'yearbook') return { year: row.year };
  if (model === 'rehearsalSeat') return { rehearsalId: row.rehearsalId, memberId: row.memberId };
  if (model === 'contentPack') return { eventId: row.eventId };
  if (model === 'favorite' || model === 'follow') {
    return { userId: row.userId, targetType: row.targetType, targetId: row.targetId };
  }
  return { id: row.id };
}

const stateColumns = {
  order: 'status',
  message: 'status',
  event: 'status',
  registration: 'status',
  imMessage: 'status',
  matchingRequest: 'status',
  matchingQuote: 'status',
  article: 'status',
  opsTask: 'status',
  homework: 'status',
  homeworkSubmission: 'status',
  teamRehearsal: 'cancelled',
  rehearsalSeat: 'attendance',
  leaveRequest: 'status',
  seasonChecklistItem: 'status',
  assessment: 'kind',
  moderationCase: 'status',
  claim: 'status',
  enrollment: 'status',
  orgProduct: 'enabled',
  contentPack: 'status',
};

async function inspect(tx, records) {
  const pending = new Map();
  const counts = {};
  for (const [model, rows] of records) {
    const keys = rows.map((row) => rowKey(model, row));
    const columns = [...Object.keys(keys[0]), ...(identities[model] ?? [])];
    const state = stateColumns[model];
    const existing = await tx[model].findMany({
      where: { OR: keys },
      select: Object.fromEntries([...columns, ...(state ? [state] : [])].map((k) => [k, true])),
    });
    const missing = rows.filter((row, index) => {
      const found = existing.find((r) => Object.keys(keys[index]).every((k) => r[k] === row[k]));
      if (!found) return true;
      check(
        columns.every((k) => found[k] === row[k]),
        model + ' 的样本标识或关系与原记录冲突，已停止。',
      );
      return false;
    });
    if (missing.length) pending.set(model, missing);
    counts[model] = { expected: rows.length, missing: missing.length };
    if (state) {
      const observed = Object.create(null);
      for (const value of existing) {
        const label = value[state] ?? 'UNMARKED';
        observed[label] = (observed[label] ?? 0) + 1;
      }
      counts[model].observed = observed;
    }
  }
  return { pending, counts };
}

async function scenarioWarnings(tx, records) {
  const warnings = [];
  if (records.has('registration')) {
    const row = await tx.registration.findUnique({
      where: { id: scenarioId('sample-entry') },
      select: {
        status: true,
        targetId: true,
        userId: true,
        teamName: true,
        teamNameKey: true,
        activeKey: true,
        teamActiveKey: true,
        publication: true,
        quote: true,
      },
    });
    if (row && ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'].includes(row.status)) {
      const rateId = row.quote?.rateSnapshotId;
      const rate =
        typeof rateId === 'string' &&
        (await tx.exchangeRateSnapshot.findUnique({
          where: { id: rateId },
          select: { id: true, asOf: true },
        }));
      const expected = registrationTerms(
        row.targetId,
        row.userId,
        row.teamName,
        rate || { id: null, asOf: new Date(0) },
      );
      if (
        row.teamNameKey !== expected.teamNameKey ||
        row.activeKey !== expected.activeKey ||
        row.teamActiveKey !== expected.teamActiveKey
      )
        warnings.push('开放日报名缺少正确的防重复键，请核对历史样本。');
      const validRate =
        rateId === '0'.repeat(26)
          ? Number.isFinite(Date.parse(row.quote.rateUpdatedAt))
          : rate && row.quote.rateUpdatedAt === expected.quote.rateUpdatedAt;
      if (
        !row.publication?.mode ||
        !validRate ||
        !('discountRate' in row.quote) ||
        row.quote.display?.rateSnapshotId
      )
        warnings.push('开放日报名的授权或报价结构与现行业务不一致。');
    }
  }
  if (records.has('knowledgeTopic')) {
    const topic = await tx.knowledgeTopic.findUnique({
      where: { id: scenarioId('topic') },
      select: { items: true },
    });
    if (
      topic &&
      !['COURSE', 'WORK'].every((type) => topic.items?.some?.((item) => item.targetType === type))
    )
      warnings.push('旧专题尚未关联公开课程及作品。');
  }
  if (
    await tx.matchingDeal.count({
      where: {
        id: scenarioId('sample-deal'),
        quoteId: scenarioId('sample-quote'),
        requestId: scenarioId('request'),
      },
    })
  )
    warnings.push('保留旧版合作单，旧报价方资格未核实，不计入新版成交演练。');
  return warnings;
}

async function execute(tx, mode, runtime) {
  const inputs = await scenarioInputs(tx, runtime);
  const records = scenarioRecords(inputs);
  if (records.has('yearbook')) {
    const book = await tx.yearbook.findUnique({
      where: { year: inputs.annualYear },
      select: { entries: true },
    });
    if (book && !book.entries?.some?.((entry) => entry.id === scenarioId('annual:TEAM')))
      records.delete('yearbook');
  }
  const { pending, counts } = await inspect(tx, records);
  const missing = [...pending.values()].reduce((sum, rows) => sum + rows.length, 0);
  const expected = [...records.values()].reduce((sum, rows) => sum + rows.length, 0);
  const report = {
    mode,
    target: 'xmarching_showcase',
    expected,
    missing,
    inserted: 0,
    winter: inputs.winter ? '冬训营和入营学员' : '保留既有冬训营',
    rehearsals: inputs.rehearsals ? '两次合排和 13 人座次' : '保留既有合排',
    topic: inputs.topic ? '冬季合排准备' : '保留既有专题',
    recruit: inputs.recruit ? '冬季联合排练招募' : '保留既有招募',
    matching: !inputs.memberData.matching
      ? '未满足买方、区域、模板或功能条件，保留原记录'
      : inputs.memberData.matching.providerUser
        ? '合资格机构和买方的线下合作'
        : '买方待报价，未创建机构资格、报价或成交',
    archive: inputs.archive ? '本地往届图集草稿' : '保留既有内容包或无往届图集',
    counts,
    warnings: await scenarioWarnings(tx, records),
  };
  if (mode === 'apply' && missing) {
    check(
      !inputs.prior,
      '样本曾导入，部分记录已变化。为保留人工操作，本次停止补写。请用 --verify 核对明细。',
    );
    for (const key of ['user', 'teamMember']) {
      check(
        !counts[key] || counts[key].expected === counts[key].missing,
        '合成队员标识已被占用，停止导入。',
      );
    }
    for (const [model, rows] of pending) {
      if (model === 'annualReview') {
        const { annualSources, annualData } = req('./src/domain/ecosystem/annual-data.ts');
        const sources = await annualSources(tx, inputs.annualYear);
        for (const row of rows)
          row.data = await annualData(tx, row.subjectType, row.subjectId, row.year, sources);
      }
      const { count } = await tx[model].createMany({ data: rows });
      check(count === rows.length, model + ' 写入数量异常。');
      report.inserted += count;
    }
    const verified = await inspect(tx, records);
    check(verified.pending.size === 0, '导入后复查仍有记录缺失。');
    report.counts = verified.counts;
    report.warnings = await scenarioWarnings(tx, records);
    report.missing = 0;
  }
  return report;
}

async function main() {
  const { url, mode } = localOptions(process.env, process.argv.slice(2));
  const runtime = scenarioRuntime();
  const db = runtime.createPrisma(url);
  try {
    const report = await db.$transaction((tx) => execute(tx, mode, runtime), {
      timeout: 90000,
      maxWait: 15000,
    });
    console.log(JSON.stringify(report, null, 2));
    if (mode === 'verify' && report.missing) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    const code = /^[A-Z_]+[0-9]*$/.test(error.code) ? ' ' + error.code : '';
    console.error(
      error instanceof ScenarioError
        ? error.message
        : '展示库操作失败，未完成的事务已回滚。' + code,
    );
    process.exitCode = 1;
  });
}
