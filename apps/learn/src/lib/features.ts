/**
 * 平台功能开关（E2-F）：公开接口 GET /api/v1/features 返回每项的 available
 * （开关已打开且依赖的外部服务已接通，服务端 feature-availability 维护对照表）。
 * 学堂只按 available 决定入口显不显——服务端仍是权限的唯一裁决者，被挡住时
 * 沿用 client.ts 的 errorText 说明（B13）。
 */
import { useQuery } from '@tanstack/react-query';
import type { components } from '@xmarching/api-types';
import { useMe } from './session';
import { api, call } from './client';

export type FeatureFlag = components['schemas']['FeatureFlagDto'];

export type FeatureListItem = Pick<FeatureFlag, 'key' | 'available'>;

/** 功能开关列表只请求一次、缓存 5 分钟（多处入口共用同一份） */
export function useFeatures() {
  const { me } = useMe();
  return useQuery({
    queryKey: ['features', me?.id ?? null],
    queryFn: () => call(() => api.GET('/api/v1/features')),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * 某个功能是否可用（纯函数，便于单测）。
 * 请求失败或还没返回（list 为空/undefined）、列表里没有这个 key 时，一律当作可用，
 * 保持入口现状、由服务端继续拦——不因网络抖动把入口全藏掉；
 * 只有服务端明确 available === false（开关没开或外部服务没接通）时才不可用。
 */
export function isAvailable(
  list: readonly FeatureListItem[] | null | undefined,
  key: string,
): boolean {
  if (!list) return true;
  const feature = list.find((item) => item.key === key);
  return feature ? feature.available !== false : true;
}

/** 单个入口的显隐：不可用时隐藏，尚未知晓时照常显示 */
export function useFeatureAvailable(key: string): boolean {
  return isAvailable(useFeatures().data, key);
}

/** 支付渠道未连接时仍可浏览或使用免费内容。 */
export function canPay(
  list: readonly Pick<FeatureFlag, 'key' | 'available' | 'missingProviders'>[] | undefined,
  key: 'learning' | 'market',
): boolean {
  const flag = list?.find((f) => f.key === key);
  return Boolean(flag?.available && !flag.missingProviders?.includes('PAYMENT'));
}

/** Reading an archive is independent of submitting a new contribution. */
export function useCommunityWrites() {
  const flags = useFeatures();
  return flags.data?.find((row) => row.key === 'community')?.writeEnabled === true;
}
