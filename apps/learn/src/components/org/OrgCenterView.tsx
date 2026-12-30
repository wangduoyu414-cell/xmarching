'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { QuoteThread } from '@/components/matching/QuoteThread';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  answerText,
  DAY as SHORT_DAY,
  DEAL_STATUS,
  type MatchingRequest,
  MODE,
  money,
  QUOTE_STATUS,
  REQUEST_STATUS,
  useCategories,
} from '@/lib/matching';
import { ANALYTICS, DAY, i18nName, type OrgCenter, ROLE, SUBSCRIPTION_STATUS } from '@/lib/org';
import { regionName } from '@/lib/region';
import { useMe } from '@/lib/session';
import { Members, Membership, Products } from './OrgAdmin';
import { useConfirm } from '@xmarching/community-ui';

const TABS = [
  ['overview', '概览'],
  ['inbox', '需求'],
  ['quotes', '报价'],
  ['deals', '成交'],
  ['products', '产品'],
  ['members', '成员'],
  ['membership', '会员'],
] as const;
export type OrgTab = (typeof TABS)[number][0];

/**
 * 机构中心（09 §6.4）：电脑优先，手机也能处理。需求收件箱只列和本机构品类、地区匹配的需求；
 * 报价次数按会员权益算；成交后在成交页标记交付。机构不能借需求单主动联系别人。
 */
export function OrgCenterView({ orgId, tab }: { orgId: string; tab: OrgTab }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const center = useQuery({
    queryKey: ['org-center', orgId],
    queryFn: () =>
      call(() => api.GET('/api/v1/org-center/{orgId}', { params: { path: { orgId } } })),
    enabled: Boolean(me),
  });
  const myOrgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
  });
  const backHref = (myOrgs.data?.length ?? 0) > 1 ? '/org?list=1' : '/';
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后进入机构中心。" />;
  if (center.isError)
    return (
      <main>
        <AppBar title="机构中心" back={backHref} />
        <ErrorState error={center.error} retry={() => void center.refetch()} />
      </main>
    );
  if (!center.data) return <Skeleton rows={4} />;
  const c = center.data;
  const name = i18nName(c.organization.name);
  const sub = c.subscription;
  return (
    <main className="pb-10 [overflow-wrap:anywhere]">
      <AppBar title="机构中心" back={backHref} />
      <header className="px-4 pt-4">
        <p className="title text-[1.375rem] leading-snug">{name}</p>
        <p className="mt-1 text-sm text-muted">
          {c.roles.map((r) => ROLE[r as keyof typeof ROLE] ?? r).join('、')}
          {sub &&
            ` · 会员${SUBSCRIPTION_STATUS[sub.status]}，到 ${DAY.format(new Date(sub.endAt))}`}
          {!sub && ' · 还没开通会员'}
        </p>
      </header>
      <div
        role="tablist"
        aria-label="机构中心栏目"
        className="mt-3 grid grid-cols-4 gap-1 px-4 sm:grid-cols-7 lg:gap-2"
      >
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() =>
              router.replace(`/org/${orgId}${key === 'overview' ? '' : `?tab=${key}`}`)
            }
            className={clsx(
              'min-h-11 min-w-0 rounded-btn px-1 text-sm font-semibold',
              tab === key
                ? 'bg-navy text-white'
                : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 px-4">
        {tab === 'overview' && <Overview center={c} orgId={orgId} />}
        {tab === 'inbox' && <Inbox orgId={orgId} />}
        {tab === 'quotes' && <OrgQuotes orgId={orgId} />}
        {tab === 'deals' && <OrgDeals orgId={orgId} />}
        {tab === 'products' && <Products orgId={orgId} />}
        {tab === 'members' && <Members orgId={orgId} />}
        {tab === 'membership' && <Membership orgId={orgId} subscription={sub} />}
      </div>
    </main>
  );
}

