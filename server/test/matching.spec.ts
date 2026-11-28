import { plainToInstance } from 'class-transformer';
import { RfqAnswerDto } from '../src/domain/ecosystem/matching.dto';
import { rfqAnswers, rfqTemplate } from '../src/domain/ecosystem/matching-rules';
import { RfqFieldDto } from '../src/domain/ecosystem/matching.dto';
const fields: RfqFieldDto[] = [
  { key: 'size', label: '尺寸', type: 'DIMENSIONS', required: true },
  {
    key: 'fabric',
    label: '布料',
    type: 'SINGLE_SELECT',
    required: true,
    options: [{ value: 'A', label: 'A' }],
  },
  { key: 'drawing', label: '图纸', type: 'FILE', required: false },
  { key: 'day', label: '日期', type: 'DATE', required: false },
];
test('RFQ answers are typed, complete and retain values', () => {
  expect(() => rfqTemplate(fields, ['drawing'])).not.toThrow();
  const answers = [
    { key: 'size', width: 120, height: 80 },
    { key: 'fabric', choices: ['A'] },
    { key: 'drawing', fileIds: ['private-file'] },
  ];
  expect(rfqAnswers(fields, ['drawing'], plainToInstance(RfqAnswerDto, answers))).toEqual(answers);
  expect(() => rfqAnswers(fields, ['drawing'], answers.slice(0, 2))).toThrow();
});
test('RFQ rejects invalid schema, duplicate keys and incompatible answers', () => {
  expect(() => rfqTemplate([...fields, fields[0]], [])).toThrow();
  expect(() => rfqTemplate(fields, ['size'])).toThrow();
  expect(() =>
    rfqAnswers(
      fields,
      [],
      [
        { key: 'size', width: 0, height: 1 },
        { key: 'fabric', choices: ['A'] },
      ],
    ),
  ).toThrow();
  expect(() =>
    rfqAnswers(
      fields,
      [],
      [
        { key: 'size', width: 1, height: 1 },
        { key: 'fabric', choices: ['unknown'] },
      ],
    ),
  ).toThrow();
  expect(() =>
    rfqAnswers(
      [{ key: 'day', label: '日期', type: 'DATE', required: true }],
      [],
      [{ key: 'day', date: '2026-99-99' }],
    ),
  ).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
  expect(() =>
    rfqAnswers(
      [{ key: 'day', label: '日期', type: 'DATE', required: true }],
      [],
      [{ key: 'day', date: '2026-02-31' }],
    ),
  ).toThrow();
});
