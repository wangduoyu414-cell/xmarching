'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Download, MessageSquare, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  answerText,
  AUDIENCE,
  DAY,
  type Deal,
  MODE,
  money,
  type MatchingRequest,
  type Quote,
  QUOTE_STATUS,
  REQUEST_STATUS,
  useCategories,
} from '@/lib/matching';
import { regionName } from '@/lib/region';
import { useMe } from '@/lib/session';
import { QuoteThread } from './QuoteThread';
import { useConfirm } from '@xmarching/community-ui';

/**
 * 我发的一张需求单：需求内容、报价、比价表下载、入围、定标；报价期内可以结束或取消。
 * 定标时选“只撮合”或“平台代收”，金额按报价锁定。
 */
export function RequestDetail({ id }: { id: string }) {
  const confirm = useConfirm();
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const categories = useCategories();
  const request = useQuery({
    queryKey: ['request', id],
    queryFn: () => call(() => api.GET('/api/v1/requests/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['request', id] });
    void queryClient.invalidateQueries({ queryKey: ['request-quotes', id] });
    void queryClient.invalidateQueries({ queryKey: ['my-requests'] });
    void queryClient.invalidateQueries({ queryKey: ['my-deals'] });
  };
  const act = useMutation({
    mutationFn: (action: 'publish' | 'close' | 'cancel') => {
      const r = request.data!;
      const init = { params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } } };
      return call(() =>
        action === 'publish'
          ? api.POST('/api/v1/requests/{id}/publish', { ...init, body: { version: r.version } })
          : action === 'close'
            ? api.POST('/api/v1/requests/{id}/close', {
                ...init,
                body: { version: r.version, reason: '买方结束报价' },
              })
            : api.POST('/api/v1/requests/{id}/cancel', {
                ...init,
                body: { version: r.version, reason: '买方取消' },
              }),
      );
    },
    onSuccess: refresh,
  });

  const openAttachment = useMutation({
    mutationFn: async (fileId: string) => {
      const file = await call(() =>
        api.GET('/api/v1/requests/{id}/files/{fileId}', { params: { path: { id, fileId } } }),
      );
      if (file.url) window.open(file.url, '_blank', 'noopener,noreferrer');
    },
  });

  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后查看需求单。" />;
  if (request.isError)
    return (
      <main>
        <AppBar title="需求单" back="/requests" />
        <ErrorState error={request.error} retry={() => void request.refetch()} />
      </main>
    );
  if (!request.data) return <Skeleton rows={4} />;
  const r = request.data;
  const fieldOf = (key: string) => r.templateFields.find((f) => f.key === key);
  const fieldLabel = (key: string) =>
    fieldOf(key)?.label ??
    (key === 'title' ? '需求标题' : key === 'description' ? '需求说明' : key);
  const buyer = Array.isArray(r.selectedOrgIds);
  const live = r.status === 'OPEN' || r.status === 'EVALUATING';

  return (
    <main className="pb-10">
      <AppBar title="需求单" back="/requests" />
      <div
        className={clsx(
          r.status !== 'DRAFT' &&
            'lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6',
        )}
      >
        <section className={clsx('px-4 pt-4', r.status !== 'DRAFT' && 'lg:sticky lg:top-16')}>
          <p className="flex items-center justify-between gap-3">
            <span className="title text-[1.25rem]">
              {categories.data?.get(r.categoryCode) ?? r.categoryCode}
            </span>
            <span className="shrink-0 text-sm font-semibold text-navy">
              {REQUEST_STATUS[r.status]}
            </span>
          </p>
          {r.displayName && (
            <p className="mt-0.5 text-sm text-muted">
              {r.anonymous ? `匿名：${r.displayName}` : r.displayName}
            </p>
          )}
          <dl className="card-flat mt-3 divide-y divide-line text-sm">
            {r.fields.map((a) => (
              <div key={a.key} className="flex gap-3 px-4 py-2.5">
                <dt className="w-24 shrink-0 text-muted">{fieldLabel(a.key)}</dt>
                <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
                  {answerText(fieldOf(a.key), a)}
                </dd>
              </div>
            ))}
            <div className="flex gap-3 px-4 py-2.5">
              <dt className="w-24 shrink-0 text-muted">数量与交期</dt>
              <dd>
                {r.quantity} · {r.deliveryDate} 前
              </dd>
            </div>
            {(r.budgetMin != null || r.budgetMax != null) && (
              <div className="flex gap-3 px-4 py-2.5">
                <dt className="w-24 shrink-0 text-muted">预算</dt>
                <dd className="font-num">
                  {[r.budgetMin, r.budgetMax]
                    .map((v) => (v == null ? '不限' : money(v, r.currency)))
                    .join(' – ')}
                </dd>
              </div>
            )}
            <div className="flex gap-3 px-4 py-2.5">
              <dt className="w-24 shrink-0 text-muted">范围</dt>
              <dd>
                {regionName(r.regionCode) || r.regionCode} · {AUDIENCE[r.audience]}
              </dd>
            </div>
            {r.attachments.length > 0 && (
              <div className="flex gap-3 px-4 py-2.5">
                <dt className="w-24 shrink-0 text-muted">附件</dt>
                <dd className="flex flex-wrap gap-3">
                  {r.attachments.map((f, i) => (
                    <button
                      key={f}
                      type="button"
                      disabled={openAttachment.isPending}
                      onClick={() => openAttachment.mutate(f)}
                      className="inline-flex items-center gap-1 text-navy underline underline-offset-2 disabled:opacity-50"
                    >
                      <Paperclip aria-hidden="true" className="size-3.5" />
                      附件 {i + 1}
                    </button>
                  ))}
                </dd>
              </div>
            )}
          </dl>
          <p className="mt-2 text-xs text-faint">
            {r.status === 'DRAFT'
              ? '草稿，还没发布'
              : `${DAY.format(new Date(r.expiresAt))} 截止报价`}
          </p>
          {buyer && (
            <div className="mt-3 flex flex-wrap gap-2">
              {r.status === 'DRAFT' && (
                <button
                  type="button"
                  disabled={act.isPending}
                  onClick={() => act.mutate('publish')}
                  className="btn btn-flag btn-sm"
                >
                  发布
                </button>
              )}
              {r.status === 'OPEN' && (
                <button
                  type="button"
                  disabled={act.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '结束报价？',
                        body: '之后不再接受新报价，可以在已有报价里定标。',
                        confirmText: '结束报价',
                        tone: 'danger',
                      })
                    )
                      act.mutate('close');
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  结束报价
                </button>
              )}
              {(live || r.status === 'DRAFT') && (
                <button
                  type="button"
                  disabled={act.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '取消这张需求单？',
                        body: '报价方会收到通知。',
                        confirmText: '取消需求',
                        cancelText: '再想想',
                        tone: 'danger',
                      })
                    )
                      act.mutate('cancel');
                  }}
                  className="h-9 px-2 text-sm text-muted"
                >
                  取消需求
                </button>
              )}
            </div>
          )}
          {openAttachment.isError && (
            <p role="alert" className="mt-2 text-sm text-zhu">
              {errorText(openAttachment.error)}
            </p>
          )}
          {act.isError && <p className="mt-2 text-sm text-zhu">{errorText(act.error)}</p>}
        </section>
        {r.status !== 'DRAFT' && <Quotes request={r} onChange={refresh} />}
      </div>
    </main>
  );
}