function Overview({ center, orgId }: { center: OrgCenter; orgId: string }) {
  const s = center.stats;
  const b = center.subscription?.benefits;
  const tiles: [string, string][] = [
    ['在用乐团', String(s.teamsUsing)],
    ['主页浏览', String(s.profileViews)],
    ['产品浏览', String(s.productViews)],
    ['匹配的需求', s.matchedRequests == null ? '—' : String(s.matchedRequests)],
    ['报价', s.quotes == null ? '—' : String(s.quotes)],
    ['成交', s.completedDeals == null ? '—' : String(s.completedDeals)],
    ['响应率', s.responseRate == null ? '—' : `${Math.round(s.responseRate * 100)}%`],
    [
      '平均响应',
      s.averageResponseHours == null ? '—' : `${s.averageResponseHours.toFixed(1)} 小时`,
    ],
  ];
  return (
    <div className="space-y-5">
      <section>
        <h2 className="title text-[1.0625rem]">近 30 天</h2>
        <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map(([label, value]) => (
            <div key={label} className="card-flat px-3 py-3">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-1 font-num text-xl font-bold text-navy">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-1 text-xs text-faint">“—”表示当前会员档位没有这项数据。</p>
      </section>
      {b && (
        <section>
          <h2 className="title text-[1.0625rem]">会员权益</h2>
          <p className="mt-1 text-sm text-muted">
            每月报价 {b.monthlyQuotes} 次 · 产品 {b.products} 个 · 成员 {b.memberSeats} 人 · 数据
            {ANALYTICS[b.analyticsTier] ?? b.analyticsTier}版
          </p>
        </section>
      )}
      <Payout orgId={orgId} />
    </div>
  );
}

/** 收款开户：平台代收的成交要结算到机构账户，开户后才能选“平台代收” */
function Payout({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const account = useQuery({
    queryKey: ['payout', orgId],
    queryFn: () =>
      call(() => api.GET('/api/v1/orgs/{id}/payout-account', { params: { path: { id: orgId } } })),
    retry: false,
  });
  const apply = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/orgs/{id}/payout-account', {
          params: { path: { id: orgId }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['payout', orgId] }),
  });
  const none = account.isError && account.error instanceof ApiError && account.error.status === 404;
  const a = account.data;
  return (
    <section>
      <h2 className="title text-[1.0625rem]">收款开户</h2>
      {account.isPending ? (
        <Skeleton rows={1} />
      ) : a ? (
        <p className="mt-1 text-sm">
          {a.status === 'READY'
            ? '已开通，买方可以选择平台代收。'
            : a.status === 'PENDING'
              ? '审核中，开通后买方可以选择平台代收。'
              : `已暂停${a.reason ? `：${a.reason}` : ''}。`}
        </p>
      ) : none ? (
        <div className="mt-1 text-sm">
          <p className="text-muted">
            还没开通。开通后，买方可以选“平台代收”：付款先由平台代管，确认交付后结算给你。
          </p>
          <button
            type="button"
            disabled={apply.isPending}
            onClick={() => apply.mutate()}
            className="btn btn-ghost btn-sm mt-2"
          >
            申请开通
          </button>
          {apply.isError && <p className="mt-1 text-zhu">{errorText(apply.error)}</p>}
        </div>
      ) : (
        <ErrorState error={account.error} retry={() => void account.refetch()} />
      )}
    </section>
  );
}

