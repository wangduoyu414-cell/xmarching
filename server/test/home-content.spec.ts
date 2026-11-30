import { homeBeijingWeekStart } from '../src/domain/site/home-content';

test.each([
  ['2026-11-29T15:59:59.999Z', '2026-11-22T16:00:00.000Z'],
  ['2026-11-29T16:00:00.000Z', '2026-11-29T16:00:00.000Z'],
])('home questions use the Beijing Monday boundary at %s', (now, expected) => {
  expect(homeBeijingWeekStart(new Date(now)).toISOString()).toBe(expected);
});
