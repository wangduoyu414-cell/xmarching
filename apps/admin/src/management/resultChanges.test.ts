import { expect, it } from 'vitest';
import { resultChanges } from './resultChanges';
const a = {
  id: 'previous',
  teamId: 'A',
  divisionCode: null,
  place: 1,
  award: 'GOLD',
  totalScore: 88,
  captions: [{ score: 12, name: { en: 'Music', zh: '乐' } }],
};
it('matches team within division across row replacement and ignores JSON key order', () => {
  expect(
    resultChanges(
      [a],
      [
        {
          ...a,
          id: 'new',
          divisionCode: '',
          captions: [{ name: { zh: '乐', en: 'Music' }, score: 12 }],
        },
      ],
    ),
  ).toEqual([]);
  expect(resultChanges([a], [{ ...a, totalScore: 89 }])[0].changed).toEqual(['totalScore']);
});
it('includes both sides of division moves, removed awards and corrected captions', () => {
  const rows = resultChanges(
    [a, { ...a, teamId: 'B' }],
    [
      { ...a, divisionCode: 'OPEN' },
      { ...a, teamId: 'B', award: null, captions: [] },
    ],
  );
  expect(rows).toHaveLength(3);
  expect(rows.filter((r) => !r.to)).toHaveLength(1);
  expect(rows.filter((r) => !r.from)).toHaveLength(1);
  expect(rows[1].changed).toEqual(['award', 'captions']);
});
