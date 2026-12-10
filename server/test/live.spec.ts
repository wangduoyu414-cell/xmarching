import { liveSeconds, liveWindow } from '../src/domain/ecosystem/live-rules';
import {
  loadLiveUsers,
  liveDisplayName,
  livePerson,
  LiveNameUser,
} from '../src/domain/ecosystem/live';
import { GraphTx } from '../src/domain/ecosystem/graph-access';
test('attendance counts only server-timed consecutive heartbeats', () => {
  const t = new Date('2026-11-28T10:00:00Z');
  expect(liveSeconds(t, new Date(+t + 65000))).toBe(65);
  expect(liveSeconds(t, new Date(+t + 91000))).toBe(0);
  expect(liveSeconds(t, new Date(+t - 1000))).toBe(0);
});
const liveAdult = (id: string, nickname: string): LiveNameUser => ({
  id,
  nickname,
  birthDate: new Date('1990-01-01'),
  isMinor: false,
  status: 'ACTIVE',
});
const liveMinor = (id: string, nickname: string): LiveNameUser => ({
  id,
  nickname,
  birthDate: new Date('2015-01-01'),
  isMinor: true,
  status: 'ACTIVE',
});
test('live display names show adult names in full and mask minors to the first character', () => {
  expect(liveDisplayName(liveAdult('host', '张老师'))).toBe('张老师');
  expect(liveDisplayName(liveMinor('assistant', '小明'))).toBe('小**');
  expect(livePerson('host', new Map([['host', liveAdult('host', '张老师')]]))).toEqual({
    userId: 'host',
    name: '张老师',
  });
});
test('live display names fall back to the disabled label for missing or non-ACTIVE accounts', () => {
  expect(liveDisplayName(undefined)).toBe('已停用用户');
  expect(liveDisplayName({ ...liveAdult('host', '张老师'), status: 'DISABLED' })).toBe(
    '已停用用户',
  );
  expect(livePerson('ghost', new Map())).toEqual({ userId: 'ghost', name: '已停用用户' });
});
test('live name loading queries once for the whole page and keeps assistant order', async () => {
  const all = [liveAdult('host', '主讲老师'), liveAdult('a1', '助教一'), liveMinor('a2', '助教二')];
  const findMany = jest.fn(async ({ where }: { where: { id: { in: string[] }; status: string } }) =>
    all.filter((u) => where.id.in.includes(u.id) && where.status === 'ACTIVE').reverse(),
  );
  const tx = { user: { findMany } } as unknown as GraphTx;
  const users = await loadLiveUsers(tx, ['host', 'a1', 'a2', 'a1', 'host', 'ghost']);
  expect(findMany).toHaveBeenCalledTimes(1);
  expect(findMany).toHaveBeenCalledWith({
    where: { id: { in: ['host', 'a1', 'a2', 'ghost'] }, status: 'ACTIVE' },
    select: { id: true, nickname: true, birthDate: true, isMinor: true },
  });
  expect(livePerson('host', users)).toEqual({ userId: 'host', name: '主讲老师' });
  expect(['a1', 'a2'].map((userId) => livePerson(userId, users))).toEqual([
    { userId: 'a1', name: '助教一' },
    { userId: 'a2', name: '助**' },
  ]);
  expect(livePerson('ghost', users)).toEqual({ userId: 'ghost', name: '已停用用户' });
  await loadLiveUsers(tx, []);
  expect(findMany).toHaveBeenCalledTimes(1);
});
test('a live session needs a positive window of at most one day', () => {
  const start = new Date();
  expect(() => liveWindow(start, new Date(+start + 3600000))).not.toThrow();
  expect(() => liveWindow(start, start)).toThrow();
  expect(() => liveWindow(start, new Date(+start + 86400001))).toThrow();
});
