/**
 * 学堂直播（09 §4.2、WP2.9 / FR-56）：直播课表与场次详情。
 * 时间一律按北京时间（Asia/Shanghai）展示。课件课堂用 OFF 入场回执，音视频票据有 MOCK 与 TRTC 两种结构，
 * 音视频适配层默认关闭，见 LIVE_AV_ENABLED。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData, Schemas } from '@xmarching/api-types';
import { api, call, DISABLED_NAME, type Me } from './client';
import { beijingInputToIso, type ManagedMember, type ScopeRole } from './teach';

export type LiveSession = ResponseData<'/api/v1/live/{id}', 'get'>;
export type LiveJoin = ResponseData<'/api/v1/live/{id}/join', 'post'>;
export type LiveAttendance = ResponseData<'/api/v1/live/{id}/attendance', 'get'>['items'][number];
export type LiveMessage = ResponseData<'/api/v1/live/{id}/messages', 'get'>['items'][number];
export type LiveSummary = ResponseData<'/api/v1/live/{id}/summary', 'get'>;

export const liveFilters = [
  { key: 'ALL', label: '全部' },
  { key: 'LIVE', label: '正在直播' },
  { key: 'SCHEDULED', label: '即将开始' },
  { key: 'REPLAY_READY', label: '可看回放' },
  { key: 'MISSED', label: '过期未开播' },
] as const;

export type LiveFilter = (typeof liveFilters)[number]['key'];
export function liveFilter(value: string | null): LiveFilter {
  return liveFilters.find((f) => f.key === value)?.key ?? 'ALL';
}

export function liveFilterQuery(filter: LiveFilter) {
  return filter === 'ALL' ? '' : '?filter=' + filter;
}

export function nextHeartbeatDelay(
  attendance: LiveJoin['attendance'],
  required: number | undefined,
  intervalSeconds: number,
) {
  const left =
    required && attendance && !attendance.checkedIn ? required - attendance.presentSeconds : 0;
  return 1000 * (left > 0 ? Math.min(intervalSeconds, left) : intervalSeconds);
}

export const LIVE_STATUS: Record<LiveSession['status'], { label: string; tone: string }> = {
  LIVE: { label: '正在直播', tone: 'var(--color-zhu)' },
  SCHEDULED: { label: '即将开始', tone: 'var(--color-teng-text)' },
  MISSED: { label: '已过期未开播', tone: 'var(--color-muted)' },
  REPLAY_READY: { label: '回放可看', tone: 'var(--color-lv)' },
  ENDED: { label: '已结束', tone: 'var(--color-muted)' },
  CANCELLED: { label: '已取消', tone: 'var(--color-faint)' },
};

/**
 * 音视频仍保持关闭，只有受控验收通过后才能启用：无论服务端票据是 MOCK 还是 TRTC，
 * 直播间都按“同步课堂（无音视频）”显示，不出现“实时音视频”、举手连麦/上麦和老师端连麦控场；
 * 签到、弹幕、随堂测、同步课件照常。TRTC 按需加载适配器不代表已完成真实音视频验收。
 */
export const LIVE_AV_ENABLED: boolean = false;

/** 直播间里的通道名称 */
export function liveModeLabel(
  provider: LiveJoin['provider'],
  avEnabled: boolean = LIVE_AV_ENABLED,
): string {
  if (!avEnabled || provider === 'OFF') return '同步课堂（无音视频）';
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

/** 直播间里“已记在线多久”：服务端按秒记，给学员看分和秒 */
export function onlineText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
  return m > 0 ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
}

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
  return (
    session.canManage ?? (session.hostUserId === me.id || session.assistantIds.includes(me.id))
  );
}

export function nextLiveRefresh(items: Pick<LiveSession, 'status' | 'endAt'>[], now: number) {
  const pending = items
    .filter((s) => s.status === 'SCHEDULED')
    .map((s) => Date.parse(s.endAt))
    .filter(Number.isFinite);
  if (!pending.length) return false;
  return Math.max(10000, Math.min(86400000, Math.min(...pending) - now + 500));
}

