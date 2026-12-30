/**
 * 打卡与印章（10 号计划 WP1.10、09 §4.2）：按乐团、再按声部分区；没有乐团的个人按学习营或自学。
 * 看出勤率，不看连续天数；可以请假、补卡（补卡期限由乐团设置，默认 7 天）。
 * 日期一律按北京时间算，和后端的“今天”一致。
 */
import { collectPages } from './homework-pages';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, type ResponseData, type Schemas } from '@xmarching/api-types';
import { api, call, errorText, idempotencyKey, type Me } from './client';

export type CheckIn = ResponseData<'/api/v1/me/check-ins', 'get'>['items'][number];
export type Stamp = ResponseData<'/api/v1/me/stamps', 'get'>[number];
export type Wall = ResponseData<'/api/v1/check-in-walls', 'get'>;
export type Attendance = ResponseData<'/api/v1/teams/{id}/attendance', 'get'>;
export type LeaveRequest = ResponseData<'/api/v1/me/leave-requests', 'get'>['items'][number];
export type Membership = ResponseData<'/api/v1/me/team-members', 'get'>['items'][number];

const DAY = 86_400_000;

/** 北京时间的今天，YYYY-MM-DD */
export function beijingToday(now = Date.now()): string {
  return new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
}

/** 某天所在的这一周，周一到周日 */
export function weekOf(day: string): string[] {
  const base = Date.parse(`${day}T00:00:00Z`);
  const offset = (new Date(base).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) =>
    new Date(base + (i - offset) * DAY).toISOString().slice(0, 10),
  );
}

/** 两个日期相差几天（b − a） */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

const WEEKDAY = ['一', '二', '三', '四', '五', '六', '日'];
/** 11月28日 周六 */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 周${WEEKDAY[(d.getUTCDay() + 6) % 7]}`;
}
export function weekdayShort(day: string): string {
  return WEEKDAY[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];
}

export const METHOD_LABEL: Record<string, string> = {
  FOLLOW_ALONG: '跟练',
  VIDEO: '看课',
  AUDIO: '录音',
  LIVE: '直播签到',
  MANUAL: '自己打卡',
};

/** 打卡被拒时给人看的原因（后端 details.reason） */
export function checkInErrorText(error: unknown): string {
  const reason =
    error instanceof ApiError
      ? (error.details as { reason?: string; required?: number } | undefined)
      : undefined;
  switch (reason?.reason) {
    case 'CHECKIN_DATE_OUTSIDE_WINDOW':
      return '已经过了补卡期限。';
    case 'CHECKIN_THRESHOLD_NOT_MET':
      return `练习完成度要达到 ${reason.required ?? 80}% 才能打卡。`;
    case 'LESSON_PROGRESS_REQUIRED':
      return '要先在学堂里看完这节课。';
    case 'LIVE_ATTENDANCE_REQUIRED':
      return '直播课在直播间里签到。';
    default:
      return errorText(error);
  }
}

/** 已确认加入、还没毕业的乐团（打卡、请假都按乐团算） */
export const membershipPages = (signal: AbortSignal) =>
  collectPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/me/team-members', {
          params: { query: { page, pageSize: 100 } },
          signal,
        }),
      ),
    signal,
  );

export const campPages = (signal: AbortSignal) =>
  collectPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/me/camps', {
          params: { query: { page, pageSize: 100 } },
          signal,
        }),
      ),
    signal,
  );

export function useMemberships(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['my-teams', me?.id],
    queryFn: ({ signal }) => membershipPages(signal),
    enabled: Boolean(me),
    select: (data) =>
      data.items.filter(
        (m) =>
          m.status === 'CONFIRMED' &&
          !m.graduatedAt &&
          m.team &&
          ['MEMBER', 'SECTION_LEADER', 'LEADER'].includes(m.role),
      ),
  });
}

/** 我在某一天的打卡（一天可能有乐团、学习营、挑战几条） */
export function useDayCheckIns(me: Me | null | undefined, day: string) {
  return useQuery({
    queryKey: ['check-ins', day, me?.id],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/me/check-ins', {
              params: { query: { date: day, page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
    enabled: Boolean(me),
  });
}

/** 我最近的打卡，够算本周和补卡 */
export function useRecentCheckIns(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['check-ins', 'recent', me?.id],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/check-ins', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

export function useStamps(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['stamps', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/stamps')),
    enabled: Boolean(me),
  });
}

/** 打卡：成功后刷新今天、本周、打卡墙和印章册 */
export function useCheckIn(onDone: (checkIn: CheckIn) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CheckInBody) =>
      call(() =>
        api.POST('/api/v1/check-ins', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body,
        }),
      ),
    onSuccess: (checkIn) => {
      for (const key of ['check-ins', 'stamps', 'wall', 'attendance', 'homework', 'my-homework'])
        void queryClient.invalidateQueries({ queryKey: [key] });
      onDone(checkIn);
    },
  });
}
type CheckInBody = Schemas['CheckInInputDto'];

/** 我报名的学习营（个人学员按学习营打卡，09 §4.2） */
export function useMyCamps(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['my-camps', me?.id],
    queryFn: ({ signal }) => campPages(signal),
    enabled: Boolean(me),
    select: (data) => data.items.filter((c) => c.status === 'ENROLLED'),
  });
}

/** 打卡的范围：乐团（可以看出勤、请假）或学习营 */
export type Scope =
  | { type: 'TEAM'; id: string; name: string; membership: Membership }
  | { type: 'CAMP'; id: string; name: string };

export function checkInScope<T extends Pick<Scope, 'id' | 'type'>>(
  scopes: T[],
  picked: string | null,
) {
  return picked == null ? scopes[0] : scopes.find((s) => s.type + ':' + s.id === picked);
}

/** 某条打卡是不是这个范围的 */
export function inScope(checkIn: CheckIn, scope: Scope | undefined): boolean {
  if (!scope) return !checkIn.teamId && (!checkIn.campId || checkIn.campId === 'SELF_STUDY');
  return scope.type === 'TEAM' ? checkIn.teamId === scope.id : checkIn.campId === scope.id;
}

/** 入团那天（北京时间）：之前的训练日不算缺勤，也不能补卡 */
export function joinedDay(membership: Membership): string {
  return beijingToday(+new Date(membership.createdAt));
}
