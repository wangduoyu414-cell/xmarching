/**
 * 学堂首页“今天”区块的挑选规则（B2）：只做筛选、排序和截断，组件里不再算。
 * 每条规则都对着服务端的权限写，避免首页给出一个点进去必然被拒的入口。
 */
import type { ResponseData } from '@xmarching/api-types';
import type { ScopeRole } from './teach';

type OpportunityItem = ResponseData<'/api/v1/opportunities', 'get'>['items'][number];
type MyOrg = ResponseData<'/api/v1/me/org-memberships', 'get'>[number];

/**
 * 能批请假的乐团：乐团管理员和教练。
 * 服务端（graph-access `teamAllowed`）只认这两种，声部长查请假会被拒。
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

/** 演员能投的机会：演出和乐团类。教练岗位、编导项目、二手装备、装备租赁不算。 */
export const PERFORMER_TYPES: ReadonlySet<OpportunityItem['type']> = new Set([
  'BAND_RECRUIT',
  'COMMERCIAL_GIG',
  'PARADE',
  'RESIDENCY',
  'PRO_MUSICIAN',
  'AUDITION_CAMP',
]);

/**
 * 演员首页的招募机会：还在招募、没过截止时间的演出和乐团类；
 * 未成年人只看招未成年人的。截止早的排前面，默认最多 3 条。
 */
export function performerPicks<
  T extends Pick<OpportunityItem, 'id' | 'type' | 'status' | 'deadline' | 'acceptsMinors'>,
>(items: readonly T[], o: { isMinor: boolean; now?: number; limit?: number }): T[] {
  const now = o.now ?? Date.now();
  return items
    .filter(
      (x) =>
        x.status === 'OPEN' &&
        PERFORMER_TYPES.has(x.type) &&
        Date.parse(x.deadline) > now &&
        (!o.isMinor || x.acceptsMinors),
    )
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline) || a.id.localeCompare(b.id))
    .slice(0, o.limit ?? 3);
}

type OrgRow = Pick<MyOrg, 'orgId' | 'name' | 'role' | 'status' | 'membershipStatus'>;

/**
 * 机构成员首页先看哪个机构、看什么：
 * - `inbox`：我是所有者或管理员、机构会员有效（含宽限期）→ 看需求收件箱；
 * - `membership`：我是所有者或管理员，但会员没开通或已到期 → 提示开通（收件箱会被拒）；
 * - `center`：只是机构成员 → 给机构中心入口（收件箱只对所有者、管理员开放）。
 * 服务端同样检查：`org-billing` 的 `authorize`（所有者、管理员）和 `entitlement`（有效会员）。
 */
export function orgTarget(
  orgs: readonly OrgRow[],
): { kind: 'inbox' | 'membership' | 'center'; org: OrgRow } | null {
  const active = orgs.filter((o) => o.status === 'ACTIVE');
  const managed = active.filter((o) => o.role === 'OWNER' || o.role === 'ADMIN');
  const paid = managed.find(
    (o) => o.membershipStatus === 'ACTIVE' || o.membershipStatus === 'GRACE',
  );
  if (paid) return { kind: 'inbox', org: paid };
  if (managed[0]) return { kind: 'membership', org: managed[0] };
  if (active[0]) return { kind: 'center', org: active[0] };
  return null;
}

/** 收件箱里最快截止报价的几条（已截止的不算），默认 2 条 */
export function closingSoon<T extends { id: string; expiresAt: string }>(
  items: readonly T[],
  now = Date.now(),
  limit = 2,
): T[] {
  return items
    .filter((r) => Date.parse(r.expiresAt) > now)
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** 最近一年的参演卡；同一年按赛事名排，结果稳定 */
export function latestCard<T extends { year: number; eventName: string }>(
  cards: readonly T[],
): T | undefined {
  return [...cards].sort(
    (a, b) => b.year - a.year || a.eventName.localeCompare(b.eventName, 'zh-CN'),
  )[0];
}
