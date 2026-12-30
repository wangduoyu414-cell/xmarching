/**
 * 教师工作台（10 号计划 WP2.14、09 §2.1）：老师按自己管理的范围工作。
 * 范围来自 GET /me/scopes（范围角色），乐团和学习营分开；学校与乐团的成员管理在 /manage。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call, errorText, type Me } from './client';

export type ScopeRole = ResponseData<'/api/v1/me/scopes', 'get'>[number];
export type TeamAttendance = ResponseData<'/api/v1/teams/{id}/attendance', 'get'>;
export type ManagedMember = ResponseData<
  '/api/v1/manage/teams/{id}/members',
  'get'
>['items'][number];
export type ManagedHomework = ResponseData<'/api/v1/manage/homework', 'get'>['items'][number];
export type ManagedSubmission = ResponseData<
  '/api/v1/manage/homework-submissions',
  'get'
>['items'][number];

export const ROLE_LABEL: Record<ScopeRole['role'], string> = {
  REGION_ADMIN: '区域负责人',
  SCHOOL_ADMIN: '学校管理员',
  TEAM_ADMIN: '乐团管理员',
  TEAM_COACH: '教练',
  SECTION_LEADER: '声部长',
  CHANNEL_ADMIN: '频道管理员',
  MODERATOR: '版主',
  ORG_ADMIN: '机构管理员',
  ORG_STAFF: '机构成员',
  CAMP_HEAD: '营负责人',
};

/** 工作台里能切换的范围：我带的乐团、我负责的学习营 */
export type WorkScope = {
  type: 'TEAM' | 'CAMP';
  id: string;
  name: string;
  role: ScopeRole['role'];
};

const TEAM_ROLES: ScopeRole['role'][] = ['TEAM_ADMIN', 'TEAM_COACH', 'SECTION_LEADER'];

/** 教师工作台的标签；“出勤与作业”（daily）是默认 */
export const TEACH_TAB_KEYS = ['daily', 'live', 'reports', 'graduation', 'handoffs'] as const;
export type TeachTab = (typeof TEACH_TAB_KEYS)[number];

/** 地址栏里的 tab 参数：认不出来的一律回到默认标签 */
export function parseTeachTab(value: string | null | undefined): TeachTab {
  return TEACH_TAB_KEYS.find((k) => k === value) ?? 'daily';
}

/**
 * 工作台当前状态写进地址栏（B12）：`?team=ID` 或 `?camp=ID`，不是默认标签时再加 `&tab=`。
 * 刷新、分享链接后还在同一个乐团、同一个标签。
 */
export function teachQuery(scope: Pick<WorkScope, 'type' | 'id'>, tab: TeachTab): string {
  const q = new URLSearchParams();
  q.set(scope.type === 'CAMP' ? 'camp' : 'team', scope.id);
  if (tab !== 'daily') q.set('tab', tab);
  return `?${q.toString()}`;
}

export function useScopes(me: Me | null | undefined, mode?: 'teaching') {
  return useQuery({
    queryKey: ['my-scopes', me?.id],
    queryFn: ({ signal }) => call(() => api.GET('/api/v1/me/scopes', { signal })),
    ...(mode === 'teaching'
      ? {
          refetchOnMount: 'always' as const,
          refetchOnWindowFocus: 'always' as const,
        }
      : {}),
    enabled: Boolean(me),
    // A session change can happen while a shared /me/scopes request is in flight.
    select: (rows) =>
      rows.filter((r) => r.status === 'ACTIVE' && (mode !== 'teaching' || r.userId === me?.id)),
  });
}

/** Explicit or previously selected targets never fall back to another team after revocation. */
export function teachingScope(scopes: WorkScope[], picked: string | null) {
  return picked === null ? undefined : scopes.find((s) => `${s.type}:${s.id}` === picked);
}

/** Empty, repeated or conflicting deep-link targets also require an explicit reselection. */
export type TeachingParams = { team?: string | string[]; camp?: string | string[] };
export function teachingTarget(input: TeachingParams) {
  const { team, camp } = input;
  if (team === undefined && camp === undefined) return undefined;
  if (team !== undefined && camp !== undefined) return 'INVALID';
  const target = team ?? camp;
  if (typeof target !== 'string' || !target.trim()) return 'INVALID';
  return `${team !== undefined ? 'TEAM' : 'CAMP'}:${target}`;
}

