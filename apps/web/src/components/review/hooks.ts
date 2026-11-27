'use client';

import { ApiError } from '@xmarching/api-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getCaptchaTicket } from '@/lib/captcha';
import type { VoteCampaign } from '@/lib/types';
import { api, call } from '@/lib/client';

export const workKey = (id: string) => ['work', id] as const;
export const campaignKey = (id: string) => ['vote-campaign', id] as const;

/** 浏览器端再取一次节目详情：带本人的点赞、收藏，以及新的播放地址（地址有签名和有效期） */
export function useWork(id: string) {
  return useQuery({
    queryKey: workKey(id),
    queryFn: () => call(() => api.GET('/api/v1/works/{id}', { params: { path: { id } } })),
    staleTime: 60_000,
  });
}

/** 浏览器端的投票活动：登录后带本人今天已投和剩余票数（my） */
export function useCampaign(id: string) {
  return useQuery({
    queryKey: campaignKey(id),
    queryFn: () => call(() => api.GET('/api/v1/vote-campaigns/{id}', { params: { path: { id } } })),
    staleTime: 30_000,
  });
}

/** Only a reached limit disables another vote. An earlier vote may still leave votes on this item. */
export function voteLimit(campaign: VoteCampaign | undefined, itemId: string) {
  if (!campaign?.my) return null;
  if (
    (campaign.my.perItem as Record<string, number>)[itemId] >=
    campaign.rules.maxVotesPerItemPerUserPerDay
  )
    return 'itemLimit' as const;
  if (campaign.my.remainingToday <= 0) return 'dailyLimit' as const;
  return null;
}

/**
 * 投一票：每次点击一个幂等键（后端失败会释放），达到需要人机验证的票数后
 * 后端返回 CAPTCHA_REQUIRED，取票据后重投一次（协作文档 §5.9）。
 */
export function useVote() {
  const [pending, setPending] = useState<string | null>(null);
  const vote = async (campaignId: string, itemId: string) => {
    const send = (captchaTicket?: string) =>
      call(() =>
        api.POST('/api/v1/vote-campaigns/{id}/votes', {
          params: {
            path: { id: campaignId },
            header: { 'Idempotency-Key': crypto.randomUUID() },
          },
          body: captchaTicket ? { itemId, captchaTicket } : { itemId },
        }),
      );
    setPending(itemId);
    try {
      try {
        return await send();
      } catch (error) {
        if (error instanceof ApiError && error.code === 'CAPTCHA_REQUIRED')
          return await send(await getCaptchaTicket('vote'));
        throw error;
      }
    } finally {
      setPending(null);
    }
  };
  return { vote, pending };
}

/** 手机上轻震一下（不支持的设备什么都不做） */
export function buzz() {
  try {
    navigator.vibrate?.(25);
  } catch {
    // 有的浏览器在没有用户手势时会拒绝，忽略即可
  }
}