function Quotes({ request, onChange }: { request: MatchingRequest; onChange: () => void }) {
  const quotes = useQuery({
    queryKey: ['request-quotes', request.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/requests/{id}/quotes', {
          params: { path: { id: request.id }, query: { pageSize: 100 } },
        }),
      ),
  });
  const deals = useQuery({
    queryKey: ['my-deals'],
    queryFn: () => call(() => api.GET('/api/v1/me/deals', { params: { query: { pageSize: 50 } } })),
    enabled: request.status === 'AWARDED' || request.status === 'COMPLETED',
  });
  const deal = deals.data?.items.find((d) => d.requestId === request.id);
  if (quotes.isPending) return <Skeleton rows={2} />;
  if (quotes.isError)
    return <ErrorState error={quotes.error} retry={() => void quotes.refetch()} />;
  const items = [...quotes.data.items].sort((a, b) => a.amount - b.amount);
  const buyer = Array.isArray(request.selectedOrgIds);
  const canAward = buyer && (request.status === 'OPEN' || request.status === 'EVALUATING');
  return (
    <section className="px-4 pt-6 lg:pt-4">
      <div className="flex items-center justify-between">
        <h2 className="title text-[1.0625rem]">
          报价 <span className="font-num text-sm font-normal text-muted">{items.length}</span>
        </h2>
        {buyer && items.length > 1 && (
          <span className="flex gap-3 text-xs">
            {(['xlsx', 'pdf'] as const).map((f) => (
              <a
                key={f}
                href={`/api/v1/requests/${request.id}/comparison?format=${f}`}
                className="inline-flex items-center gap-1 font-semibold text-navy"
              >
                <Download aria-hidden="true" className="size-3.5" />
                比价表 {f === 'xlsx' ? 'Excel' : 'PDF'}
              </a>
            ))}
          </span>
        )}
      </div>
      {deal && <DealLink deal={deal} />}
      {items.length >= 2 && (
        <div className="card-flat mt-3 hidden overflow-x-auto lg:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface/60 font-semibold text-muted">
                <th className="px-3 py-2">报价方</th>
                <th className="px-3 py-2">类型</th>
                <th className="px-3 py-2 text-right">总价</th>
                <th className="px-3 py-2 text-right">交期</th>
                <th className="px-3 py-2">打样</th>
                <th className="px-3 py-2">有效至</th>
                <th className="px-3 py-2">状态</th>
                <th className="px-3 py-2 text-right">详情</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((q) => (
                <tr key={q.id} className="hover:bg-surface/35">
                  <td className="px-3 py-2.5 font-semibold text-ink">{q.providerName}</td>
                  <td className="px-3 py-2.5 text-muted">
                    {q.providerType === 'ORG' ? '机构' : '个人'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-num font-bold text-navy">
                    {money(q.amount, q.currency)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-num">{q.leadTimeDays} 天</td>
                  <td className="px-3 py-2.5 text-muted">{q.sampleOffered ? '可打样' : '—'}</td>
                  <td className="px-3 py-2.5 font-num text-muted">
                    {DAY.format(new Date(q.validUntil))}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={clsx(
                        'font-semibold',
                        q.status === 'SHORTLISTED' || q.status === 'AWARDED'
                          ? 'text-lv-deep'
                          : 'text-muted',
                      )}
                    >
                      {QUOTE_STATUS[q.status]}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <a
                      href={`#quote-${q.id}`}
                      className="font-semibold text-navy underline underline-offset-2"
                    >
                      {canAward ? '沟通 / 定标' : '查看详情'}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {items.length ? (
        <ul className="mt-3 space-y-2.5">
          {items.map((q) => (
            <QuoteRow key={q.id} q={q} request={request} canAward={canAward} onChange={onChange} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">
          {buyer
            ? canAward
              ? '还没有报价。收到新报价后会通知你。'
              : '这张需求单没有报价。'
            : '你还没有提交报价。'}
        </p>
      )}
    </section>
  );
}

function DealLink({ deal }: { deal: Deal }) {
  return (
    <Link
      href={`/deals/${deal.id}`}
      className="mt-2 block rounded-[4px] bg-lv-soft px-4 py-3 text-sm"
    >
      <span className="font-semibold text-lv-deep">
        已成交 · {money(deal.amount, deal.currency)}
      </span>
      <span className="ml-2 text-muted">{MODE[deal.mode].label}，去看进度 →</span>
    </Link>
  );
}

function QuoteRow({
  q,
  request,
  canAward,
  onChange,
}: {
  q: Quote;
  request: MatchingRequest;
  canAward: boolean;
  onChange: () => void;
}) {
  const router = useRouter();
  const [thread, setThread] = useState(false);
  const [awarding, setAwarding] = useState(false);
  // 平台代收要对方是开通收款的机构；个人报价只能只撮合
  const [mode, setMode] = useState<Deal['mode']>(
    q.providerType === 'ORG' ? 'PLATFORM_PAY' : 'MATCH_ONLY',
  );
  const shortlist = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/quotes/{id}/shortlist', {
          params: { path: { id: q.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: q.version },
        }),
      ),
    onSuccess: onChange,
  });
  const award = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/requests/{id}/award', {
          params: { path: { id: request.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { quoteId: q.id, mode, expectedAmount: q.amount, version: request.version },
        }),
      ),
    onSuccess: (deal) => {
      onChange();
      router.push(`/deals/${deal.id}`);
    },
  });
  const openQuoteFile = useMutation({
    mutationFn: async (fileId: string) => {
      const file = await call(() =>
        api.GET('/api/v1/quotes/{id}/files/{fileId}', { params: { path: { id: q.id, fileId } } }),
      );
      if (file.url) window.open(file.url, '_blank', 'noopener,noreferrer');
    },
  });
  const current = q.status === 'SUBMITTED' || q.status === 'SHORTLISTED';
  return (
    <li id={`quote-${q.id}`} className="card-flat scroll-mt-16 px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0">
          <span className="block font-semibold [overflow-wrap:anywhere]">{q.providerName}</span>
          <span className="text-xs text-muted">
            {q.providerType === 'ORG' ? '机构' : '个人'} · 交期 {q.leadTimeDays} 天
            {q.sampleOffered && ' · 可先打样'}{' '}
            <span className="inline-block">报价有效到 {DAY.format(new Date(q.validUntil))}</span>
          </span>
        </p>
        <p className="shrink-0 text-right">
          <span className="block font-num text-base font-bold text-navy">
            {money(q.amount, q.currency)}
          </span>
          <span
            className={clsx(
              'text-xs font-semibold',
              q.status === 'SHORTLISTED' || q.status === 'AWARDED' ? 'text-lv-deep' : 'text-muted',
            )}
          >
            {QUOTE_STATUS[q.status]}
          </span>
        </p>
      </div>
      {q.notes && <p className="mt-2 whitespace-pre-line leading-relaxed">{q.notes}</p>}
      {q.attachments.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-3 text-xs">
          {q.attachments.map((f, i) => (
            <button
              key={f}
              type="button"
              disabled={openQuoteFile.isPending}
              onClick={() => openQuoteFile.mutate(f)}
              className="inline-flex items-center gap-1 text-navy underline underline-offset-2 disabled:opacity-50"
            >
              <Paperclip aria-hidden="true" className="size-3.5" />
              附件 {i + 1}
            </button>
          ))}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setThread((v) => !v)}
          className="inline-flex h-9 items-center gap-1 px-1 text-sm text-navy"
        >
          <MessageSquare aria-hidden="true" className="size-4" />
          {thread ? '收起沟通' : '沟通'}
        </button>
        {canAward && current && q.status !== 'SHORTLISTED' && (
          <button
            type="button"
            disabled={shortlist.isPending}
            onClick={() => shortlist.mutate()}
            className="btn btn-ghost btn-sm"
          >
            入围
          </button>
        )}
        {canAward && current && (
          <button
            type="button"
            onClick={() => setAwarding((v) => !v)}
            className="btn btn-flag btn-sm"
          >
            选这家
          </button>
        )}
      </div>
      {awarding && (
        <div className="mt-2 rounded-[3px] bg-surface px-3 py-3">
          <p className="font-semibold">怎么成交</p>
          <div role="radiogroup" className="mt-2 space-y-2">
            {(Object.keys(MODE) as Deal['mode'][]).map((m) => (
              <label
                key={m}
                className={clsx(
                  'flex items-start gap-2',
                  m === 'PLATFORM_PAY' && q.providerType !== 'ORG' && 'text-faint',
                )}
              >
                <input
                  type="radio"
                  name={`mode-${q.id}`}
                  checked={mode === m}
                  disabled={m === 'PLATFORM_PAY' && q.providerType !== 'ORG'}
                  onChange={() => setMode(m)}
                  className="mt-1"
                />
                <span>
                  <b>{MODE[m].label}</b>
                  <span className="block text-xs text-muted">
                    {m === 'PLATFORM_PAY' && q.providerType !== 'ORG'
                      ? '个人报价不能平台代收：平台代收要对方是开通了收款的机构。'
                      : MODE[m].hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={award.isPending}
            onClick={() => award.mutate()}
            className="btn btn-flag btn-sm mt-3"
          >
            按 {money(q.amount, q.currency)} 定标
          </button>
          {award.isError && (
            <p className="mt-2 text-sm text-zhu">
              {award.error instanceof ApiError &&
              (award.error.details as { reason?: string } | undefined)?.reason ===
                'ORGANIZATION_PAYOUT_REQUIRED'
                ? '对方还没开通平台收款，这次只能选“只撮合”。'
                : errorText(award.error)}
            </p>
          )}
        </div>
      )}
      {shortlist.isError && <p className="mt-1 text-xs text-zhu">{errorText(shortlist.error)}</p>}
      {thread && <QuoteThread quoteId={q.id} />}
    </li>
  );
}
