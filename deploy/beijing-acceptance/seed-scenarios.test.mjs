import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readContent, target } from './append-content.mjs';
import { emptyNotice, viewSamples } from './supplement-local-views.mjs';
import { localOptions, rowKey } from './seed-scenarios.mjs';
import { registrationTerms, scenarioId as id, scenarioRecords } from './scenario-records.mjs';

const schema = readFileSync(new URL('../../server/prisma/schema.prisma', import.meta.url), 'utf8');
const environment = {
  NODE_ENV: 'development',
  DATABASE_URL: 'mysql://127.0.0.1:53307/xmarching_showcase',
};

test('增量内容只用于本机展示库和已关闭交易的受控验收站及副本', () => {
  const acceptance = {
    ACCEPTANCE_SITE: 'true',
    USER_WRITE_MODE: 'READ_ONLY',
    COMMUNITY_READ_ONLY: 'true',
    STORAGE_PROVIDER: 'MOCK',
    VOD_PROVIDER: 'MOCK',
    PAYMENT_MODE: 'OFF',
    DATABASE_URL: 'mysql://mysql:3306/xmarching',
  };
  assert.equal(target({ ...environment, PAYMENT_MODE: 'OFF' }), 'showcase');
  assert.equal(target(acceptance), 'acceptance');
  assert.equal(
    target({ ...acceptance, DATABASE_URL: 'mysql://127.0.0.1:3306/xmarching_trial' }),
    'trial',
  );
  for (const key of Object.keys(acceptance)) {
    assert.throws(() => target({ ...acceptance, [key]: undefined }));
  }
  assert.throws(() => target({ ...environment, PAYMENT_MODE: 'ON' }));
  assert.throws(() => target({ ...acceptance, DATABASE_URL: 'mysql://mysql:3306/xmarching_test' }));
});

test('演示排练和阅读材料包含双语正文、图片与按顺序排列的场次', () => {
  const { event, articles } = readContent();
  assert.equal(event.slots.length, 3);
  assert.equal(event.photos.length, 3);
  assert.equal(articles.length, 2);
  const { campExample } = readContent();
  assert.equal(campExample.categoryCode, 'NEWS');
  assert.equal(campExample.activity, undefined);
  assert.deepEqual(campExample.tags, ['学习营示例']);
  for (const locale of ['zh-CN', 'en'])
    assert.ok(
      campExample.title[locale] && campExample.summary[locale] && campExample.content[locale],
    );
  assert.match(campExample.content['zh-CN'], /不开放报名/);
  for (const row of [event, ...articles]) assert.ok(row.cover.endsWith('.webp'));
  for (const locale of ['zh-CN', 'en']) {
    assert.ok(event.name[locale]);
    for (const slot of event.slots) assert.ok(slot.title[locale] && slot.description[locale]);
    for (const photo of event.photos) assert.ok(photo.caption[locale]);
    for (const article of articles) assert.ok(article.title[locale] && article.summary[locale]);
  }
});
const context = {
  now: new Date('2026-12-29T12:00:00Z'),
  admin: id('admin'),
  student: id('student'),
  teacher: id('teacher'),
  team: id('team'),
  member: id('member'),
  course: id('course'),
  lesson: id('lesson'),
  work: id('work'),
  displayName: '铜管队员',
  section: 'BRASS',
  space: id('space'),
  card: id('card'),
  images: ['hall', 'field', 'parade'].map(id),
  winter: true,
  rehearsals: true,
  topic: true,
  recruit: true,
  drafts: true,
  memberData: {
    matching: { ttlDays: 14, providerUser: null },
    rate: { id: id('rate'), asOf: new Date('2026-12-27T00:00:00Z') },
    sku: { id: id('sku'), priceBase: 19800 },
    product: { id: id('kit'), name: { 'zh-CN': '训练装备包' } },
    channel: true,
    conversation: true,
    registration: true,
  },
  event: {
    id: id('event'),
    seasonId: id('annual-season'),
    startAt: new Date('2027-01-03T06:00:00Z'),
  },
  archive: {
    id: id('archive'),
    name: { 'zh-CN': '往届排练' },
    endAt: new Date('2026-10-10T03:00:00Z'),
    photos: [
      { id: id('photo1'), caption: { 'zh-CN': '方阵' } },
      { id: id('photo2'), caption: null },
    ],
  },
};

