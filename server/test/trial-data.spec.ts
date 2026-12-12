import { trialArgs, trialEnvironment, trialWriteApproval } from '../scripts/trial-safety';
import { trialFixtures, trialId, trialManifestKey } from '../scripts/trial-fixtures';
import { trialRun, type TrialStore } from '../scripts/trial-runner';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const anchor = '2026-12-12T12:00:00.000Z';
const safe = {
  NODE_ENV: 'test',
  TRIAL_DATABASE_URL: 'mysql://fixture@127.0.0.1:3306/xmarching_test_review',
  TRIAL_OUTBOUND: 'OFF',
};

test('fixture fields and required scalar values match the current Prisma schema without opening a database', () => {
  const schema = readFileSync(resolve(__dirname, '../prisma/schema.prisma'), 'utf8');
  const models = new Map(
    [...schema.matchAll(/model (\w+) \{([\s\S]*?)^\}/gm)].map((match) => [
      match[1][0].toLowerCase() + match[1].slice(1),
      match[2],
    ]),
  );
  const enums = new Map(
    [...schema.matchAll(/enum (\w+) \{([\s\S]*?)^\}/gm)].map((match) => [
      match[1],
      match[2].split(/\s+/).filter(Boolean),
    ]),
  );
  for (const scenario of ['teaching', 'event'] as const)
    for (const row of trialFixtures(scenario, anchor).records) {
      const fields = [...models.get(row.model)!.matchAll(/^\s*(\w+)\s+(\w+)(\[\]|\?)?([^\n]*)/gm)];
      const names = fields.map((field) => field[1]);
      for (const name of Object.keys(row.data)) expect(names).toContain(name);
      for (const [, name, type, optional, attributes] of fields) {
        const scalar =
          ['String', 'Int', 'BigInt', 'Float', 'Decimal', 'DateTime', 'Boolean', 'Json'].includes(
            type,
          ) || enums.has(type);
        if (scalar && !optional && !/@default|@updatedAt/.test(attributes))
          expect(row.data[name]).toBeDefined();
        if (enums.has(type) && row.data[name] !== undefined)
          expect(enums.get(type)).toContain(row.data[name]);
      }
    }
});

test('default is dry-run and writes require exact database and scenario confirmation', () => {
  const args = trialArgs(['--scenario', 'teaching']);
  expect(args.mode).toBe('dry-run');
  expect(() => trialWriteApproval(args, 'xmarching_test_review')).not.toThrow();
  expect(() => trialWriteApproval({ ...args, mode: 'apply' }, 'xmarching_test_review')).toThrow();
  expect(() =>
    trialWriteApproval(
      {
        ...args,
        mode: 'reset',
        confirmDatabase: 'xmarching_test_review',
        confirmScenario: 'event',
      },
      'xmarching_test_review',
    ),
  ).toThrow();
  expect(() => trialArgs(['--scenario', 'teaching', '--reset', '--apply'])).toThrow();
});

test('target validation refuses production, nonlocal, nonisolated and real outbound configuration', () => {
  expect(trialEnvironment(safe).database).toBe('xmarching_test_review');
  for (const change of [
    { NODE_ENV: 'production' },
    { TRIAL_DATABASE_URL: 'mysql://fixture@db.example/xmarching_test_review' },
    { TRIAL_DATABASE_URL: 'mysql://fixture@127.0.0.1/xmarching' },
    { TRIAL_DATABASE_URL: 'mysql://fixture@127.0.0.1/xmarching_test_review?socket=other' },
    { TRIAL_OUTBOUND: 'ON' },
    { SMS_PROVIDER: 'ALIYUN' },
    { PAYMENT_MODE: 'LIVE' },
    { SMTP_HOST: 'smtp.example.invalid' },
    { OPS_DIGEST_WECOM_WEBHOOK: 'https://example.invalid' },
  ])
    expect(() => trialEnvironment({ ...safe, ...change })).toThrow();
});

test('teaching sample has two schools/teams, one bound minor and exact 7/2/2/1 latest homework states', () => {
  const records = trialFixtures('teaching', anchor).records;
  expect(records.filter((r) => r.model === 'school')).toHaveLength(2);
  expect(records.filter((r) => r.model === 'team')).toHaveLength(2);
  expect(records.find((r) => r.model === 'guardianBinding')?.data.status).toBe('APPROVED');
  const latest = new Map<string, Record<string, unknown>>();
  for (const row of records.filter((r) => r.model === 'homeworkSubmission'))
    latest.set(String(row.data.userId), row.data);
  expect([...latest.values()].filter((r) => r.status === 'GRADED')).toHaveLength(7);
  expect(
    [...latest.values()].filter((r) => r.status === 'SUBMITTED' && r.attempt === 2),
  ).toHaveLength(2);
  expect([...latest.values()].filter((r) => r.status === 'RETURNED')).toHaveLength(2);
  const roster = records.filter(
    (r) => r.model === 'teamMember' && r.data.teamId === trialId('teaching', 'team:0'),
  );
  expect(roster.filter((r) => !latest.has(String(r.data.userId)))).toHaveLength(1);
  const first = records.filter(
    (r) => r.model === 'rehearsalSeat' && r.data.rehearsalId === trialId('teaching', 'rehearsal:0'),
  );
  const second = records.filter(
    (r) => r.model === 'rehearsalSeat' && r.data.rehearsalId === trialId('teaching', 'rehearsal:1'),
  );
  expect(
    second.filter(
      (r) =>
        r.data.position !==
        first.find((prior) => prior.data.memberId === r.data.memberId)?.data.position,
    ),
  ).toHaveLength(2);
  expect(second.filter((r) => r.data.confirmation === null)).toHaveLength(2);
  expect(records.some((r) => r.model === ('notificationDelivery' as never))).toBe(false);
  expect(records.some((r) => r.data.passwordHash)).toBe(false);
});

