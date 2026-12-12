import { TeamRehearsals } from '../src/domain/ecosystem/rehearsals';
import type { SchoolAccess } from '../src/domain/ecosystem/school-access';

function fixture() {
  const startsAt = new Date(Date.now() + 86400000);
  const session = {
    id: 'session',
    teamId: 'team',
    title: '节目',
    edition: '一版',
    version: 1,
    venue: '操场',
    startsAt,
    showId: null,
    cancelled: false,
  };
  const members = ['a', 'b', 'c'].map((id) => ({ id, userId: 'user-' + id, sectionCode: 'BRASS' }));
  const seats = members.map((member, index) => ({
    memberId: member.id,
    userId: member.userId,
    rehearsalId: session.id,
    position: String(index),
    confirmation: 'READY',
    intent: 'YES',
    attendance: null,
    version: 1,
    previous: null,
  }));
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    teamMember: { findMany: jest.fn().mockResolvedValue(members) },
    user: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          members.map((m) => ({ id: m.userId, nickname: m.id, isMinor: false, birthDate: null })),
        ),
    },
    teamRehearsal: {
      findFirst: jest.fn().mockResolvedValue(session),
      findMany: jest.fn().mockResolvedValueOnce([session]).mockResolvedValueOnce([]),
      update: jest.fn().mockResolvedValue(session),
    },
    rehearsalSeat: {
      findMany: jest.fn().mockResolvedValue(seats),
      update: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    notification: { createMany: jest.fn() },
  };
  const access = {
    run: (_p: unknown, fn: (value: typeof tx) => unknown) => fn(tx),
    teamPermission: jest.fn(),
    log: jest.fn(),
  };
  return {
    service: new TeamRehearsals(access as unknown as SchoolAccess),
    access,
    tx,
    seats,
    session,
    members,
  };
}

test('只读指挥名单剔除离团者和成员编号已换账号的旧席位，不复制作业或文件', async () => {
  const { service, tx, seats } = fixture();
  tx.rehearsalSeat.findMany.mockResolvedValue([
    ...seats.slice(0, 1),
    { ...seats[1], userId: 'old-account' },
    { ...seats[2], memberId: 'departed' },
  ]);
  const board = await service.board({ id: 'teacher', typ: 'user' } as never, 'team', true);
  expect(board.sessions[0].seats.map((s) => s.memberId)).toEqual(['a']);
  expect(board.sessions[0].seats[0]).not.toHaveProperty('userId');
  expect(board.sessions[0].seats[0]).not.toHaveProperty('feedback');
  expect(board.sessions[0].seats[0]).not.toHaveProperty('fileId');
  expect(tx.rehearsalSeat.update).not.toHaveBeenCalled();
  expect(tx.teamRehearsal.update).not.toHaveBeenCalled();
});

test('同节目换版只重置改位置的两人，保留第三人的确认与所有出席意向', async () => {
  const { service, tx, seats, session } = fixture();
  await service.plan(
    { id: 'teacher', typ: 'user' } as never,
    'team',
    {
      ...session,
      startsAt: session.startsAt.toISOString(),
      showId: undefined,
      edition: '二版',
      seats: seats.map((seat, index) => ({
        memberId: seat.memberId,
        position: index < 2 ? 'new-' + index : seat.position,
      })),
    },
    {} as never,
  );
  expect(tx.rehearsalSeat.update).toHaveBeenCalledTimes(2);
  for (const [input] of tx.rehearsalSeat.update.mock.calls) {
    expect(input.data.confirmation).toBeNull();
    expect(input.data).not.toHaveProperty('intent');
    expect(input.data).not.toHaveProperty('attendance');
    expect(input.where.rehearsalId_memberId.memberId).not.toBe('c');
  }
});

test('失去管理资格时不能读取名单或写入排练', async () => {
  const { service, access, tx } = fixture();
  access.teamPermission.mockRejectedValue(new Error('revoked') as never);
  await expect(
    service.board({ id: 'teacher', typ: 'user' } as never, 'team', true),
  ).rejects.toThrow('revoked');
  expect(tx.teamMember.findMany).not.toHaveBeenCalled();
  expect(tx.teamRehearsal.update).not.toHaveBeenCalled();
});