test('只允许两处本机独立库，默认预览，任何额外参数均中止', () => {
  assert.equal(localOptions(environment, []).mode, 'preview');
  assert.equal(localOptions(environment, ['--verify']).mode, 'verify');
  for (const port of [43307, 53307]) {
    const DATABASE_URL = 'mysql://127.0.0.1:' + port + '/xmarching_showcase';
    assert.equal(localOptions({ ...environment, DATABASE_URL }, ['--apply']).mode, 'apply');
  }
  for (const args of [['--apply', '--apply'], ['--apply', '--verify'], ['--force'], ['apply']]) {
    assert.throws(() => localOptions(environment, args));
  }
  for (const DATABASE_URL of [
    undefined,
    '',
    'mysql://localhost:53307/xmarching_showcase',
    'mysql://127.0.0.1:3306/xmarching_showcase',
    'mysql://127.0.0.1:53307/xmarching_test',
    'mysql://127.0.0.1:53307/xmarching_dev',
    'mysql://127.0.0.1:53307@external.invalid/xmarching_showcase',
    'postgres://127.0.0.1:53307/xmarching_showcase',
    'mysql://127.0.0.1:53307/xmarching_showcase?host=external.invalid',
    'mysql://127.0.0.1:53307/xmarching_showcase#db',
  ]) {
    assert.throws(() => localOptions({ ...environment, DATABASE_URL }, ['--apply']));
  }
  for (const NODE_ENV of [undefined, 'production', 'test']) {
    assert.throws(() => localOptions({ ...environment, NODE_ENV }, ['--apply']));
  }
});

test('全量样本和原展示库增量样本遵守真实 Prisma 字段、非空项、枚举、长度及唯一关系', () => {
  const models = new Map(
    [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, source]) => [
      name[0].toLowerCase() + name.slice(1),
      source,
    ]),
  );
  const enums = new Map(
    [...schema.matchAll(/^enum (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, values]) => [
      name,
      values.trim().split(/\s+/),
    ]),
  );
  for (const options of [
    context,
    { ...context, winter: false, archive: null },
    {
      ...context,
      memberData: {
        ...context.memberData,
        matching: { ttlDays: 14, providerUser: context.student },
      },
    },
  ]) {
    const plan = scenarioRecords(options);
    assert.deepEqual(scenarioRecords(options), plan);
    for (const [model, rows] of plan) {
      const source = models.get(model);
      assert.ok(source, model);
      const fields = new Map(
        [...source.matchAll(/^  (\w+)\s+(\S+)(.*)$/gm)].map(([, field, type, attrs]) => [
          field,
          { type, attrs },
        ]),
      );
      const unique = [...source.matchAll(/@@(?:id|unique)\(\[([^\]]+)\]/g)].map(([, names]) =>
        names.split(',').map((name) => name.trim()),
      );
      for (const [field, { attrs }] of fields) {
        if (/@(?:unique|id)\b/.test(attrs)) unique.push([field]);
      }
      unique.push(Object.keys(rowKey(model, rows[0])));
      for (const columns of unique) {
        const keys = rows
          .map((row) => columns.map((name) => row[name]))
          .filter((values) => values.every((v) => v != null));
        assert.equal(
          keys.length,
          new Set(keys.map((v) => JSON.stringify(v))).size,
          model + '.' + columns.join('.'),
        );
      }
      for (const row of rows) {
        for (const name of Object.keys(row)) assert.ok(fields.has(name), model + '.' + name);
        for (const [name, { type, attrs }] of fields) {
          const key = model + '.' + name;
          const value = row[name];
          if (value == null) {
            assert.ok(
              type.endsWith('?') ||
                type.endsWith('[]') ||
                /@(default|updatedAt|relation)\b/.test(attrs),
              key,
            );
            continue;
          }
          const base = type.replace('?', '');
          if (base === 'DateTime') assert.ok(value instanceof Date && Number.isFinite(+value), key);
          if (base === 'Json') assert.deepEqual(JSON.parse(JSON.stringify(value)), value, key);
          if (base === 'Int') assert.ok(Number.isInteger(value), key);
          if (base === 'Boolean') assert.equal(typeof value, 'boolean', key);
          if (base === 'String') assert.equal(typeof value, 'string', key);
          if (enums.has(base)) assert.ok(enums.get(base).includes(value), key);
          const size = attrs.match(/@db\.(?:Var)?Char\((\d+)\)/);
          if (size) assert.ok(value.length <= Number(size[1]), key);
          if (attrs.includes('@db.Char(26)')) assert.match(value, /^[0-9A-HJKMNP-TV-Z]{26}$/, key);
        }
      }
    }
  }
});