export function useLiveList(me: Me | null | undefined) {
  return useQuery({
    queryKey: ['live-sessions'],
    refetchInterval: (query) => nextLiveRefresh(query.state.data?.items ?? [], Date.now()),
    queryFn: () => call(() => api.GET('/api/v1/live', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

export function useLiveSession(id: string, me: Me | null | undefined, poll = false) {
  return useQuery({
    queryKey: ['live-session', id],
    queryFn: () => call(() => api.GET('/api/v1/live/{id}', { params: { path: { id } } })),
    enabled: Boolean(me && id),
    refetchInterval: (query) => {
      if (!poll) return false;
      const current = query.state.data;
      if (!current || current.status === 'LIVE') return 8000;
      if (current.status !== 'SCHEDULED') return false;
      return Math.min(300000, Math.max(8000, Date.parse(current.startAt) - Date.now()));
    },
  });
}

// ---------------------------------------------------------------------------
// B17：老师在学堂排直播、指定助教。规则以服务端 `live.ts` 的 save() 为准：
// 排的人必须自己主讲，并且能管这个乐团（管理员、教练）或学习营（负责人），未成年账号不行；
// 助教去重、不含主讲、最多 10 位，必须是本范围里的成年成员；结束晚于开始、晚于现在，一场最长 24 小时。

export type LiveSessionInput = Schemas['LiveSessionInputDto'];
export type LiveSessionPatch = Schemas['LiveSessionPatchDto'];

/** 排直播的范围：工作台里选中的乐团或学习营 */
export type LiveScope = { type: 'TEAM' | 'CAMP'; id: string };

export const LIVE_MAX_MINUTES = 24 * 60;
export const LIVE_MAX_ASSISTANTS = 10;
/** 表单里的“时长”快捷键（分钟） */
export const LIVE_DURATIONS = [45, 60, 90, 120] as const;

/** 能不能在这个范围排直播。声部长能进工作台，但服务端不让排直播 */
export function canScheduleLive(
  roles: Pick<ScopeRole, 'scopeType' | 'scopeId' | 'role'>[],
  scope: LiveScope,
  me: Pick<Me, 'isMinor'> | null | undefined,
): boolean {
  if (!me || me.isMinor) return false;
  return roles.some((r) =>
    scope.type === 'TEAM'
      ? r.scopeType === 'TEAM' &&
        r.scopeId === scope.id &&
        (r.role === 'TEAM_ADMIN' || r.role === 'TEAM_COACH')
      : r.scopeType === 'CAMP' && r.scopeId === scope.id && r.role === 'CAMP_HEAD',
  );
}

const BEIJING_MS = 8 * 3_600_000;
/** 只认 datetime-local 的完整格式；空串之类交给 Date.parse 会被宽松解析成怪数字 */
const INPUT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const inputMs = (value: string) => (INPUT_RE.test(value) ? Date.parse(`${value}:00Z`) : NaN);

/** 带时区的时间转成北京时间的 datetime-local 值（YYYY-MM-DDTHH:mm）；不合法时给空串 */
export function isoToBeijingInput(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + BEIJING_MS).toISOString().slice(0, 16) : '';
}

/** datetime-local 值往后推几分钟，与本机时区无关；不合法时给空串 */
export function addMinutesInput(value: string, minutes: number): string {
  const ms = inputMs(value);
  return Number.isFinite(ms) ? new Date(ms + minutes * 60_000).toISOString().slice(0, 16) : '';
}

/** 两个 datetime-local 值相差几分钟；有一个不合法时为 null */
export function inputMinutes(start: string, end: string): number | null {
  const a = inputMs(start);
  const b = inputMs(end);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 60_000) : null;
}

export type LiveForm = {
  title: string;
  /** 北京时间，datetime-local 格式 */
  start: string;
  end: string;
  /** 空串表示不绑定课程 */
  courseId: string;
  assistantIds: string[];
  allowBulletComments: boolean;
};

/** 新排一场的默认值：明天 19:00 开始，1 小时，允许弹幕 */
export function liveFormDefaults(now: number = Date.now()): LiveForm {
  const day = new Date(now + BEIJING_MS + 86_400_000).toISOString().slice(0, 10);
  const start = `${day}T19:00`;
  return {
    title: '',
    start,
    end: addMinutesInput(start, 60),
    courseId: '',
    assistantIds: [],
    allowBulletComments: true,
  };
}

export function liveFormFromSession(
  session: Pick<
    LiveSession,
    'title' | 'startAt' | 'endAt' | 'courseId' | 'assistantIds' | 'allowBulletComments'
  >,
): LiveForm {
  return {
    title: session.title,
    start: isoToBeijingInput(session.startAt),
    end: isoToBeijingInput(session.endAt),
    courseId: session.courseId ?? '',
    assistantIds: [...new Set(session.assistantIds)],
    allowBulletComments: session.allowBulletComments,
  };
}

export type LiveFormErrors = Partial<Record<'title' | 'time' | 'assistants', string>>;

/** 前端先拦一遍，说清楚哪里不对；最终以服务端为准 */
export function liveFormErrors(form: LiveForm, now: number = Date.now()): LiveFormErrors {
  const errors: LiveFormErrors = {};
  const title = form.title.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!title) errors.title = '写个标题，学员在直播课表里靠它认出这一场。';
  else if (title.length > 200) errors.title = '标题最多 200 个字。';

  const minutes = inputMinutes(form.start, form.end);
  if (minutes === null) errors.time = '开始和结束时间都要填。';
  else if (minutes <= 0) errors.time = '结束时间要晚于开始时间。';
  else if (minutes > LIVE_MAX_MINUTES) errors.time = '一场直播最长 24 小时，太长的分成几场排。';
  else if (inputMs(form.end) - BEIJING_MS <= now) errors.time = '结束时间已经过了，改到以后。';

  const assistants = new Set(form.assistantIds).size;
  if (assistants > LIVE_MAX_ASSISTANTS)
    errors.assistants = `助教最多 ${LIVE_MAX_ASSISTANTS} 位，现在选了 ${assistants} 位。`;
  return errors;
}

function assistantIdsFor(ids: string[], hostUserId: string): string[] {
  return [...new Set(ids)].filter((id) => id && id !== hostUserId);
}

/** 新排一场：自己主讲；连麦只能邀请（B11，学堂还没有音视频），回放不许下载 */
export function liveCreateBody(
  form: LiveForm,
  scope: LiveScope,
  hostUserId: string,
): LiveSessionInput {
  return {
    title: form.title.trim(),
    hostUserId,
    assistantIds: assistantIdsFor(form.assistantIds, hostUserId),
    audienceScope: { scopeType: scope.type, scopeId: scope.id },
    startAt: beijingInputToIso(form.start),
    endAt: beijingInputToIso(form.end),
    allowBulletComments: form.allowBulletComments,
    inviteOnlyMic: true,
    replayDownload: false,
    ...(form.courseId ? { courseId: form.courseId } : {}),
  };
}

/** 修改：只发表单里能改的几项和 version，连麦、回放下载等后台设过的不动；课程传空串即解除绑定 */
export function livePatchBody(
  form: LiveForm,
  session: Pick<LiveSession, 'version' | 'hostUserId'>,
): LiveSessionPatch {
  return {
    version: session.version,
    title: form.title.trim(),
    assistantIds: assistantIdsFor(form.assistantIds, session.hostUserId),
    startAt: beijingInputToIso(form.start),
    endAt: beijingInputToIso(form.end),
    allowBulletComments: form.allowBulletComments,
    courseId: form.courseId,
  };
}

/** 工作台“直播”标签：只看这个乐团或学习营的场次，分成正在直播、即将开始、已结束或取消（最近 5 场） */
export function scopeLiveSessions<
  T extends Pick<LiveSession, 'audienceScope' | 'status' | 'startAt'>,
>(items: T[], scope: LiveScope): { live: T[]; upcoming: T[]; missed: T[]; past: T[] } {
  const mine = items.filter(
    (s) => s.audienceScope.scopeType === scope.type && s.audienceScope.scopeId === scope.id,
  );
  const byStart = (a: T, b: T) => Date.parse(a.startAt) - Date.parse(b.startAt);
  return {
    live: mine.filter((s) => s.status === 'LIVE').sort(byStart),
    upcoming: mine.filter((s) => s.status === 'SCHEDULED').sort(byStart),
    missed: mine.filter((s) => s.status === 'MISSED').sort((a, b) => byStart(b, a)),
    past: mine
      .filter((s) => s.status !== 'LIVE' && s.status !== 'SCHEDULED' && s.status !== 'MISSED')
      .sort((a, b) => byStart(b, a))
      .slice(0, 5),
  };
}

export type LiveCandidate = { userId: string; name: string; note: string };

/** 能当助教的人：本团已确认的老师、教练、团长、工作人员（服务端还会挡掉未成年账号） */
const ASSISTANT_ROLE: Partial<Record<ManagedMember['role'], string>> = {
  TEACHER: '老师',
  COACH: '教练',
  LEADER: '团长',
  STAFF: '工作人员',
};
const ROLE_RANK = Object.keys(ASSISTANT_ROLE);

/**
 * 助教候选：按老师、教练、团长、工作人员排，同一个人只出现一次，不含主讲自己。
 * 编辑时已经是助教、但不在名单里的人（比如运营在后台加的）也保留，免得一保存就被悄悄去掉。
 */
export function assistantCandidates(
  members: Pick<ManagedMember, 'userId' | 'nickname' | 'role' | 'status'>[],
  hostUserId: string,
  current: { userId: string; name: string }[] = [],
): LiveCandidate[] {
  const out = new Map<string, LiveCandidate & { rank: number }>();
  for (const m of members) {
    const note = ASSISTANT_ROLE[m.role];
    if (!note || !m.userId || m.userId === hostUserId || m.status !== 'CONFIRMED') continue;
    const rank = ROLE_RANK.indexOf(m.role);
    const old = out.get(m.userId);
    if (!old || rank < old.rank)
      out.set(m.userId, { userId: m.userId, name: m.nickname || '未填名字', note, rank });
  }
  for (const p of current)
    if (p.userId !== hostUserId && !out.has(p.userId))
      out.set(p.userId, { ...p, note: '现任助教', rank: ROLE_RANK.length });
  return [...out.values()].sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...c }) => c);
}

