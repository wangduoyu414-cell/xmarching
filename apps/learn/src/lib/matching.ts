/**
 * 需求单（09 §4.5、10 号计划 WP2.6、WP3.4、WP3.5）：乐团、学校发需求，机构和个人报价，
 * 买方比价、定标；成交后可以只撮合（双方线下付款），也可以平台代收（确认交付后结算）。
 * 每份报价下有一个只给双方看的沟通串，不是私聊。金额按“分”存。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call } from './client';

export type MatchingRequest = ResponseData<'/api/v1/requests/{id}', 'get'>;
export type Quote = ResponseData<'/api/v1/quotes/{id}', 'get'>;
export type Deal = ResponseData<'/api/v1/deals/{id}', 'get'>;
export type Template = ResponseData<'/api/v1/rfq-templates', 'get'>['items'][number];
export type Field = Template['fields'][number];
export type Answer = MatchingRequest['fields'][number];

export const REQUEST_STATUS: Record<MatchingRequest['status'], string> = {
  DRAFT: '草稿',
  OPEN: '报价中',
  EVALUATING: '比价中',
  AWARDED: '已定标',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
};

export const QUOTE_STATUS: Record<Quote['status'], string> = {
  SUBMITTED: '已报价',
  WITHDRAWN: '已撤回',
  SHORTLISTED: '入围',
  AWARDED: '中标',
  DECLINED: '未中标',
  EXPIRED: '已过期',
};

export const DEAL_STATUS: Record<Deal['status'], string> = {
  AWARDED: '已定标',
  AWAITING_PAYMENT: '待付款',
  PAID_HELD: '已付款，平台代管',
  DELIVERED: '已交付，待确认',
  CONFIRMED: '已确认',
  COMPLETED: '已完成',
  SETTLED: '已结算',
  DISPUTED: '争议处理中',
  REFUNDED: '已退款',
  REFUNDING: '退款中',
  CANCELLED: '已取消',
};

export const MODE: Record<Deal['mode'], { label: string; hint: string }> = {
  MATCH_ONLY: { label: '只撮合', hint: '双方线下签约、付款；完成后双方各自确认。' },
  PLATFORM_PAY: {
    label: '平台代收',
    hint: '先付给平台代管，对方交付、你确认后再结算给对方；有问题可以申请处理。',
  },
};

export const AUDIENCE: Record<MatchingRequest['audience'], string> = {
  ALL: '所有认证机构和个人',
  REGION: '同地区的机构',
  SELECTED: '指定的机构',
};

export function money(amount: number, currency = 'CNY'): string {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(amount / 100);
}

/** 品类名称（和机构名录同一套） */
export function useCategories() {
  return useQuery({
    queryKey: ['org-categories'],
    queryFn: () =>
      call(() => api.GET('/api/v1/org-categories', { params: { query: { lang: 'zh-CN' } } })),
    select: (rows) => {
      const categories = new Map(rows.map((c) => [c.code, c.name] as const));
      if (!categories.has('UNIFORM')) categories.set('UNIFORM', '演出服装');
      return categories;
    },
    staleTime: 10 * 60_000,
  });
}

/** 一个模板字段的回答给人看 */
export function answerText(field: Field | undefined, a: Answer): string {
  const unit = field?.unit ? ` ${field.unit}` : '';
  if (a.text) return a.text;
  if (a.number != null) return `${a.number}${unit}`;
  if (a.choices?.length)
    return a.choices.map((c) => field?.options?.find((o) => o.value === c)?.label ?? c).join('、');
  if (a.date) return a.date;
  if (a.width != null || a.height != null)
    return [a.width, a.height, a.depth].filter((v) => v != null).join(' × ') + unit;
  if (a.fileIds?.length) return `${a.fileIds.length} 个文件`;
  return '';
}

export const DAY = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
