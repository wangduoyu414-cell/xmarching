/**
 * 机构中心（09 §6.4、10 号计划 WP2.7、WP2.8）：认领或入驻机构后，在这里管成员、产品、会员与发票、
 * 需求收件箱、报价、成交、收款开户和数据。会员费买的是管理和对接的能力，不影响档案是否存在。
 */
import type { ResponseData } from '@xmarching/api-types';

export type OrgCenter = ResponseData<'/api/v1/org-center/{orgId}', 'get'>;
export type OrgProduct = ResponseData<
  '/api/v1/org-center/{orgId}/products',
  'get'
>['items'][number];
export type OrgMember = ResponseData<'/api/v1/org-center/{orgId}/members', 'get'>['items'][number];
export type PlanOffer = ResponseData<'/api/v1/org-plans', 'get'>[number];

/** 机构名称是多语言对象，学堂只用中文，没有就用英文 */
export function i18nName(name: unknown): string {
  if (typeof name === 'string') return name;
  const map = (name ?? {}) as Record<string, string>;
  return map['zh-CN'] ?? map.zh ?? map.en ?? Object.values(map)[0] ?? '';
}

export const ROLE: Record<OrgMember['role'], string> = {
  OWNER: '负责人',
  ADMIN: '管理员',
  STAFF: '成员',
};

export const SUBSCRIPTION_STATUS: Record<NonNullable<OrgCenter['subscription']>['status'], string> =
  {
    PENDING_PAYMENT: '待付款',
    ACTIVE: '有效',
    GRACE: '宽限期',
    EXPIRED: '已到期',
    CANCELLED: '已取消',
  };

export const ANALYTICS: Record<string, string> = {
  BASIC: '基础',
  STANDARD: '标准',
  ADVANCED: '高级',
};

export const DAY = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