test('冬训班无凭据、无外发渠道，13 个座次关联成员，8 份作业待批', () => {
  const rows = scenarioRecords(context);
  assert.equal(rows.get('user').length, 12);
  for (const row of rows.get('user')) {
    for (const field of [
      'username',
      'passwordHash',
      'email',
      'phone',
      'verifiedEmailKey',
      'verifiedPhoneKey',
    ])
      assert.ok(!(field in row));
    assert.notEqual(row.id, context.student);
    assert.notEqual(row.id, context.teacher);
  }
  for (const key of [
    'admin',
    'role',
    'adminRole',
    'scopeRole',
    'userPersona',
    'entitlement',
    'payment',
    'notification',
    'notificationDelivery',
    'wechatNotice',
    'email',
    'consent',
    'eventResult',
    'teamInvite',
    'opsDigestDelivery',
    'assessmentConsent',
    'orgMember',
    'orgSubscription',
    'verification',
  ]) {
    assert.ok(!rows.has(key), key);
  }
  for (const message of rows.get('imMessage')) {
    assert.equal(message.provider, 'MOCK');
    assert.equal(message.status, 'SENT');
    assert.ok([context.student, context.teacher].includes(message.senderId));
  }
  for (const entry of rows.get('registration')) {
    assert.equal(entry.status, 'SUBMITTED');
    assert.equal(entry.leaderEmail.endsWith('@example.invalid'), true);
    assert.equal(entry.leaderPhoneCountryCode, '+86');
    assert.match(entry.leaderPhone, /^1\d{10}$/);
    assert.equal(entry.leaderPhone, '10000000000');
    const [order] = rows.get('order');
    assert.equal(order.contact.phone.number, entry.leaderPhone);
    assert.deepEqual(order.shipping.phone, order.contact.phone);
    assert.equal(entry.userId, context.student);
  }
  const members = new Map(rows.get('teamMember').map((m) => [m.id, m.userId]));
  members.set(context.member, context.student);
  for (const rehearsal of rows.get('teamRehearsal')) {
    const seats = rows.get('rehearsalSeat').filter((row) => row.rehearsalId === rehearsal.id);
    assert.equal(seats.length, 13);
    assert.equal(new Set(seats.map((s) => s.position)).size, 13);
    for (const seat of seats) {
      assert.equal(seat.userId, members.get(seat.memberId));
      if (rehearsal.startsAt > context.now) assert.equal(seat.attendance, null);
    }
  }
  assert.equal(rows.get('homeworkSubmission').filter((s) => s.status === 'SUBMITTED').length, 8);
  const preserved = scenarioRecords({
    ...context,
    winter: false,
    rehearsals: false,
    archive: null,
  });
  for (const key of [
    'user',
    'teamMember',
    'rehearsalSeat',
    'teamRehearsal',
    'camp',
    'campEnrollment',
    'contentPack',
  ])
    assert.ok(!preserved.has(key), key);
});

