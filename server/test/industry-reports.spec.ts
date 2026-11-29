import { industryGroups } from '../src/domain/ecosystem/industry-reports';
test('small categories are suppressed by distinct participants, not repeated record counts', () => {
  expect(
    industryGroups(
      [
        { code: 'small', count: 500n, participants: 1n },
        { code: 'enough', count: 7n, participants: 5n },
      ],
      5,
    ),
  ).toEqual([{ code: 'enough', count: 7 }]);
  expect(industryGroups([{ code: 'higher', count: 10, participants: 5 }], 6)).toEqual([]);
});
