import { retentionValues } from '../src/domain/ecosystem/metrics-v2';
test('whole-season retention uses the previous cohort and handles an empty cohort', () => {
  expect(retentionValues(3, 5, 2)).toEqual({
    retention_previous_teams: 3,
    retention_current_teams: 5,
    retention_returned_teams: 2,
    retention_team_rate: 66.67,
  });
  expect(retentionValues(0, 4, 0).retention_team_rate).toBe(0);
});