test('打卡先于提交，重交保留退回记录，提醒与运营状态关联，正文长短和多图均有样本', () => {
  const rows = scenarioRecords(context);
  const byId = (model, value) => rows.get(model).find((row) => row.id === value);
  for (const submission of rows.get('homeworkSubmission')) {
    const homework = byId('homework', submission.homeworkId);
    const checkIn = byId('checkIn', submission.checkInId);
    assert.equal(checkIn.userId, submission.userId);
    assert.ok(homework.createdAt < checkIn.createdAt && checkIn.createdAt < submission.submittedAt);
    assert.ok(submission.submittedAt < homework.dueAt);
    if (submission.attempt === 2) {
      const first = byId('homeworkSubmission', submission.previousSubmissionId);
      assert.equal(first.status, 'RETURNED');
      assert.equal(first.homeworkId, submission.homeworkId);
      assert.equal(first.userId, submission.userId);
      assert.equal(first.returnReason, submission.priorRequirement);
      assert.ok(first.updatedAt < checkIn.createdAt);
      assert.notEqual(first.checkInId, submission.checkInId);
    }
  }
  const tasks = rows.get('opsTask');
  assert.ok(tasks.length > 20);
  assert.deepEqual(new Set(tasks.map((row) => row.status)), new Set(['DONE', 'DISMISSED', 'OPEN']));
  for (const row of tasks) {
    assert.equal(Boolean(row.closedAt), row.status !== 'OPEN');
    if (row.refType === 'LEAVE_REQUEST')
      assert.equal(byId('leaveRequest', row.refId).status === 'PENDING', row.status === 'OPEN');
    if (row.refType === 'MODERATION_CASE') {
      const review = byId('moderationCase', row.refId);
      assert.equal(byId('communityPost', review.targetId).version, review.targetVersion);
    }
  }
  const articles = rows.get('article');
  assert.ok(articles.some((a) => a.content['zh-CN'].length > 500 && a.coverFileId));
  assert.ok(articles.some((a) => !a.coverFileId));
  assert.equal(rows.get('orgProduct')[0].imageFileIds.length, 3);
  const enrollment = rows.get('enrollment')[0];
  assert.equal(enrollment.participantCount, enrollment.participants.length);
  assert.equal(
    enrollment.status,
    rows
      .get('statusLog')
      .filter((row) => row.entityId === enrollment.id)
      .at(-1).toStatus,
  );
  assert.ok(!enrollment.activeKey && !enrollment.contactEmail);
  assert.ok(rows.get('seasonChecklistItem').every((item) => item.remindedAt));
});

test('年度回顾按当前年度关联，处理后不再重复生成名单', () => {
  const rows = scenarioRecords({ ...context, annualYear: 2026 });
  const annual = rows.get('annualReview');
  assert.equal(annual.length, 2);
  assert.equal(
    rows.get('yearbook')[0].entries[0].id,
    annual.find((row) => row.subjectType === 'TEAM').id,
  );
  assert.equal(
    rows.get('opsTask').filter((row) => row.status === 'OPEN' && row.refType === 'MANUAL').length,
    6,
  );
  assert.equal(rows.get('article').filter((row) => row.status === 'DRAFT').length, 6);
});

test('命令行入口拒绝非展示库，错误信息不输出连接串', () => {
  const script = fileURLToPath(new URL('./seed-scenarios.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script, '--apply'], {
    env: {
      NODE_ENV: 'development',
      DATABASE_URL: 'mysql://do-not-print@127.0.0.1:53307/xmarching_dev',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /本机独立展示库/);
  assert.doesNotMatch(result.stderr, /do-not-print|mysql:|xmarching_dev/);
});

test('体验场次、待审团报、待确认订单与私聊使用同组业务标识，报名与订单的首次提交可追溯', () => {
  const rows = scenarioRecords(context);
  const first = (table) => rows.get(table)[0];
  assert.equal(first('registration').targetId, first('event').id);
  assert.equal(first('registration').divisionCode, first('event').divisions[0].code);
  assert.equal(first('registration').quote.finalBase, first('event').priceBase);
  assert.equal(first('order').totalBase, first('orderItem').subtotalBase);
  assert.equal(first('order').stockLocked, false);
  assert.equal(first('imMessage').channelId, first('imChannel').id);
  for (const table of ['order', 'registration']) {
    const row = first(table);
    const logs = rows.get('statusLog').filter((log) => log.entityId === row.id);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].entityType, table.toUpperCase());
    assert.equal(logs[0].action, 'SUBMIT');
    assert.equal(logs[0].actorId, row.userId);
    assert.equal(logs[0].fromStatus, null);
    assert.equal(logs[0].toStatus, row.status);
    assert.deepEqual(logs[0].createdAt, row.createdAt);
  }
  const existing = scenarioRecords({
    ...context,
    memberData: { ...context.memberData, channel: false, registration: false, conversation: false },
  });
  for (const model of ['event', 'registration', 'imChannel', 'imConversation', 'imMessage'])
    assert.ok(!existing.has(model));
});