/** Native history updates outlive the form when the account changes. Read the current URL on mount. */
export function teachingTargetFromQuery(query: Pick<URLSearchParams, 'getAll'>) {
  const value = (key: string) => {
    const values = query.getAll(key);
    return values.length > 1 ? values : values[0];
  };
  return teachingTarget({ team: value('team'), camp: value('camp') }) ?? null;
}

export function teachingLiveTarget(query: Pick<URLSearchParams, 'getAll'>) {
  const tabs = query.getAll('tab');
  const sessions = query.getAll('live');
  if (tabs.length !== 1 || tabs[0] !== 'live' || sessions.length !== 1) return undefined;
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(sessions[0]) ? sessions[0] : undefined;
}

export class TeachingAccountChanged extends Error {}

export function teachingError(error: unknown) {
  return error instanceof TeachingAccountChanged ? error.message : errorText(error);
}

export async function requireTeachingAccount(userId: string) {
  const current = await call(() => api.GET('/api/v1/me', { cache: 'no-store' }));
  if (current.id !== userId)
    throw new TeachingAccountChanged('登录账号已变化，请重新选择教学范围。');
}

export function workScopes(roles: ScopeRole[]): WorkScope[] {
  const seen = new Set<string>();
  const out: WorkScope[] = [];
  // 同一乐团兼任声部长和教练时，优先保留可布置作业的角色。
  for (const r of [...roles].sort(
    (a, b) => Number(a.role === 'SECTION_LEADER') - Number(b.role === 'SECTION_LEADER'),
  )) {
    const type =
      r.scopeType === 'TEAM' && TEAM_ROLES.includes(r.role)
        ? 'TEAM'
        : r.scopeType === 'CAMP' && r.role === 'CAMP_HEAD'
          ? 'CAMP'
          : null;
    if (!type || seen.has(`${type}:${r.scopeId}`)) continue;
    seen.add(`${type}:${r.scopeId}`);
    out.push({ type, id: r.scopeId, name: r.name || r.label || '未命名', role: r.role });
  }
  return out;
}

export function canAssign(scope: Pick<WorkScope, 'type' | 'role'>) {
  return scope.type === 'TEAM'
    ? scope.role === 'TEAM_ADMIN' || scope.role === 'TEAM_COACH'
    : scope.role === 'CAMP_HEAD';
}

/** 有学校、乐团或区域的管理角色（含教练）时，工作台给出“学校与乐团管理”的入口 */
export function canManage(roles: ScopeRole[]): boolean {
  return roles.some((r) =>
    ['REGION_ADMIN', 'SCHOOL_ADMIN', 'TEAM_ADMIN', 'TEAM_COACH'].includes(r.role),
  );
}

/**
 * 能批请假的乐团：乐团管理员和教练。
 * 服务端（graph-access `teamAllowed`）只认这两种，声部长查请假会被拒。
 * 工作台的“待批请假”和首页老师区块都按这个判断。
 */
export function leaveTeams(
  roles: readonly Pick<ScopeRole, 'scopeType' | 'scopeId' | 'role' | 'name' | 'label'>[],
): { id: string; name: string }[] {
  const seen = new Set<string>();
  const out: { id: string; name: string }[] = [];
  for (const r of roles) {
    if (r.scopeType !== 'TEAM' || !['TEAM_ADMIN', 'TEAM_COACH'].includes(r.role)) continue;
    if (seen.has(r.scopeId)) continue;
    seen.add(r.scopeId);
    out.push({ id: r.scopeId, name: r.name || r.label || '未命名' });
  }
  return out;
}

/** 北京时间的 datetime-local 值（YYYY-MM-DDTHH:mm[:ss]）转成带时区的时间；带秒的输入按秒换算，不再拼出无效日期 */
export function beijingInputToIso(value: string): string {
  const withSeconds = /T\d{2}:\d{2}:\d{2}/.test(value) ? value : `${value}:00`;
  return new Date(`${withSeconds}+08:00`).toISOString();
}

/** 北京时间的现在，datetime-local 的格式（YYYY-MM-DDTHH:mm），用来比较表单里填的时间 */
export function beijingNowInput(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16);
}

/** 几天后的同一时刻，按北京时间给 datetime-local 用 */
export function beijingInputAfter(days: number, hour = 20): string {
  const d = new Date(Date.now() + 8 * 3_600_000 + days * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
}
