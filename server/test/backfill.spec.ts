import 'reflect-metadata';
import { Workbook } from 'exceljs';
import { BACKFILL_COLUMNS, parseBackfill } from '../src/domain/ecosystem/backfill';
import { completeness } from '../src/domain/ecosystem/graph-maintenance';

test('Excel parser reports formula cells and rejects wrong headers', async () => {
  const book = new Workbook(),
    sheet = book.addWorksheet('Import');
  sheet.addRow([...BACKFILL_COLUMNS.TEAMS]);
  sheet.addRow(['test-team', { formula: '1+1', result: 2 }, 'CN', '北京', 'OTHER', 2020]);
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  expect((await parseBackfill(bytes, 'TEAMS'))[0].error).toContain('公式');
  await expect(parseBackfill(bytes, 'SHOWS')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
});

test('completeness treats empty localized text as missing, independently of publication', () => {
  expect(
    completeness('TEAM', {
      id: 't',
      name: { 'zh-CN': '乐团' },
      logoFileId: '',
      city: {},
      foundedYear: 2000,
      intro: null,
    }),
  ).toEqual({
    entityType: 'TEAM',
    entityId: 't',
    score: 40,
    missingFields: ['logoFileId', 'city', 'intro'],
  });
});
