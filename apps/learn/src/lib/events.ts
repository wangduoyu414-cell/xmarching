/**
 * 学堂的“赛事”格（FR-52，09 §4.6）：我所在或管理的乐团报名的赛事、下一个截止时间和赛季清单。
 * 清单的日期是北京日历日期（YYYY-MM-DD），直接显示，不按浏览器时区换算。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call, type Me } from './client';

export type MyEvent = ResponseData<'/api/v1/me/events', 'get'>['items'][number];
export type Checklist = ResponseData<'/api/v1/teams/{id}/checklists/{checklistId}', 'get'>;
export type ChecklistItem = Checklist['items'][number];

export function useMyEvents(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['my-events'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/events', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

export function useChecklist(teamId: string, checklistId: string | undefined) {
  return useQuery({
    queryKey: ['checklist', teamId, checklistId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/checklists/{checklistId}', {
          params: { path: { id: teamId, checklistId: checklistId! } },
        }),
      ),
    enabled: Boolean(checklistId),
  });
}

/** 报名状态：文字和颜色 */
export const REG_STATUS: Record<string, { label: string; tone: string }> = {
  SUBMITTED: { label: '已提交，等审核', tone: 'var(--color-navy)' },
  AWAITING_PAYMENT: { label: '待付款', tone: 'var(--color-teng-deep)' },
  CONFIRMED: { label: '报名成功', tone: 'var(--color-lv)' },
  REJECTED: { label: '未通过', tone: 'var(--color-zhu)' },
  CANCELLED: { label: '已取消', tone: 'var(--color-faint)' },
  REFUNDED: { label: '已退款', tone: 'var(--color-faint)' },
};

/** 某个时区里的年月日时分 */
function parts(iso: string, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    time: `${p.hour}:${p.minute}`,
  };
}

/** 赛事日期：按赛事所在时区，写成“12月20日–22日”“12月30日–1月2日” */
export function eventDates(e: Pick<MyEvent, 'startAt' | 'endAt' | 'timezone'>): string {
  const tz = e.timezone || 'Asia/Shanghai';
  const a = parts(e.startAt, tz);
  const b = parts(e.endAt, tz);
  const start = `${a.m}月${a.d}日`;
  if (a.y === b.y && a.m === b.m && a.d === b.d) return start;
  if (a.y === b.y && a.m === b.m) return `${start}–${b.d}日`;
  return `${start}–${b.m}月${b.d}日`;
}

/** 截止时间（北京时间）：“12月2日 18:00” */
export function deadlineText(iso: string): string {
  const p = parts(iso, 'Asia/Shanghai');
  return `${p.m}月${p.d}日 ${p.time}`;
}

/** 还有几天（向上取整，过了算负数）；恰好在同一天返回 0，不返回 -0 */
export function daysFrom(iso: string, now = Date.now()): number {
  const days = Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
  return days === 0 ? 0 : days;
}

/** 北京日历日期 YYYY-MM-DD → “12月5日”，以及离今天（北京）还有几天 */
export function calendarLabel(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(m)}月${Number(d)}日`;
}
export function calendarDaysLeft(day: string, now = new Date()): number {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(now);
  return Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}