/**
 * 工作台直播标签用：服务端只取这个乐团或学习营的场次（FR-62），最近 100 场
 * （按开始时间倒序，未开始的排在最前）。
 */
export function useLiveSchedule(me: Me | null | undefined, scope: LiveScope) {
  return useQuery({
    queryKey: ['live-sessions', 'scope', scope.type, scope.id],
    refetchInterval: (query) => nextLiveRefresh(query.state.data?.items ?? [], Date.now()),
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/live', {
          params: { query: { scopeType: scope.type, scopeId: scope.id, pageSize: 100 } },
        }),
      ),
    enabled: Boolean(me),
  });
}

/** 能绑定的课程：服务端只认本人是授课老师的课，先查自己的人物页拿到老师档案 */
export function useTeacherCourses(me: Me | null | undefined) {
  const person = useQuery({
    queryKey: ['me-person'],
    queryFn: () => call(() => api.GET('/api/v1/me/person')),
    enabled: Boolean(me),
    retry: false,
  });
  const expertId = person.data?.expertId;
  const courses = useQuery({
    queryKey: ['courses', 'teacher', expertId],
    queryFn: async () =>
      (
        await call(() =>
          api.GET('/api/v1/courses', {
            params: { query: { teacherId: expertId!, pageSize: 100 } },
          }),
        )
      ).items,
    enabled: Boolean(expertId),
  });
  return {
    loading: person.isLoading || courses.isLoading,
    items: expertId ? (courses.data ?? []) : [],
  };
}
