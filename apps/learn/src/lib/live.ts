/**
 * 学堂直播（09 §4.2、WP2.9 / FR-56）：直播课表与场次详情。
 * 时间一律按北京时间（Asia/Shanghai）展示；实时通道当前支持 MOCK 与 TRTC 两种结构。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call, type Me } from './client';

export type LiveSession = ResponseData<'/api/v1/live/{id}', 'get'>;
export type LiveJoin = ResponseData<'/api/v1/live/{id}/join', 'post'>;
export type LiveAttendance = ResponseData<'/api/v1/live/{id}/attendance', 'get'>['items'][number];
export type LiveMessage = ResponseData<'/api/v1/live/{id}/messages', 'get'>['items'][number];
export type LiveSummary = ResponseData<'/api/v1/live/{id}/summary', 'get'>;

export const LIVE_STATUS: Record<LiveSession['status'], { label: string; tone: string }> = {
  LIVE: { label: '正在直播', tone: 'var(--color-zhu)' },
  SCHEDULED: { label: '即将开始', tone: 'var(--color-teng-deep)' },
  REPLAY_READY: { label: '回放可看', tone: 'var(--color-lv)' },
  ENDED: { label: '已结束', tone: 'var(--color-muted)' },
  CANCELLED: { label: '已取消', tone: 'var(--color-faint)' },
};

export const SCOPE_LABEL: Record<LiveSession['audienceScope']['scopeType'], string> = {
  PLATFORM: '全站公开',
  SCHOOL: '校内直播',
  TEAM: '乐团专场',
  CAMP: '学习营直播',
};

const DATE_TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Shanghai',
});

const CLOCK = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Shanghai',
});

const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' });

/** 直播时段（北京时间）：同一天写成“11月30日 19:00–20:00” */
export function liveWindow(startAt: string, endAt: string): string {
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (DAY_KEY.format(start) === DAY_KEY.format(end)) {
    return `${DATE_TIME.format(start)}–${CLOCK.format(end)}`;
  }
  return `${DATE_TIME.format(start)} – ${DATE_TIME.format(end)}`;
}

export function isLiveStaff(session: LiveSession, me: Me | null | undefined): boolean {
  if (!me) return false;
  return session.hostUserId === me.id || session.assistantIds.includes(me.id);
}

export function useLiveList(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['live-sessions'],
    queryFn: () => call(() => api.GET('/api/v1/live', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

export function useLiveSession(id: string, me: Me | null | undefined, poll = false) {
  return useQuery({
    queryKey: ['live-session', id],
    queryFn: () => call(() => api.GET('/api/v1/live/{id}', { params: { path: { id } } })),
    enabled: Boolean(me && id),
    refetchInterval: poll ? 8000 : false,
  });
}
