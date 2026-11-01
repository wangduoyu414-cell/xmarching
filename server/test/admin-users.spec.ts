import { userAgeGroup } from '../src/domain/auth/admin-users';
describe('user export age groups', () => {
  it.each([
    ['2012-11-02', '<14'],
    ['2012-11-01', '14-17'],
    ['2008-11-01', '18-24'],
    ['2001-11-01', '25-34'],
    ['1991-11-01', '35-44'],
    ['1981-11-01', '45-54'],
    ['1971-11-01', '55+'],
  ])('uses the birthday boundary for %s', (birth, group) =>
    expect(userAgeGroup(new Date(birth), '2026-11-01')).toBe(group),
  );
  it('leaves anonymized birth dates blank', () =>
    expect(userAgeGroup(null, '2026-11-01')).toBeNull());
});
