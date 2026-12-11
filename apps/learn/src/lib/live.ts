/**
 * 学堂直播（09 §4.2、WP2.9 / FR-56）：直播课表与场次详情。
 * 时间一律按北京时间（Asia/Shanghai）展示。服务端入场票据有 MOCK 与 TRTC 两种结构，
 * 但学堂还没有接入任何音视频 SDK，见 LIVE_AV_ENABLED。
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

/**
 * 学堂能不能收发音视频。现在没有接入 TRTC 等 SDK，所以是 false：无论服务端票据是 MOCK 还是 TRTC，
 * 直播间都按“同步课堂（无音视频）”显示，不出现“实时音视频”、举手连麦/上麦和老师端连麦控场；
 * 签到、弹幕、随堂测、同步课件照常。将来接入音视频时只改这一处，并补上推拉流实现（B11）。
 */
export const LIVE_AV_ENABLED: boolean = false;

/** 直播间里的通道名称 */
export function liveModeLabel(
  provider: LiveJoin['provider'],
  avEnabled: boolean = LIVE_AV_ENABLED,
): string {
  if (!avEnabled) return '同步课堂（无音视频）';
  return provider === 'MOCK' ? '演练互动通道' : '实时音视频';
}

const ROLE_TEXT: Record<LiveJoin['role'], string> = {
  HOST: '主讲',
  ASSISTANT: '助教',
  GUEST: '连麦学员',
  VIEWER: '听课学员',
};

/** 入场身份。没有音视频就没有连麦，连麦嘉宾也按听课学员显示 */
export function liveRoleLabel(
  role: LiveJoin['role'],
  avEnabled: boolean = LIVE_AV_ENABLED,
): string {
  return !avEnabled && role === 'GUEST' ? ROLE_TEXT.VIEWER : ROLE_TEXT[role];
}

export const MIC_LABEL: Record<LiveAttendance['micStatus'], string> = {
  OFF: '未连麦',
  REQUESTED: '举手申请中',
  INVITED: '已获邀上麦',
  ON: '连麦中',
  REMOVED: '已移出',
};

/** 成员状态里的连麦一栏：没有音视频时只说“已移出”，其余不提连麦；返回 null 表示不显示 */
export function micStatusText(
  status: LiveAttendance['micStatus'],
  avEnabled: boolean = LIVE_AV_ENABLED,
): string | null {
  if (status === 'REMOVED') return MIC_LABEL.REMOVED;
  return avEnabled ? MIC_LABEL[status] : null;
}

/** 服务端查不到账号或账号已停用时给的名字（FR-60），这时只说身份 */
const DISABLED_NAME = '已停用用户';

/** 主讲老师的显示名（FR-60）；账号已停用时返回 null，界面上就不点名 */
export function liveHostName(session: Pick<LiveSession, 'host'>): string | null {
  return session.host.name === DISABLED_NAME ? null : session.host.name;
}

/**
 * 谁在审弹幕（B11、FR-60）：主讲和本场助教的显示名，由服务端按学校名单的口径给（未成年人打码）。
 * 助教超过两位时只列前两位再说人数，免得一行太长；同一个人只算一次。
 */
export function liveReviewers(session: Pick<LiveSession, 'host' | 'assistants'>): string {
  const hostName = liveHostName(session);
  const host = hostName ? `主讲${hostName}` : '主讲老师';
  const seen = new Set([session.host.userId]);
  const names = session.assistants.flatMap((a) => {
    if (seen.has(a.userId) || a.name === DISABLED_NAME) return [];
    seen.add(a.userId);
    return [a.name];
  });
  if (!names.length) return host;
  if (names.length <= 2) return `${host}和助教${names.join('、')}`;
  return `${host}和${names.slice(0, 2).join('、')}等 ${names.length} 位助教`;
}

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