test('开放日提交占用个人及规范化队名，初始不公开，汇率快照保留原始时刻', () => {
  const rows = scenarioRecords(context);
  const [entry] = rows.get('registration');
  const [event] = rows.get('event');
  assert.equal(entry.activeKey, 'EVENT:' + event.id + ':' + entry.userId);
  assert.equal(entry.teamActiveKey, 'EVENT:' + event.id + ':' + entry.teamNameKey);
  assert.deepEqual(entry.publication, { mode: 'NONE' });
  assert.deepEqual(entry.quote, {
    feeUnit: event.feeUnit,
    unitPriceBase: event.priceBase,
    quantity: 1,
    subtotalBase: 0,
    discountRate: null,
    discountSource: 'NONE',
    finalBase: 0,
    display: { currency: 'CNY', amount: 0 },
    rateSnapshotId: context.memberData.rate.id,
    rateUpdatedAt: context.memberData.rate.asOf.toISOString(),
  });
  const samePerson = registrationTerms(event.id, entry.userId, '其他队', context.memberData.rate);
  const alternate = registrationTerms(
    event.id,
    context.teacher,
    ' 北岸冬训小组  ',
    context.memberData.rate,
  );
  assert.equal(entry.activeKey, samePerson.activeKey);
  assert.equal(entry.teamActiveKey, alternate.teamActiveKey);
  assert.equal(
    registrationTerms(event.id, entry.userId, ' ＡＢ  Ｃ　班 ', context.memberData.rate)
      .teamNameKey,
    'ab c 班',
  );
});

test('未满足买方条件不发需求，无合格报价方仅有待报价需求，需求使用业务可校验的字段模板', () => {
  const req = createRequire(new URL('../../server/package.json', import.meta.url));
  process.env.TSX_TSCONFIG_PATH = req.resolve('./tsconfig.json');
  req('tsx/cjs');
  const { rfqTemplate, rfqAnswers } = req('./src/domain/ecosystem/matching-rules.ts');
  const disabled = scenarioRecords({
    ...context,
    memberData: { ...context.memberData, matching: null },
  });
  for (const name of ['rfqTemplate', 'matchingRequest', 'matchingQuote', 'matchingDeal'])
    assert.ok(!disabled.has(name));
  const rows = scenarioRecords(context);
  const [template] = rows.get('rfqTemplate');
  const [request] = rows.get('matchingRequest');
  assert.equal(request.status, 'OPEN');
  assert.equal(request.buyerId, context.team);
  assert.equal(request.createdBy, context.teacher);
  assert.equal(request.categoryCode, template.categoryCode);
  assert.equal(rows.get('orgCategory')[0].rfqTemplateId, template.id);
  assert.equal(request.templateVersion, template.version);
  assert.deepEqual(request.templateSnapshot.fields, template.fields);
  assert.equal(+request.expiresAt - +request.publishedAt, 14 * 86400000);
  rfqTemplate(template.fields, template.requiredAttachments);
  rfqAnswers(template.fields, template.requiredAttachments, request.fields);
  const self = scenarioRecords({
    ...context,
    memberData: { ...context.memberData, matching: { ttlDays: 14, providerUser: context.teacher } },
  });
  assert.ok(!self.has('matchingQuote') && !self.has('matchingDeal'));
  assert.ok(!rows.has('matchingQuote'));
  assert.ok(!rows.has('matchingDeal'));
});

test('现成合格报价人与买方分离，合作双方、时限、机构品类及金额一致，仅限线下履约', () => {
  const rows = scenarioRecords({
    ...context,
    memberData: { ...context.memberData, matching: { ttlDays: 1, providerUser: context.student } },
  });
  const [request] = rows.get('matchingRequest');
  const [quote] = rows.get('matchingQuote');
  const [deal] = rows.get('matchingDeal');
  const [org] = rows.get('organization');
  assert.equal(request.status, 'AWARDED');
  assert.equal(quote.status, 'AWARDED');
  assert.equal(quote.id, deal.quoteId);
  assert.equal(request.id, quote.requestId);
  assert.equal(request.id, deal.requestId);
  assert.notEqual(quote.createdBy, request.createdBy);
  assert.equal(deal.providerId, org.id);
  assert.equal(deal.providerId, quote.providerId);
  assert.equal(deal.buyerId, request.buyerId);
  assert.ok(org.categories.includes(request.categoryCode));
  assert.equal(quote.amount, deal.amount);
  assert.equal(quote.currency, request.currency);
  assert.equal(deal.mode, 'MATCH_ONLY');
  assert.ok(request.publishedAt < quote.createdAt && quote.createdAt < deal.createdAt);
  assert.ok(deal.createdAt < quote.validUntil && quote.validUntil <= request.expiresAt);
});

