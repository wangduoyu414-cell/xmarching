/**
 * 机会与投递（09 §3.10、10 号计划 WP3.2）：官网只读，投递和发布在学堂。
 * 投递是私密的：只有发布方看得到；未成年人要家长同意；被录用后本人再决定要不要写进履历。
 */
import { useQuery } from '@tanstack/react-query';
import type { ResponseData } from '@xmarching/api-types';
import { api, call } from './client';

export type Opportunity = ResponseData<'/api/v1/opportunities/{id}', 'get'>;
export type Application = ResponseData<'/api/v1/me/applications', 'get'>['items'][number];

export const OPPORTUNITY_TYPE: Record<Opportunity['type'], string> = {
  BAND_RECRUIT: '乐团招募',
  COMMERCIAL_GIG: '商业演出',
  PARADE: '文旅巡游',
  RESIDENCY: '驻场演出',
  PRO_MUSICIAN: '职业乐手',
  COACH_JOB: '教练岗位',
  CHOREO_PROJECT: '编导项目',
  AUDITION_CAMP: '选拔营',
  USED_EQUIPMENT: '二手装备',
  RENTAL_EQUIPMENT: '装备租赁',
};

export const OPPORTUNITY_STATUS: Record<Opportunity['status'], string> = {
  PENDING_REVIEW: '审核中',
  OPEN: '招募中',
  CLOSED: '已结束',
  EXPIRED: '已过期',
  REMOVED: '已下架',
};

export const APPLICATION_STATUS: Record<Application['status'], string> = {
  SUBMITTED: '已投递',
  VIEWED: '对方已查看',
  SHORTLISTED: '进入候选',
  ACCEPTED: '已录用',
  DECLINED: '未录用',
  WITHDRAWN: '已撤回',
};

/** 二手和租赁不附履历，也不能写进履历 */
export function isEquipment(type: Opportunity['type']): boolean {
  return type === 'USED_EQUIPMENT' || type === 'RENTAL_EQUIPMENT';
}

export function useOpportunity(id: string | null | undefined) {
  return useQuery({
    queryKey: ['opportunity', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/opportunities/{id}', { params: { path: { id: id! } } })),
    enabled: Boolean(id),
    staleTime: 60_000,
  });
}

export const DAY = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
