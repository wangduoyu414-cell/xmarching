import type { FlagTone } from '../brand/FlagTag';
import type { OrderStatus } from '@/lib/types';

/** 订单正常流转的五步（取消、退款不在步骤条上） */
export const ORDER_STEPS: OrderStatus[] = [
  'PENDING_CONFIRM',
  'AWAITING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
];

export const ORDER_TONE: Record<OrderStatus, FlagTone> = {
  PENDING_CONFIRM: 'pending',
  AWAITING_PAYMENT: 'live',
  PAID: 'soon',
  SHIPPED: 'soon',
  COMPLETED: 'open',
  CANCELLED: 'closed',
  REFUNDED: 'closed',
};

/** 待确认、待付款时可以取消；已发货可以确认收货 */
export const canCancel = (status: OrderStatus) =>
  status === 'PENDING_CONFIRM' || status === 'AWAITING_PAYMENT';
export const canReceive = (status: OrderStatus) => status === 'SHIPPED';
