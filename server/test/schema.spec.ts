import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
test('schema matches the P0 tables and the payment, marketing and learning/season migrations', () => {
  const source = readFileSync(
    resolve(__dirname, '../../docs/03-后端执行计划/02-数据模型.md'),
    'utf8',
  );
  const schema = readFileSync(resolve(__dirname, '../prisma/schema.prisma'), 'utf8');
  const models = [...schema.matchAll(/model (\w+) \{([\s\S]*?)^\}/gm)].map((match) => ({
    dbName: match[2].match(/@@map\("(.*?)"\)/)![1],
    fields: [...match[2].matchAll(/^\s+(\w+)\s+/gm)].map((m) => m[1]),
  }));
  const sections = source.split(/^### \d+\.\d+ /m).slice(1);
  const paymentSql = readFileSync(
    resolve(__dirname, '../prisma/migrations/20261101001000_mock_payments/migration.sql'),
    'utf8',
  );
  const addedTables = [...paymentSql.matchAll(/^CREATE TABLE (\w+) /gm)].map((match) => match[1]);
  expect(addedTables).toEqual(['payments', 'mock_payment_ledger']);
  const marketingSql = readFileSync(
    resolve(__dirname, '../prisma/migrations/20261108000000_editorial_sources/migration.sql'),
    'utf8',
  );
  const marketingTables = [...marketingSql.matchAll(/^CREATE TABLE (\w+) /gm)].map((m) => m[1]);
  expect(marketingTables).toEqual(['editorial_relations', 'marketing_sources', 'marketing_visits']);
  const signalsSql = readFileSync(
    resolve(__dirname, '../prisma/migrations/20261108001000_editorial_placements/migration.sql'),
    'utf8',
  );
  expect(signalsSql).toContain('CREATE TABLE marketing_signals (');
  const revampSql = readFileSync(
    resolve(__dirname, '../prisma/migrations/20261125000000_learning_season_teams/migration.sql'),
    'utf8',
  );
  const revampTables = [...revampSql.matchAll(/^CREATE TABLE `(\w+)` /gm)].map((m) => m[1]);
  expect(revampTables).toEqual([
    'season_documents',
    'event_notices',
    'registration_documents',
    'enrollments',
    'courses',
    'lessons',
    'lesson_progress',
  ]);
  const documentedTables = sections.map((section) => section.match(/^\w+/)![0]);
  expect(models.map((model) => model.dbName).sort()).toEqual(
    [
      ...documentedTables,
      ...addedTables,
      ...marketingTables,
      'marketing_signals',
      ...revampTables,
    ].sort(),
  );
  expect(sections).toHaveLength(61);
  for (const section of sections) {
    const table = section.match(/^\w+/)![0];
    const model = models.find((m) => m.dbName === table);
    expect(model).toBeDefined();
    const fields = model!.fields;
    for (const line of section.split('\n').filter((l) => l.startsWith('| `'))) {
      const column = line.split(/(?<!\\)\|/)[1];
      for (const [, field] of column.matchAll(/`(\w+)`/g)) expect(fields).toContain(field);
    }
    expect(fields).toContain('createdAt');
    expect(fields).toContain('updatedAt');
  }
  const sql = readFileSync(
    resolve(__dirname, '../prisma/migrations/20261031000100_initial/migration.sql'),
    'utf8',
  );
  expect(sql.match(/CREATE TABLE /g) ?? []).toHaveLength(61);
});
