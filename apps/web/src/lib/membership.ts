import type { ResponseData } from '@xmarching/api-types';

/** 当前用户最近一条会员登记（03 文档 GET /me/membership），没有登记过为 null */
export type Membership = NonNullable<ResponseData<'/api/v1/me/membership', 'get'>>;
export type MembershipLevel = ResponseData<'/api/v1/membership-levels', 'get'>[number];
export type IdType = Membership['idType'];
export type MemberType = Membership['type'];
export type MemberRole = Membership['role'];

export const ID_TYPES: IdType[] = ['ID_CARD', 'PASSPORT', 'OTHER'];
export const MEMBER_TYPES: MemberType[] = ['INDIVIDUAL', 'ORGANIZATION'];
export const MEMBER_ROLES: MemberRole[] = ['ENTHUSIAST', 'COACH_JUDGE', 'TEAM_LEADER', 'OTHER'];

type MembershipValidity<S extends string> = { status: S; validTo: string | null };

export function effectiveMembershipStatus<S extends string>(
  membership: MembershipValidity<S>,
  now = Date.now(),
): S | 'EXPIRED' {
  if (membership.status !== 'APPROVED' || !membership.validTo) return membership.status;
  return new Date(membership.validTo).getTime() >= now ? membership.status : 'EXPIRED';
}

export function isActiveMembership(membership: MembershipValidity<string>, now = Date.now()) {
  return effectiveMembershipStatus(membership, now) === 'APPROVED';
}

/** 待审核或仍在有效期内的会员不能再登记（04 文档 §6.1 前置条件） */
export function blocksNewRegistration(membership: Membership | null, now = Date.now()): boolean {
  if (!membership) return false;
  if (membership.status === 'PENDING') return true;
  return isActiveMembership(membership, now);
}

/** 团体会员或乐团负责人要填单位名称（04 文档 §6.1 第 3 条） */
export function needsOrganization(type: MemberType, role: MemberRole): boolean {
  return type === 'ORGANIZATION' || role === 'TEAM_LEADER';
}

/** 证件号去掉空格；身份证和护照统一大写 */
export function normalizeIdNumber(type: IdType, value: string): string {
  const compact = value.replace(/\s+/g, '');
  return type === 'OTHER' ? compact : compact.toUpperCase();
}

const ID_CARD_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];

/**
 * 证件号格式（与后端一致，04 文档 §6.1 第 4 条）：
 * 身份证 18 位、出生日期合法、校验码符合 GB 11643-1999；护照 5–20 位字母数字；其他 4–30 位字母数字或短横线。
 */
export function isValidIdNumber(type: IdType, value: string): boolean {
  const id = normalizeIdNumber(type, value);
  if (type === 'PASSPORT') return /^[A-Z0-9]{5,20}$/.test(id);
  if (type === 'OTHER') return /^[A-Za-z0-9-]{4,30}$/.test(id);
  if (!/^\d{17}[\dX]$/.test(id)) return false;
  const [year, month, day] = [id.slice(6, 10), id.slice(10, 12), id.slice(12, 14)].map(Number);
  const birth = new Date(Date.UTC(year!, month! - 1, day!));
  if (
    birth.getUTCFullYear() !== year ||
    birth.getUTCMonth() !== month! - 1 ||
    birth.getUTCDate() !== day
  )
    return false;
  const sum = ID_CARD_WEIGHTS.reduce(
    (total, weight, index) => total + weight * Number(id[index]),
    0,
  );
  return '10X98765432'[sum % 11] === id[17];
}

/** 报名费折扣：0.85 → 中文“8.5 折”，其他语言“15% off” */
export function discountText(rate: number) {
  return { zhe: String(Math.round(rate * 100) / 10), off: Math.round((1 - rate) * 100) };
}
