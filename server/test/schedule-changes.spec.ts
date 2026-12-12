import { EventScheduleChanges } from '../src/domain/events/schedule-changes';
import type { Event, EventScheduleItem } from '../src/generated/prisma/client';
import type { Principal } from '../src/domain/auth/sessions';

const event = { id: 'event', status: 'PUBLISHED', version: 8, timezone: 'Asia/Shanghai' } as Event;
const old: EventScheduleItem = {
  id: 'slot',
  eventId: event.id,
  createdAt: new Date('2026-02-01T00:00:00Z'),
  updatedAt: new Date('2026-02-01T00:00:00Z'),
  teamId: 'a',
  startAt: new Date('2026-03-02T04:00:00Z'),
  endAt: null,
  title: { en: 'Check-in' },
  description: null,
  sort: 0,
};
const next = { ...old, teamId: 'b', title: { en: 'Warmup' } };
const principal = { id: 'account', sessionId: 'session' } as Principal;
const entry = {
  id: 'registration',
  targetId: event.id,
  userId: principal.id,
  no: 'R1',
  status: 'CONFIRMED',
  teamName: 'Team A',
  teamId: 'a',
  submittedAt: new Date('2026-02-01T00:00:00Z'),
};
const change = {
  id: 'change',
  eventId: event.id,
  itemId: old.id,
  timezone: event.timezone,
  before: old,
  after: next,
  createdAt: new Date('2026-03-01T00:00:00Z'),
};
const receipt = {
  changeId: change.id,
  registrationId: entry.id,
  userId: principal.id,
  teamId: entry.teamId,
  change,
  acknowledgedAt: null,
  supersededAt: null,
  notifiedAt: null,
};
function fixture(currentEvent = event) {
  const tx = {
    $queryRaw: jest.fn(),
    user: {
      findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      findMany: jest.fn().mockResolvedValue([{ id: principal.id, locale: 'en' }]),
    },
    userSession: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ userId: principal.id, expiresAt: new Date(Date.now() + 60000) }),
    },
    locale: { findMany: jest.fn().mockResolvedValue([]) },
    registration: {
      findFirst: jest.fn().mockResolvedValue(entry),
      findMany: jest.fn().mockResolvedValue([entry]),
    },
    eventScheduleChange: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([{ ...change, receipts: [receipt] }]),
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue({ ...change, receipts: [receipt] }),
    },
    eventScheduleReceipt: {
      updateMany: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue([receipt]),
      findFirst: jest.fn().mockResolvedValue(receipt),
    },
  };
  const send = jest.fn().mockResolvedValue({ jobId: null });
  const service = new EventScheduleChanges(
    { client: { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } } as never,
    { row: jest.fn().mockResolvedValue(currentEvent) } as never,
    { send } as never,
    { write: jest.fn() } as never,
  );
  return { tx, service, send };
}
test('drafts, sorting and JSON key order do not generate new acknowledgements', async () => {
  const { tx, service } = fixture();
  await service.record(tx as never, { ...event, status: 'DRAFT' }, old, next);
  await service.record(
    tx as never,
    event,
    { ...old, title: { en: 'A', fr: 'B' } },
    { ...old, sort: 3, title: { fr: 'B', en: 'A' } },
  );
  expect(tx.eventScheduleChange.create).not.toHaveBeenCalled();
});
test('reassignment targets both linked teams and supersedes only overlapping receipts on this slot', async () => {
  const { tx, service } = fixture();
  await service.record(tx as never, event, old, next);
  const where = tx.registration.findMany.mock.calls[0][0].where;
  expect(where).toEqual({
    targetType: 'EVENT',
    targetId: event.id,
    status: { in: ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'] },
    teamId: { in: ['a', 'b'] },
  });
  expect(tx.eventScheduleReceipt.updateMany.mock.calls[0][0].where).toEqual({
    change: { itemId: old.id, eventId: event.id },
    supersededAt: null,
    registrationId: { in: [entry.id] },
  });
  expect(tx.eventScheduleReceipt.createMany.mock.calls[0][0].data[0]).toMatchObject({
    userId: entry.userId,
    teamId: entry.teamId,
    registrationId: entry.id,
  });
  const [view] = await service.mine(entry.no, principal.id, 'en');
  expect(view.before?.title).toBe('Check-in');
  expect(view.after).toBeNull();
});
test('shared additions and cancellations reach all active entries, including those without linked teams', async () => {
  const { tx, service } = fixture();
  const shared = { ...old, teamId: null };
  await service.record(tx as never, event, null, shared);
  await service.record(tx as never, event, shared, null);
  expect(tx.registration.findMany).toHaveBeenCalledTimes(2);
  for (const [query] of tx.registration.findMany.mock.calls)
    expect(query.where).not.toHaveProperty('teamId');
});
test('an unrelated account, reassigned team, cancelled registration or superseded change cannot acknowledge', async () => {
  const { tx, service } = fixture();
  const ack = () => service.acknowledge(entry.no, change.id, principal);
  tx.registration.findFirst.mockResolvedValueOnce(null);
  await expect(ack()).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(tx.registration.findFirst.mock.calls[0][0].where).toEqual({
    no: entry.no,
    userId: principal.id,
    targetType: 'EVENT',
  });
  tx.eventScheduleReceipt.findFirst.mockResolvedValueOnce({ ...receipt, teamId: 'another' });
  await expect(ack()).rejects.toMatchObject({ code: 'NOT_FOUND' });
  tx.registration.findFirst.mockResolvedValueOnce(entry).mockResolvedValueOnce(null);
  await expect(ack()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  tx.eventScheduleReceipt.findFirst.mockResolvedValueOnce({ ...receipt, supersededAt: new Date() });
  await expect(ack()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  expect(tx.eventScheduleReceipt.update).not.toHaveBeenCalled();
});
test('only the addressed receipt is acknowledged and replay preserves its original time', async () => {
  const { tx, service } = fixture();
  await service.acknowledge(entry.no, change.id, principal);
  tx.eventScheduleReceipt.findFirst.mockResolvedValueOnce({
    ...receipt,
    acknowledgedAt: new Date(),
  });
  await service.acknowledge(entry.no, change.id, principal);
  expect(tx.eventScheduleReceipt.update).toHaveBeenCalledTimes(1);
  expect(tx.eventScheduleReceipt.update.mock.calls[0][0]).toEqual({
    where: { changeId_registrationId: { registrationId: entry.id, changeId: change.id } },
    data: { acknowledgedAt: expect.any(Date) },
  });
});
test('archive keeps history but closes pending work on both sides and rejects writes', async () => {
  const { tx, service, send } = fixture({ ...event, status: 'ARCHIVED' });
  const [view] = await service.mine(entry.no, principal.id, 'en');
  expect(view).toMatchObject({ canAcknowledge: false, acknowledgedAt: null, supersededAt: null });
  const list = await service.list(event.id, { page: 1, pageSize: 10 }, 'en');
  expect(list.items[0].recipients[0]).toMatchObject({ no: entry.no, canAcknowledge: false });
  const error = { code: 'INVALID_STATE_TRANSITION' };
  await expect(service.acknowledge(entry.no, change.id, principal)).rejects.toMatchObject(error);
  await expect(
    service.notify(event.id, change.id, { adminId: 'admin', ip: '', ua: '' }),
  ).rejects.toMatchObject(error);
  expect(send).not.toHaveBeenCalled();
  expect(tx.eventScheduleReceipt.update).not.toHaveBeenCalled();
});
test('only current receipts are actionable, independently of inbox delivery', async () => {
  const { tx, service } = fixture();
  tx.eventScheduleReceipt.findMany.mockResolvedValueOnce([
    receipt,
    { ...receipt, notifiedAt: new Date() },
    { ...receipt, acknowledgedAt: new Date() },
    { ...receipt, supersededAt: new Date() },
    { ...receipt, teamId: 'other' },
    { ...receipt, change: { ...change, createdAt: new Date(0) } },
  ]);
  const views = await service.mine(entry.no, principal.id, 'en');
  expect(views.map((view) => view.canAcknowledge)).toEqual([true, true, false, false]);
});
test('inbox targets the registering account regardless of follows and never marks a disabled delivery as sent', async () => {
  const { tx, send, service } = fixture();
  const actor = { adminId: 'admin', ip: '', ua: '' };
  send.mockResolvedValueOnce(undefined);
  await expect(service.notify(event.id, change.id, actor)).resolves.toEqual({ sent: 0 });
  expect(tx.eventScheduleReceipt.updateMany).not.toHaveBeenCalled();
  await expect(service.notify(event.id, change.id, actor)).resolves.toEqual({ sent: 1 });
  expect(send).toHaveBeenCalledWith(
    'EVENT_SCHEDULE_CHANGED',
    'INBOX',
    principal.id,
    'en',
    expect.objectContaining({ title: 'Check-in', link: '/me/registrations/R1#schedule-changes' }),
    principal.id,
    undefined,
    tx,
  );
  expect(tx.eventScheduleChange.findFirst.mock.calls[0][0].include.receipts.where).toEqual({
    acknowledgedAt: null,
    notifiedAt: null,
    supersededAt: null,
  });
  expect(tx.eventScheduleReceipt.updateMany.mock.calls[0][0].data).toEqual({
    notifiedAt: expect.any(Date),
  });
});
