import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { api, call } from '@/lib/client';

export const MEMBERSHIP_KEY = ['membership'] as const;

/** 当前用户最近一条会员登记；没有登记过为 null。只在已登录时请求 */
export function useMembership(enabled: boolean) {
  return useQuery({
    queryKey: MEMBERSHIP_KEY,
    queryFn: () => call(() => api.GET('/api/v1/me/membership')),
    enabled,
    staleTime: 30_000,
  });
}

/** 可以登记的会员等级（名称、说明按界面语言返回） */
export function useMembershipLevels() {
  const locale = useLocale();
  return useQuery({
    queryKey: ['membership-levels', locale],
    queryFn: () => call(() => api.GET('/api/v1/membership-levels')),
    staleTime: 10 * 60_000,
  });
}
