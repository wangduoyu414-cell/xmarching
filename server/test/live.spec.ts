import { liveSeconds, liveWindow } from '../src/domain/ecosystem/live-rules';
test('attendance counts only server-timed consecutive heartbeats', () => {
  const t = new Date('2026-11-28T10:00:00Z');
  expect(liveSeconds(t, new Date(+t + 65000))).toBe(65);
  expect(liveSeconds(t, new Date(+t + 91000))).toBe(0);
  expect(liveSeconds(t, new Date(+t - 1000))).toBe(0);
});
test('a live session needs a positive window of at most one day', () => {
  const start = new Date();
  expect(() => liveWindow(start, new Date(+start + 3600000))).not.toThrow();
  expect(() => liveWindow(start, start)).toThrow();
  expect(() => liveWindow(start, new Date(+start + 86400001))).toThrow();
});
