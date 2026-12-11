import type { PersonaKind } from '@/lib/client';

/** 只用到 `/me/scopes` 每行的这两个字段 */
type RoleLike = { scopeType: string; role: string };

/**
 * 教学组身份：首页第一屏给工作台、“我的”把工作台入口放第一、赛事页看领队视图。
 * 以首页原来的 6 种为准（老师、教练、编导、编曲、专家、评委）。
 */
export const TEACHING_PERSONAS: readonly PersonaKind[] = [
  'TEACHER',
  'COACH',
  'CHOREOGRAPHER',
  'ARRANGER',
  'EXPERT',
  'JUDGE',
];

export function isTeaching(persona: PersonaKind | null | undefined): boolean {
  return persona != null && TEACHING_PERSONAS.includes(persona);
}

/** 是不是哪个乐团的管理员（成绩问询只对已认证的乐团管理员开放，服务端另有认证检查） */
export function leadsTeam(roles: readonly RoleLike[] | undefined): boolean {
  return (roles ?? []).some((r) => r.scopeType === 'TEAM' && r.role === 'TEAM_ADMIN');
}

/**
 * 赛事页要不要给“领队视图”：成绩问询、标红的截止提醒、赛季清单的“下一项”。
 * 教学组或乐团管理员才给；未成年人不给（服务端不让未成年人提问询）。
 * 其他人只看日程和进度，截止时间写成普通灰字。
 */
export function eventsLeaderView(opts: {
  isMinor: boolean;
  persona: PersonaKind | null | undefined;
  roles: readonly RoleLike[] | undefined;
}): boolean {
  if (opts.isMinor) return false;
  return isTeaching(opts.persona) || leadsTeam(opts.roles);
}