test('既有冬训营和既有排练各自保留，不跳过独立的公开招募、专题和机构产品样本', () => {
  const rows = scenarioRecords({ ...context, winter: false });
  assert.ok(!rows.has('camp') && !rows.has('campEnrollment'));
  for (const model of ['opportunity', 'knowledgeTopic', 'teamRehearsal', 'rehearsalSeat'])
    assert.ok(rows.has(model), model);
  const [topic] = rows.get('knowledgeTopic');
  assert.deepEqual(
    topic.items.map((v) => [v.targetType, v.targetId]),
    [
      ['COURSE', context.course],
      ['WORK', context.work],
    ],
  );
  assert.ok(!rows.has('knowledgeCard'));
  const retained = scenarioRecords({ ...context, topic: false, recruit: false, rehearsals: false });
  assert.ok(retained.has('camp'));
  for (const name of ['knowledgeTopic', 'opportunity', 'user', 'teamMember', 'rehearsalSeat'])
    assert.ok(!retained.has(name), name);
  const products = rows.get('orgProduct');
  assert.ok(products.some((v) => v.enabled && v.imageFileIds.length === 3));
  assert.ok(
    products.some(
      (v) =>
        v.enabled && !v.imageFileIds.length && v.price.amount > 0 && v.price.currency === 'CNY',
    ),
  );
  assert.ok(
    products.some((v) => !v.enabled && !v.imageFileIds.length && v.id === id('product:empty')),
  );
});

test('本季场次有序且处于赛事时段，复核人仅为新建的无登录资料样本', () => {
  const event = {
    id: id('winter'),
    startAt: new Date('2027-01-03T19:40:00Z'),
    endAt: new Date('2027-01-05T19:40:00Z'),
  };
  const data = { ...context, event, images: [id('a'), id('b'), id('c')], gear: id('trumpet') };
  const { records, notice } = viewSamples(data);
  assert.deepEqual(viewSamples(data), { records, notice });
  let end = event.startAt;
  for (const slot of records.get('eventScheduleItem')) {
    assert.ok(slot.startAt >= end && slot.startAt < slot.endAt && slot.endAt <= event.endAt);
    assert.equal(slot.eventId, event.id);
    end = slot.endAt;
  }
  assert.throws(() => viewSamples({ ...data, event: { ...event, endAt: end - 1 } }));
  assert.deepEqual(
    records.get('eventMedia').map((row) => row.fileId),
    data.images,
  );
  const [user] = records.get('user');
  assert.ok(![context.admin, context.teacher, context.student].includes(user.id));
  for (const field of [
    'username',
    'email',
    'phone',
    'passwordHash',
    'verifiedPhoneKey',
    'verifiedEmailKey',
  ])
    assert.ok(!(field in user));
  const [card] = records.get('knowledgeCard');
  const [proof] = records.get('verification');
  assert.equal(proof.applicantId, user.id);
  assert.equal(records.get('userPersona')[0].verificationId, proof.id);
  assert.equal(card.expertCheckedBy, user.id);
  assert.ok(
    card.lastCheckedAt < context.now &&
      context.now < card.nextReviewAt &&
      card.nextReviewAt <= proof.validTo,
  );
  assert.equal(notice.pageKey, 'LEGAL_NOTICE');
  assert.equal(notice.requireReconsent, false);
});

test('说明页仅能初始化空白的免签署样本，保留人工稿和历史版本', () => {
  const page = {
    key: 'LEGAL_NOTICE',
    version: 0,
    currentVersion: 0,
    content: {},
    publishedAt: null,
    requiresConsent: false,
  };
  assert.ok(emptyNotice(page));
  for (const patch of [
    { key: 'PRIVACY_POLICY' },
    { requiresConsent: true },
    { content: { en: 'Draft' } },
    { version: 1 },
    { currentVersion: 1 },
    { publishedAt: context.now },
  ])
    assert.equal(emptyNotice({ ...page, ...patch }), false);
});
