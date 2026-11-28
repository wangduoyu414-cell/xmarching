import { historyName, similarHistoryNames } from '../src/domain/ecosystem/history-drafts';

test('duplicate candidates normalize punctuation/case and allow one character change without merging', () => {
  expect(historyName('ＡＢＣ · 乐团')).toBe('abc乐团');
  const report = similarHistoryNames([
    { id: 'a', name: '同拍行进乐团' },
    { id: 'b', name: '同拍行進乐团' },
    { id: 'c', name: '阳光交响乐团' },
  ]);
  expect(report.pairs.map((p) => [p.left.id, p.right.id])).toEqual([['a', 'b']]);
  expect(report.truncated).toBe(false);
});
