import type { Event, OpsTask } from '../../generated/prisma/client';

export const EVENT_DUTIES = [
  { key: 'broadcast', title: '直播与降级', offset: -3600000, anchor: 'start' },
  { key: 'registration', title: '报名与现场支持', offset: -3600000, anchor: 'start' },
  { key: 'moderation', title: '社区与未成年人安全', offset: 0, anchor: 'start' },
  { key: 'results', title: '成绩发布与问询', offset: 3600000, anchor: 'end' },
  { key: 'content', title: '48 小时内容包与参演卡', offset: 48 * 3600000, anchor: 'end' },
] as const;

/** One row per duty; preparation never duplicates or silently reopens a completed task. */
export function eventDutyImpact(event: Pick<Event, 'id' | 'startAt' | 'endAt'>, tasks: OpsTask[]) {
  return EVENT_DUTIES.map((duty) => {
    const task = tasks.find(
      (t) =>
        t.source === 'SYSTEM' &&
        t.refType === 'MANUAL' &&
        t.refId === `event:${event.id}:${duty.key}`,
    );
    const dueAt = new Date(+(duty.anchor === 'start' ? event.startAt : event.endAt) + duty.offset);
    return {
      duty: duty.key,
      title: duty.title,
      taskId: task?.id ?? null,
      taskVersion: task?.version ?? null,
      status: task?.status ?? 'NOT_CREATED',
      assigneeAdminId: task?.assigneeAdminId ?? null,
      currentDueAt: task?.slaDueAt.toISOString() ?? null,
      expectedDueAt: dueAt.toISOString(),
      deadlineChanged: !!task && +task.slaDueAt !== +dueAt,
    };
  });
}
