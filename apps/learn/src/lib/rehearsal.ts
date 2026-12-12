import type { ResponseData } from '@xmarching/api-types';

export type RehearsalBoard = ResponseData<'/api/v1/manage/teams/{id}/rehearsals', 'get'>;
export type Rehearsal = RehearsalBoard['sessions'][number];
export type Seat = Rehearsal['seats'][number];
export const intents = { YES: '能到', UNSURE: '待定', NO: '不能到' } as const;
export const positions = { READY: '已确认位置', HELP: '请老师核对' } as const;
export const actual = { PRESENT: '到场', ABSENT: '缺席', UNMARKED: '未点名' } as const;
export const timeText = (s: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(s));
export function beijingInput(s: string) {
  return new Date(new Date(s).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16);
}
export function counts(seats: Pick<Seat, 'confirmation' | 'intent' | 'attendance'>[]) {
  return {
    yes: seats.filter((s) => s.intent === 'YES').length,
    pending: seats.filter((s) => !s.intent || s.intent === 'UNSURE').length,
    no: seats.filter((s) => s.intent === 'NO').length,
    position: seats.filter((s) => s.confirmation !== 'READY').length,
    arrived: seats.filter((s) => s.attendance === 'PRESENT').length,
    absent: seats.filter((s) => s.attendance === 'ABSENT').length,
    unmarked: seats.filter((s) => !s.attendance).length,
  };
}

export type RehearsalFilter = 'all' | keyof ReturnType<typeof counts>;

/** Shared predicates keep the count and its drill-down roster identical. */
export function rehearsalRoster<
  T extends Pick<Seat, 'confirmation' | 'intent' | 'attendance' | 'sectionCode'>,
>(seats: readonly T[], filter: RehearsalFilter, section = ''): T[] {
  return seats.filter(
    (seat) =>
      (!section || seat.sectionCode === section) &&
      (filter === 'all' ||
        (filter === 'yes' && seat.intent === 'YES') ||
        (filter === 'pending' && (!seat.intent || seat.intent === 'UNSURE')) ||
        (filter === 'no' && seat.intent === 'NO') ||
        (filter === 'position' && seat.confirmation !== 'READY') ||
        (filter === 'arrived' && seat.attendance === 'PRESENT') ||
        (filter === 'absent' && seat.attendance === 'ABSENT') ||
        (filter === 'unmarked' && !seat.attendance)),
  );
}
