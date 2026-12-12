import { eventDutyImpact } from '../src/domain/ecosystem/event-duty-impact';
import type { OpsTask } from '../src/generated/prisma/client';

test('successive date changes show one row per existing duty without reopening or reassigning tasks', () => {
  const event = {
    id: 'event',
    startAt: new Date('2027-01-01T00:00:00Z'),
    endAt: new Date('2027-01-01T04:00:00Z'),
  };
  const tasks = [
    {
      id: 'task',
      source: 'SYSTEM',
      refType: 'MANUAL',
      refId: 'event:event:results',
      status: 'DONE',
      assigneeAdminId: 'staff',
      slaDueAt: new Date('2027-01-01T05:00:00Z'),
      version: 3,
    },
  ] as OpsTask[];
  expect(eventDutyImpact(event, tasks)).toHaveLength(5);
  expect(eventDutyImpact(event, tasks).find((r) => r.duty === 'results')).toMatchObject({
    deadlineChanged: false,
  });
  for (const hours of [1, 2]) {
    const moved = { ...event, endAt: new Date(+event.endAt + hours * 3600000) };
    expect(eventDutyImpact(moved, tasks).find((r) => r.duty === 'results')).toMatchObject({
      taskId: 'task',
      status: 'DONE',
      assigneeAdminId: 'staff',
      taskVersion: 3,
      deadlineChanged: true,
      currentDueAt: '2027-01-01T05:00:00.000Z',
    });
    expect(eventDutyImpact(moved, tasks).find((r) => r.duty === 'broadcast')).toMatchObject({
      taskId: null,
      status: 'NOT_CREATED',
      assigneeAdminId: null,
    });
  }
  expect(tasks[0].slaDueAt.toISOString()).toBe('2027-01-01T05:00:00.000Z');
});