test('event sample has two valid registrations, two changes, superseded/current receipts and name-only published results', () => {
  const rows = trialFixtures('event', anchor).records;
  expect(
    rows.filter((r) => r.model === 'registration' && r.data.status === 'CONFIRMED'),
  ).toHaveLength(2);
  expect(rows.filter((r) => r.model === 'eventScheduleChange')).toHaveLength(2);
  expect(rows.filter((r) => r.model === 'eventScheduleReceipt')).toHaveLength(4);
  expect(rows.filter((r) => r.model === 'eventResult' && r.data.published)).toHaveLength(2);
  for (const registration of rows.filter((r) => r.model === 'registration'))
    expect(registration.data.publication).toMatchObject({ mode: 'NAME' });
});

function memory() {
  let rows: { model: string; data: Record<string, unknown> }[] = [];
  let writes = 0;
  let failAt = Infinity;
  const scalar = (value: unknown) =>
    value instanceof Date ? value.toISOString() : JSON.stringify(value);
  const match = (data: Record<string, unknown>, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, value]) =>
      value && typeof value === 'object' && !(value instanceof Date)
        ? match(data, value as Record<string, unknown>)
        : scalar(data[key]) === scalar(value),
    );
  const store: TrialStore = {
    read: async (model, where) =>
      rows.find((row) => row.model === model && match(row.data, where))?.data ?? null,
    create: async (model, data) => {
      if (++writes === failAt) throw new Error('injected failure');
      rows.push({ model, data: structuredClone(data) });
    },
    remove: async (model, where) => {
      writes++;
      const before = rows.length;
      rows = rows.filter((row) => row.model !== model || !match(row.data, where));
      return before - rows.length;
    },
  };
  return {
    store,
    get rows() {
      return rows;
    },
    get writes() {
      return writes;
    },
    fail: (at: number) => {
      failAt = at;
    },
    transaction: async <T>(fn: () => Promise<T>) => {
      const before = structuredClone(rows);
      try {
        return await fn();
      } catch (error) {
        rows = before;
        throw error;
      }
    },
  };
}

test('dry-run writes nothing; apply is idempotent and baseline conflicts are never overwritten', async () => {
  const db = memory();
  const input = { scenario: 'teaching' as const, anchor, passwordHash: 'synthetic-hash' };
  const dry = await trialRun(db.store, { ...input, mode: 'dry-run' });
  expect(dry.rows.every((row) => row.action === 'ADD')).toBe(true);
  expect(db.writes).toBe(0);
  await db.transaction(() => trialRun(db.store, { ...input, mode: 'apply' }));
  const writes = db.writes,
    count = db.rows.length;
  const again = await db.transaction(() => trialRun(db.store, { ...input, mode: 'apply' }));
  expect(again.rows.every((row) => row.action === 'EXISTS')).toBe(true);
  expect(db.writes).toBe(writes);
  expect(db.rows).toHaveLength(count);
  db.rows.find((row) => row.model === 'homework')!.data.title = 'changed during rehearsal';
  await expect(
    db.transaction(() => trialRun(db.store, { ...input, mode: 'apply' })),
  ).rejects.toThrow('conflicting');
  expect(db.rows).toHaveLength(count);
});

test('reset only removes its marked exact keys and preserves the other scenario and unrelated records', async () => {
  const db = memory();
  for (const scenario of ['teaching', 'event'] as const)
    await db.transaction(() =>
      trialRun(db.store, { scenario, anchor, mode: 'apply', passwordHash: 'synthetic-hash' }),
    );
  await db.store.create('user', { id: 'unrelated', nickname: 'leave alone' });
  const eventRecords = db.rows.filter((row) => row.model === 'event').length;
  await db.transaction(() => trialRun(db.store, { scenario: 'teaching', mode: 'reset' }));
  expect(db.rows.find((row) => row.data.id === 'unrelated')).toBeDefined();
  expect(db.rows.filter((row) => row.model === 'event')).toHaveLength(eventRecords);
  expect(await db.store.read('siteSetting', { key: trialManifestKey('event') })).not.toBeNull();
  expect(await db.store.read('siteSetting', { key: trialManifestKey('teaching') })).toBeNull();
});

test('ownership collision/tampering is refused; mid-apply failure rolls back all fixture writes', async () => {
  const collision = memory();
  const fixture = trialFixtures('teaching', anchor);
  await collision.store.create(fixture.records[0].model, fixture.records[0].data);
  expect(
    (await trialRun(collision.store, { scenario: 'teaching', anchor, mode: 'dry-run' })).rows[0]
      .action,
  ).toBe('CONFLICT');
  await expect(
    collision.transaction(() =>
      trialRun(collision.store, { scenario: 'teaching', anchor, mode: 'reset' }),
    ),
  ).rejects.toThrow();
  const db = memory();
  db.fail(5);
  await expect(
    db.transaction(() =>
      trialRun(db.store, {
        scenario: 'teaching',
        anchor,
        mode: 'apply',
        passwordHash: 'synthetic-hash',
      }),
    ),
  ).rejects.toThrow('injected');
  expect(db.rows).toEqual([]);
});
