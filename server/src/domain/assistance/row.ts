import { sha256 } from '../../common/crypto';
import type { Prisma } from '../../generated/prisma/client';
export type Tx = Prisma.TransactionClient;
export type Selection = {
  where: { id?: { in: string[] } };
  orderBy: { id: 'desc' };
  skip: number;
  take: number;
};
export type Subject = {
  id: string;
  source: string;
  title: string;
  fact: string;
  suggestion: string;
  text: string;
};
export function subject<T extends { id: string }>(
  raw: T,
  title: string,
  fact: string,
  suggestion: string,
  text = '',
): Subject {
  const source = sha256(
    JSON.stringify([raw, fact, text], (_, v) => (typeof v === 'bigint' ? String(v) : v)),
  );
  return { id: raw.id, source, title, fact, suggestion, text };
}
export function cn(v: unknown) {
  if (typeof v === 'string') return v;
  const t = (v as Record<string, unknown> | null)?.['zh-CN'];
  return typeof t === 'string' ? t : '';
}
export function clock(v: Date | null) {
  return v
    ? new Date(v.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' 北京时间'
    : '未设置';
}
const states: Record<string, string> = {
  PENDING: '待处理',
  ACTIVE: '生效中',
  APPROVED: '已通过',
  EXPIRED: '已过期',
  WITHDRAWN: '已撤回',
  REVOKED: '已撤销',
  REJECTED: '已拒绝',
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  ARCHIVED: '已归档',
  SCHEDULED: '已排期',
  OPEN: '已开放',
  LIVE: '直播中',
  ENDED: '已结束',
  SUBMITTED: '已提交',
  CONFIRMED: '已确认',
  AWAITING_PAYMENT: '待付款',
  PENDING_CONFIRM: '待确认',
  CANCELLED: '已取消',
  PAID: '已付款',
  SHIPPED: '已发货',
  COMPLETED: '已完成',
  FAILED: '失败',
  CREATED: '已创建',
  CLOSED: '已关闭',
  REFUNDING: '退款中',
  REFUNDED: '已退款',
  REPLIED: '已回复',
  GRADED: '已批改',
  RETURNED: '已退回',
  OFFLINE: '已下线',
  ENROLLED: '已加入',
};
export function state(key: string) {
  return states[key] ?? key;
}
