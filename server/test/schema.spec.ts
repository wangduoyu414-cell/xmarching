import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
test('P0 all 61 specified tables and every documented field exist', () => {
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
  expect(models).toHaveLength(61);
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
