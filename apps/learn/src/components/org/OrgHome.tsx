'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { ROLE } from '@/lib/org';
import { siteHref, useMe } from '@/lib/session';

const MEMBERSHIP: Record<string, string> = {
  NONE: '未开通会员',
  ACTIVE: '会员有效',
  GRACE: '会员宽限期',
  EXPIRED: '会员已到期',
};

/**
 * 我的机构（09 §2.1 `/learn/org`）：认领或入驻后成为机构成员，从这里进机构中心。
 * 只属于 1 个有效机构时自动直达机构中心，省去一次点选；还没有机构的，去官网机构页认领或入驻。
 */
export function OrgHome({ forceList = false }: { forceList?: boolean }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const list = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
  });
  const activeOrgs = (list.data ?? []).filter((o) => o.status === 'ACTIVE');
  const autoTarget = !forceList && activeOrgs.length === 1 ? activeOrgs[0]!.orgId : null;

  useEffect(() => {
    if (autoTarget) router.replace(`/org/${autoTarget}`);
  }, [autoTarget, router]);

  return (
    <main className="pb-10">
      <AppBar title="我的机构" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后进入机构中心：接需求、报价、管产品和会员。" />
      ) : list.isPending || autoTarget ? (
        <Skeleton rows={2} />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : list.data.length ? (
        <ul className="card-flat mx-4 mt-4 divide-y divide-line">
          {list.data.map((o) => (
            <li key={o.orgId}>
              <Link href={`/org/${o.orgId}`} className="flex items-center gap-3 px-4 py-3">
                {o.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 机构标志来自 CDN
                  <img
                    src={o.logo.url}
                    alt=""
                    className="size-11 shrink-0 rounded-[4px] object-contain"
                  />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-[4px] bg-surface font-semibold text-navy">
                    {[...o.name][0]}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{o.name}</span>
                  <span className="text-xs text-muted">
                    {ROLE[o.role]} · {o.claimStatus === 'CLAIMED' ? '已认领' : '档案条目'} ·{' '}
                    {MEMBERSHIP[o.membershipStatus] ?? o.membershipStatus}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="还没有机构"
          body="在官网的机构页点“去学堂认领”，通过后就能在这里管理机构、接需求和报价。"
          action={
            <a href={siteHref('/orgs')} className="btn btn-ghost btn-sm">
              去看机构名录
            </a>
          }
        />
      )}
    </main>
  );
}
