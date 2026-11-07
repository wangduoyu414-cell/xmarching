import type { StampTone } from '../brand/StatusStamp';
import type { EntryStatus } from '@/lib/types';

/** 报名正常流转的三步（未通过、取消、退款不在步骤条上）；免费赛事审核通过直接到“已确认” */
export const ENTRY_STEPS: EntryStatus[] = ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'];

export const ENTRY_STAMP: Record<EntryStatus, StampTone> = {
  SUBMITTED: 'brass',
  AWAITING_PAYMENT: 'red',
  CONFIRMED: 'navy',
  REJECTED: 'red',
  CANCELLED: 'muted',
  REFUNDED: 'muted',
};

/** 与后端一致：待审核、待缴费可以取消；待审核、未通过可以修改（未通过的修改即重新提交） */
export const canCancelEntry = (status: EntryStatus) =>
  status === 'SUBMITTED' || status === 'AWAITING_PAYMENT';
export const canEditEntry = (status: EntryStatus) =>
  status === 'SUBMITTED' || status === 'REJECTED';