/** 需求收件箱：和本机构品类、地区匹配、还在报价期的需求；匿名需求只显示称呼 */
function Inbox({ orgId }: { orgId: string }) {
  const categories = useCategories();
  const list = useQuery({
    queryKey: ['org-inbox', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/requests', {
          params: { path: { orgId }, query: { pageSize: 50 } },
        }),
      ),
  });
  const [open, setOpen] = useState<string | null>(null);
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  const items = list.data.items;
  if (!items.length)
    return (
      <Empty title="收件箱是空的" body="和你的品类、地区匹配的新需求会出现在这里，也会通知你。" />
    );
  const selected = items.find((r) => r.id === open) ?? items[0];
  return (
    <>
      <ul className="space-y-2 lg:hidden">
        {items.map((r) => (
          <li key={r.id} className="card-flat px-4 py-3 text-sm">
            <button
              type="button"
              onClick={() => setOpen(open === r.id ? null : r.id)}
              className="block w-full text-left"
            >
              <span className="flex items-start justify-between gap-3">
                <span className="font-semibold">
                  {categories.data?.get(r.categoryCode) ?? r.categoryCode}
                  {r.displayName && (
                    <span className="ml-2 font-normal text-muted">{r.displayName}</span>
                  )}
                </span>
                <span className="shrink-0 text-xs font-semibold text-lv-deep">
                  {REQUEST_STATUS[r.status]}
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                数量 {r.quantity} · {r.deliveryDate} 前交付 ·{' '}
                {regionName(r.regionCode) || r.regionCode}
                {r.budgetMax != null && ` · 预算至 ${money(r.budgetMax, r.currency)}`} ·{' '}
                {SHORT_DAY.format(new Date(r.expiresAt))} 截止
              </span>
            </button>
            {open === r.id && <RequestBrief request={r} orgId={orgId} />}
          </li>
        ))}
      </ul>

      <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-start lg:gap-5">
        <div className="card-flat overflow-hidden">
          <div className="border-b border-line bg-surface/60 px-4 py-2 text-xs font-semibold text-muted">
            匹配需求（{items.length}）
          </div>
          <ul className="divide-y divide-line">
            {items.map((r) => {
              const active = selected.id === r.id;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(r.id)}
                    className={clsx(
                      'block w-full border-l-2 px-4 py-3 text-left text-sm transition-colors',
                      active
                        ? 'border-l-navy bg-surface/70'
                        : 'border-l-transparent hover:bg-surface/40',
                    )}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-ink">
                        {categories.data?.get(r.categoryCode) ?? r.categoryCode}
                        {r.displayName && (
                          <span className="ml-2 font-normal text-muted">{r.displayName}</span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-lv-deep">
                        {REQUEST_STATUS[r.status]}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-muted">
                      数量 {r.quantity} · {r.deliveryDate} 前交付 ·{' '}
                      {regionName(r.regionCode) || r.regionCode}
                    </span>
                    <span className="mt-0.5 block text-xs text-faint">
                      {r.budgetMax != null ? `预算至 ${money(r.budgetMax, r.currency)} · ` : ''}
                      {SHORT_DAY.format(new Date(r.expiresAt))} 截止
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="card px-5 py-4 text-sm lg:sticky lg:top-16">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
            <div>
              <p className="title text-lg">
                {categories.data?.get(selected.categoryCode) ?? selected.categoryCode}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {selected.displayName ? `${selected.displayName} · ` : ''}
                数量 {selected.quantity} · {selected.deliveryDate} 前交付 ·{' '}
                {regionName(selected.regionCode) || selected.regionCode}
                {selected.budgetMax != null &&
                  ` · 预算至 ${money(selected.budgetMax, selected.currency)}`}
              </p>
            </div>
            <span className="shrink-0 rounded-[3px] bg-lv-soft px-2 py-0.5 text-xs font-semibold text-lv-deep">
              {REQUEST_STATUS[selected.status]}
            </span>
          </div>
          <RequestBrief key={selected.id} request={selected} orgId={orgId} />
        </div>
      </div>
    </>
  );
}

function RequestBrief({ request, orgId }: { request: MatchingRequest; orgId: string }) {
  const fieldOf = (key: string) => request.templateFields.find((f) => f.key === key);
  return (
    <div className="mt-2">
      <dl className="space-y-1 rounded-[3px] bg-surface px-3 py-2">
        {request.fields.map((a) => (
          <div key={a.key} className="flex gap-2">
            <dt className="w-20 shrink-0 text-muted">{fieldOf(a.key)?.label ?? a.key}</dt>
            <dd className="min-w-0 whitespace-pre-line">{answerText(fieldOf(a.key), a)}</dd>
          </div>
        ))}
      </dl>
      <QuoteForm request={request} orgId={orgId} />
    </div>
  );
}

/** 报价：总价（元）、交期、能否先打样、说明和附件、报价有效期 */
function QuoteForm({ request, orgId }: { request: MatchingRequest; orgId: string }) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [amount, setAmount] = useState('');
  const [days, setDays] = useState('14');
  const [sample, setSample] = useState(false);
  const [notes, setNotes] = useState('');
  // 报价有效期不能晚于需求单的报价截止时间：默认就是截止日，提交时取两者中较早的
  const lastDay = new Date(+new Date(request.expiresAt) + 8 * 3_600_000).toISOString().slice(0, 10);
  const [validUntil, setValidUntil] = useState(lastDay);
  const [files, setFiles] = useState<Uploaded[]>([]);
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/requests/{id}/quotes', {
          params: { path: { id: request.id }, header: { 'Idempotency-Key': key.current } },
          body: {
            providerType: 'ORG',
            providerId: orgId,
            amount: Math.round(Number(amount) * 100),
            currency: request.currency,
            leadTimeDays: Number(days),
            sampleOffered: sample,
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            attachments: files.map((f) => f.id),
            validUntil: new Date(
              Math.min(+new Date(`${validUntil}T23:59:59+08:00`), +new Date(request.expiresAt)),
            ).toISOString(),
          },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['org-quotes', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['org-inbox', orgId] });
    },
  });
  const valid = Number(amount) > 0 && Number(days) >= 1 && validUntil;
  if (send.data)
    return (
      <p className="mt-2 rounded-[3px] bg-lv-soft px-3 py-2 text-lv-deep">
        已报价。买方查看、入围或定标时会通知你，进度在“报价”里。
      </p>
    );
  const box =
    'mt-1 block w-full rounded-[3px] bg-card px-3 text-base font-normal shadow-[0_0_0_1px_var(--color-line)]';
  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block font-semibold">
          总价（元）
          <input
            type="number"
            min={0}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${box} h-11`}
          />
        </label>
        <label className="block font-semibold">
          交期（天）
          <input
            type="number"
            min={1}
            inputMode="numeric"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className={`${box} h-11`}
          />
        </label>
      </div>
      <label className="block font-semibold">
        报价有效到
        <input
          type="date"
          max={lastDay}
          value={validUntil}
          onChange={(e) => setValidUntil(e.target.value)}
          className={`${box} h-11`}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={sample}
          onChange={(e) => setSample(e.target.checked)}
          className="size-4"
        />
        可以先打样
      </label>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="报价说明"
        placeholder="材质、工艺、含不含运费和安装，付款节点。"
        className="block w-full rounded-[3px] bg-card px-3 py-2 text-base shadow-[0_0_0_1px_var(--color-line)]"
      />
      <EvidencePicker
        files={files}
        onChange={setFiles}
        purpose="MATCHING_ATTACHMENT"
        label="添加附件（方案、样图，图片或 PDF）"
        max={10}
      />
      {send.isError && (
        <p className="text-zhu">
          {send.error instanceof ApiError && send.error.code === 'POLICY_DENIED'
            ? '这个月的报价次数用完了，或者会员已到期（见“会员”）。'
            : errorText(send.error)}
        </p>
      )}
      <button
        type="button"
        disabled={!valid || send.isPending}
        onClick={() => send.mutate()}
        className="btn btn-flag"
      >
        {send.isPending ? '提交中…' : '提交报价'}
      </button>
    </div>
  );
}

function OrgQuotes({ orgId }: { orgId: string }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['org-quotes', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/quotes', {
          params: { path: { orgId }, query: { pageSize: 50 } },
        }),
      ),
  });
  const [thread, setThread] = useState<string | null>(null);
  const withdraw = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      call(() =>
        api.POST('/api/v1/quotes/{id}/withdraw', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['org-quotes', orgId] }),
  });
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!list.data.items.length)
    return <Empty title="还没报过价" body="在“需求”里打开一张需求单就能报价。" />;
  return (
    <>
      <ul className="space-y-2 lg:hidden">
        {list.data.items.map((q) => (
          <li key={q.id} className="card-flat px-4 py-3 text-sm">
            <p className="flex items-start justify-between gap-3">
              <span className="font-num text-base font-bold text-navy">
                {money(q.amount, q.currency)}
              </span>
              <span
                className={clsx(
                  'text-xs font-semibold',
                  q.status === 'AWARDED' ? 'text-lv-deep' : 'text-muted',
                )}
              >
                {QUOTE_STATUS[q.status]}
              </span>
            </p>
            <p className="text-xs text-muted">
              交期 {q.leadTimeDays} 天 · 有效到 {SHORT_DAY.format(new Date(q.validUntil))}
            </p>
            <div className="mt-1 flex gap-3">
              <button
                type="button"
                onClick={() => setThread(thread === q.id ? null : q.id)}
                className="inline-flex h-8 items-center gap-1 text-navy"
              >
                <MessageSquare aria-hidden="true" className="size-4" />
                沟通
              </button>
              {(q.status === 'SUBMITTED' || q.status === 'SHORTLISTED') && (
                <button
                  type="button"
                  disabled={withdraw.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: '撤回这份报价？',
                        confirmText: '撤回报价',
                        tone: 'danger',
                      })
                    )
                      withdraw.mutate({ id: q.id, version: q.version });
                  }}
                  className="h-8 text-muted underline underline-offset-2"
                >
                  撤回
                </button>
              )}
            </div>
            {thread === q.id && <QuoteThread quoteId={q.id} />}
          </li>
        ))}
        {withdraw.isError && <p className="text-sm text-zhu">{errorText(withdraw.error)}</p>}
      </ul>

      <div className="hidden lg:block">
        <div className="card-flat overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
                <th className="px-4 py-2.5">报价总价</th>
                <th className="px-4 py-2.5">交期</th>
                <th className="px-4 py-2.5">有效期</th>
                <th className="px-4 py-2.5">状态</th>
                <th className="px-4 py-2.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.data.items.map((q) => (
                <tr key={q.id} className="align-top hover:bg-surface/35">
                  <td className="px-4 py-3 font-num font-bold text-navy">
                    {money(q.amount, q.currency)}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {q.leadTimeDays} 天{q.sampleOffered ? ' · 可先打样' : ''}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {SHORT_DAY.format(new Date(q.validUntil))}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={clsx(
                        'text-xs font-semibold',
                        q.status === 'AWARDED' || q.status === 'SHORTLISTED'
                          ? 'text-lv-deep'
                          : 'text-muted',
                      )}
                    >
                      {QUOTE_STATUS[q.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setThread(thread === q.id ? null : q.id)}
                        className="inline-flex items-center gap-1 font-semibold text-navy hover:underline"
                      >
                        <MessageSquare aria-hidden="true" className="size-4" />
                        {thread === q.id ? '收起沟通' : '沟通'}
                      </button>
                      {(q.status === 'SUBMITTED' || q.status === 'SHORTLISTED') && (
                        <button
                          type="button"
                          disabled={withdraw.isPending}
                          onClick={async () => {
                            if (
                              await confirm({
                                title: '撤回这份报价？',
                                confirmText: '撤回报价',
                                tone: 'danger',
                              })
                            )
                              withdraw.mutate({ id: q.id, version: q.version });
                          }}
                          className="text-muted underline underline-offset-2"
                        >
                          撤回
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {thread && (
          <div className="card mt-4 px-5 py-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <p className="title text-base">报价沟通</p>
              <button
                type="button"
                onClick={() => setThread(null)}
                className="text-xs text-muted hover:text-navy"
              >
                关闭
              </button>
            </div>
            <QuoteThread quoteId={thread} />
          </div>
        )}
        {withdraw.isError && <p className="mt-2 text-sm text-zhu">{errorText(withdraw.error)}</p>}
      </div>
    </>
  );
}

function OrgDeals({ orgId }: { orgId: string }) {
  const list = useQuery({
    queryKey: ['org-deals', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/deals', {
          params: { path: { orgId }, query: { pageSize: 50 } },
        }),
      ),
  });
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!list.data.items.length)
    return (
      <Empty title="还没有成交" body="买方定标后，成交会出现在这里；平台代收的在这里标记交付。" />
    );
  return (
    <>
      <ul className="card-flat divide-y divide-line lg:hidden">
        {list.data.items.map((d) => (
          <li key={d.id}>
            <Link
              href={`/deals/${d.id}?as=provider`}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <span className="font-num font-semibold">{money(d.amount, d.currency)}</span>
              <span className="text-xs text-muted">{DEAL_STATUS[d.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="card-flat hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-surface/60 text-xs font-semibold text-muted">
              <th className="px-4 py-2.5">成交金额</th>
              <th className="px-4 py-2.5">交易模式</th>
              <th className="px-4 py-2.5">状态</th>
              <th className="px-4 py-2.5">时间节点</th>
              <th className="px-4 py-2.5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.data.items.map((d) => {
              const stamp = d.confirmedAt ?? d.deliveredAt ?? d.paidAt ?? d.paymentDeadlineAt;
              return (
                <tr key={d.id} className="hover:bg-surface/35">
                  <td className="px-4 py-3 font-num font-bold text-navy">
                    {money(d.amount, d.currency)}
                  </td>
                  <td className="px-4 py-3 text-muted">{MODE[d.mode].label}</td>
                  <td className="px-4 py-3 font-medium">{DEAL_STATUS[d.status]}</td>
                  <td className="px-4 py-3 font-num text-xs text-muted">
                    {stamp ? DAY.format(new Date(stamp)) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/deals/${d.id}?as=provider`}
                      className="font-semibold text-navy hover:underline"
                    >
                      处理交付 →
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
