'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { Me } from '@/lib/client';
import { api, call } from '@/lib/client';
import { approvedGuardian, isCurrentConsent } from '@/lib/guardians';

/** 学生端只在等待回应时轮询。家长扫完码，仍须孩子先在「我的」确认绑定。 */
export function useGuardianAuthorization(me: Me, market = false) {
  const bindings = useQuery({
    queryKey: ['guardian-bindings', me.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/guardian-bindings', {
          params: { query: { status: 'APPROVED', pageSize: 100 } },
        }),
      ),
    enabled: me.isMinor,
    refetchOnWindowFocus: 'always',
  });
  const requests = useQuery({
    queryKey: ['guardian-requests', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    enabled: me.isMinor && !market,
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) =>
      q.state.data?.some(
        (r) => r.childUserId === me.id && r.status === 'PENDING' && isCurrentConsent(r),
      )
        ? 5000
        : false,
  });
  const guardian = approvedGuardian(bindings.data, me.id);
  const eligible = requests.data?.filter(
    (r) =>
      r.childUserId === me.id &&
      isCurrentConsent(r) &&
      bindings.data?.items.some(
        (b) =>
          b.status === 'APPROVED' && b.id === r.bindingId && b.guardianUserId === r.guardianUserId,
      ),
  );
  return {
    guardian,
    bindings,
    eligible,
    pending: bindings.isPending || (!market && requests.isPending),
    error: bindings.error ?? (!market && requests.error),
    retry: () => {
      void bindings.refetch();
      if (!market) void requests.refetch();
    },
  };
}

export function GuardianStatus({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: unknown;
  retry: () => void;
}) {
  return (
    <p className="mt-2 text-sm text-muted" role="status">
      {error ? (
        <>
          监护信息加载失败。
          <button type="button" className="font-semibold underline" onClick={retry}>
            重试
          </button>
        </>
      ) : pending ? (
        '正在查询监护信息…'
      ) : (
        <>
          请先在
          <Link href="/me#guardian" className="mx-1 font-semibold text-navy underline">
            我的
          </Link>
          里让家长扫码，并确认绑定。
        </>
      )}
    </p>
  );
}
