import { imMediaKind, imQuiet, imScopeAllows } from '../src/domain/ecosystem/im-rules';

test('DM scope narrows from school to team and section; OFF never sends', () => {
  const school = { school: true, team: false, section: false };
  expect(imScopeAllows('SCHOOL', school)).toBe(true);
  expect(imScopeAllows('TEAM', school)).toBe(false);
  expect(imScopeAllows('SECTION', { ...school, team: true })).toBe(false);
  expect(imScopeAllows('OFF', { school: true, team: true, section: true })).toBe(false);
  expect(imMediaKind('video/quicktime')).toBe('VIDEO');
  expect(imMediaKind('audio/x-m4a')).toBe('AUDIO');
});

test('quiet hours use Beijing time and stop at the end boundary', () => {
  const quiet = {
    kind: 'TIME_RANGE' as const,
    start: '22:00',
    end: '07:00',
    timezone: 'Asia/Shanghai',
  };
  expect(imQuiet(quiet, new Date('2026-11-28T14:00:00Z'))).toBe(true);
  expect(imQuiet(quiet, new Date('2026-11-28T22:59:59Z'))).toBe(true);
  expect(imQuiet(quiet, new Date('2026-11-28T23:00:00Z'))).toBe(false);
});
