'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { PenLine } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { DAY, DEAL_STATUS, money, REQUEST_STATUS, useCategories } from '@/lib/matching';
import { useMe } from '@/lib/session';

/**
 * 需求单（09 §4.5）：乐团、学校在这里发需求、看报价、定标；机构在机构中心接单。
 * 发单不用付费；报价、比价、沟通都在这件事下面。
 */
export function RequestsView() {
  const { me, loading } = useMe();
  const categories = useCategories();
  const requests = useQuery({
    queryKey: ['my-requests'],
    queryFn: () => call(() => api.GET('/api/v1/requests', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
  // 机构成员的“需求”主要是机构的需求收件箱
  const orgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
  });
  const deals = useQuery({
    queryKey: ['my-deals'],
    queryFn: () => call(() => api.GET('/api/v1/me/deals', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });

  return (
    <main className="pb-10">
      <AppBar title="需求单" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后发需求、看报价：演出服、旗面道具、编配、装备采购都可以。" />
      ) : (
        <>
          <div className="flex items-center justify-between px-4 pt-4">
            <p className="text-sm text-muted">发需求不收费，认证机构和个人来报价。</p>
            <Link href="/requests/new" className="btn btn-flag btn-sm">
              <PenLine aria-hidden="true" className="size-4" />
              发需求
            </Link>
          </div>
          {orgs.data && orgs.data.length > 0 && (
            <section className="px-4 pt-4">
              <h2 className="title text-[1.0625rem]">机构收件箱</h2>
              <ul className="mt-2 space-y-2">
                {orgs.data.map((o) => (
                  <li key={o.orgId}>
                    <Link
                      href={`/org/${o.orgId}?tab=inbox`}
                      className="card-flat flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <span className="font-semibold">{o.name}</span>
                      <span className="text-xs text-navy">看匹配的需求、报价 →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {deals.data && deals.data.items.length > 0 && (
            <section className="px-4 pt-5">
              <h2 className="title text-[1.0625rem]">成交</h2>
              <ul className="card-flat mt-2 divide-y divide-line">
                {deals.data.items.map((d) => (
                  <li key={d.id}>
                    <Link
                      href={`/deals/${d.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <span className="font-num font-semibold">{money(d.amount, d.currency)}</span>
                      <span className="text-xs text-muted">{DEAL_STATUS[d.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="px-4 pt-5">
            <h2 className="title text-[1.0625rem]">我发的需求</h2>
            {requests.isPending ? (
              <Skeleton rows={2} />
            ) : requests.isError ? (
              <ErrorState error={requests.error} retry={() => void requests.refetch()} />
            ) : requests.data.items.length ? (
              <ul className="mt-2 space-y-2">
                {requests.data.items.map((r) => (
                  <li key={r.id}>
                    <Link href={`/requests/${r.id}`} className="card-flat block px-4 py-3 text-sm">
                      <span className="flex items-start justify-between gap-3">
                        <span className="font-semibold">
                          {categories.data?.get(r.categoryCode) ?? r.categoryCode}
                          {r.displayName && (
                            <span className="ml-2 font-normal text-muted">{r.displayName}</span>
                          )}
                        </span>
                        <span
                          className={clsx(
                            'shrink-0 text-xs font-semibold',
                            r.status === 'OPEN' || r.status === 'EVALUATING'
                              ? 'text-lv-deep'
                              : r.status === 'DRAFT'
                                ? 'text-teng-text'
                                : 'text-muted',
                          )}
                        >
                          {REQUEST_STATUS[r.status]}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        数量 {r.quantity} · {r.deliveryDate} 前交付
                        {r.budgetMax != null && ` · 预算至 ${money(r.budgetMax, r.currency)}`}
                        {` · ${DAY.format(new Date(r.expiresAt))} 截止报价`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title="还没发过需求"
                body="写清品类、数量、交期和预算，认证机构会来报价；可以匿名发。"
              />
            )}
          </section>
        </>
      )}
    </main>
  );
}
