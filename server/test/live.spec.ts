import { liveSeconds, liveWindow } from '../src/domain/ecosystem/live-rules';
import {
  Live,
  loadLiveUsers,
  liveDisplayName,
  livePerson,
  LiveNameUser,
} from '../src/domain/ecosystem/live';
import { GraphTx } from '../src/domain/ecosystem/graph-access';
import { Env } from '../src/config/env';
import { TrtcLive } from '../src/infra/trtc-live';
function classroom(provider: 'OFF' | 'TRTC') {
  const user = liveAdult('viewer', 'Viewer');
  const credentials = jest.fn().mockRejectedValue(new Error('no credentials'));
  const onLiveAttendance = jest.fn();
  const session = {
    id: 'room',
    scopeType: 'PLATFORM',
    scopeId: 'PLATFORM',
    hostUserId: 'teacher',
    assistantIds: [],
    status: 'LIVE',
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    startAt: new Date(),
    quizzes: [{ id: 'beat', options: ['1', '2'], correctIndex: 1 }],
    endAt: new Date(Date.now() + 60000),
  };
  const attendance = {
    id: 'attendance',
    sessionId: 'room',
    userId: user.id,
    joinedAt: new Date(),
    lastSeenAt: new Date(Date.now() - 30000),
    presentSeconds: 0,
    micStatus: 'OFF',
    quizResults: [],
  };
  const tx = {
    liveSession: {
      findUnique: async () => session,
      update: async ({ data }: { data: { presentation: object } }) =>
        Object.assign(session, { presentation: data.presentation, version: session.version + 1 }),
    },
    liveRecording: { findUnique: async () => null },
    featureFlag: { findUnique: async () => null },
    clinicSession: { findUnique: async () => null },
    user: { findFirst: async () => user, findMany: async () => [user] },
    liveAttendance: {
      findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValue(attendance),
      count: async () => 0,
      upsert: jest.fn(async () => attendance),
      update: async ({ data }: { data: object }) => Object.assign(attendance, data),
    },
  };
  const live = new Live(
    { run: (_: unknown, fn: (t: typeof tx) => unknown) => fn(tx) } as never,
    {
      forScope: async () => ({
        value: {
          fields: [
            { key: 'capacity', value: '1' },
            { key: 'attendanceSeconds', value: '60' },
          ],
        },
      }),
    } as never,
    { rtc: { provider, credentials } } as never,
    {} as never,
    {} as never,
    {} as never,
    { onLiveAttendance } as never,
    { register: jest.fn() } as never,
    {} as never,
  );
  const p = { typ: 'user' as const, id: user.id, sessionId: 's', permissions: [] };
  return { live, p, session, credentials, tx, attendance, onLiveAttendance };
}
test.each([
  ['OFF', undefined],
  ['OFF', 'COURSEWARE'],
  ['TRTC', 'COURSEWARE'],
] as const)('courseware joins and heartbeats skip %s media credentials', async (provider, mode) => {
  const { live, p, session, credentials, tx, attendance, onLiveAttendance } = classroom(provider);
  expect(await live.join(p, session.id, mode)).toEqual({
    provider: 'OFF',
    userId: p.id,
    sessionId: session.id,
    role: 'VIEWER',
  });
  expect(tx.liveAttendance.upsert).toHaveBeenCalledTimes(1);
  expect(credentials).not.toHaveBeenCalled();
  expect((await live.attendance(p, session.id, 'heartbeat')).presentSeconds).toBeGreaterThanOrEqual(
    30,
  );
  await expect(live.attendance(p, session.id, 'check-in')).rejects.toMatchObject({
    details: { reason: 'LIVE_ATTENDANCE_REQUIRED' },
  });
  attendance.lastSeenAt = new Date(Date.now() - 35000);
  expect(
    await live.attendance(p, session.id, 'check-in', {
      quizAnswers: [{ id: 'beat', answerIndex: 1 }],
    }),
  ).toMatchObject({
    checkedIn: true,
    quizResults: [{ id: 'beat', correct: true }],
  });
  expect(onLiveAttendance).toHaveBeenCalledTimes(1);
  expect(credentials).not.toHaveBeenCalled();
});
test('OFF classroom shares courseware between logged-in host and viewer without room tickets', async () => {
  const { live, p, session, credentials } = classroom('OFF');
  const host = { ...p, id: session.hostUserId };
  expect(await live.join(host, session.id, 'COURSEWARE')).toEqual({
    provider: 'OFF',
    userId: host.id,
    sessionId: session.id,
    role: 'HOST',
  });
  await live.join(p, session.id, 'COURSEWARE');
  const cue = { kind: 'DEMO' as const, positionSeconds: 6, playing: true };
  await live.presentation(host, session.id, { ...cue, version: session.version });
  expect(await live.list(p, { page: 1, pageSize: 10 }, session.id)).toMatchObject({
    presentation: cue,
  });
  expect(credentials).not.toHaveBeenCalled();
});
test('explicit media entry cannot succeed in OFF mode or after a signing failure or incomplete ticket', async () => {
  const off = classroom('OFF');
  await expect(off.live.join(off.p, off.session.id, 'RTC')).rejects.toMatchObject({
    code: 'UPSTREAM_UNAVAILABLE',
    details: { reason: 'RTC_OFF' },
  });
  expect(off.credentials).not.toHaveBeenCalled();
  expect(off.tx.liveAttendance.upsert).not.toHaveBeenCalled();
  const { live, session, p, tx, credentials } = classroom('TRTC');
  await expect(live.join(p, session.id, 'RTC')).rejects.toThrow('no credentials');
  credentials.mockResolvedValueOnce({
    provider: 'TRTC',
    sdkAppId: '1',
    userSig: 'sig',
    roomId: session.id,
    expiresAt: session.endAt.toISOString(),
  });
  await expect(live.join(p, session.id, 'RTC')).rejects.toMatchObject({
    code: 'UPSTREAM_UNAVAILABLE',
  });
  expect(tx.liveAttendance.upsert).not.toHaveBeenCalled();
  expect(await live.join(p, session.id, 'COURSEWARE')).toMatchObject({ provider: 'OFF' });
  expect(tx.liveAttendance.upsert).toHaveBeenCalledTimes(1);
});
test('TRTC entry rejects mismatched or expired tickets and accepts the current signed room ticket', async () => {
  const { live, session, p, credentials, tx } = classroom('TRTC');
  const signer = new TrtcLive({
    get: (key: string) =>
      ({ TRTC_SDK_APP_ID: '1400000001', TRTC_USER_SIG_KEY: 'a'.repeat(64) })[key] ?? '',
  } as unknown as Env);
  const ticket = await signer.credentials({
    sessionId: session.id,
    userId: p.id,
    role: 'VIEWER',
    ttlSeconds: 30,
  });
  for (const invalid of [
    { ...ticket, provider: 'MOCK' },
    { ...ticket, expiresAt: new Date(0).toISOString() },
    { ...ticket, roomId: 'other' },
  ]) {
    credentials.mockResolvedValueOnce(invalid);
    await expect(live.join(p, session.id)).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      details: { reason: 'RTC_CREDENTIALS_INVALID' },
    });
  }
  expect(tx.liveAttendance.upsert).not.toHaveBeenCalled();
  credentials.mockImplementation(signer.credentials.bind(signer));
  const admitted = await live.join(p, session.id);
  expect(admitted).toMatchObject({
    provider: 'TRTC',
    role: 'VIEWER',
    roomId: session.id,
    userId: p.id,
  });
  expect(tx.liveAttendance.upsert).toHaveBeenCalledTimes(1);
});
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
