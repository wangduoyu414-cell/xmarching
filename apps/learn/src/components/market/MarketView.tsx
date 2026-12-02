'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { KIND, type License, LICENSE_STATUS, type MarketItem } from '@/lib/market';
import { money } from '@/lib/matching';
import { payMethod, runPayment } from '@/lib/pay';
import { useMe } from '@/lib/session';
import { useScopes, workScopes } from '@/lib/teach';

/**
 * 创作者市场（09 §4.6）：按类别看作品；买的是某支乐团某个赛季的使用授权，下载的文件带水印码。
 * 未成年人购买要家长同意。下面是“我的授权”：付款、下载。
 */
export function MarketView() {
  const { me, loading } = useMe();
  const [kind, setKind] = useState<MarketItem['kind'] | 'ALL'>('ALL');
  const items = useQuery({
    queryKey: ['market-items'],
    queryFn: () =>
      call(() => api.GET('/api/v1/market/items', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
  const [open, setOpen] = useState<string | null>(null);
  const list = (items.data?.items ?? []).filter((i) => kind === 'ALL' || i.kind === kind);
  return (
    <main className="pb-10">
      <AppBar title="作品市场" back="/me" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后购买队形、乐谱、训练计划等作品的使用授权。" />
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto px-4 pt-3">
            {(['ALL', ...Object.keys(KIND)] as (MarketItem['kind'] | 'ALL')[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={clsx(
                  'h-9 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                  kind === k
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {k === 'ALL' ? '全部' : KIND[k]}
              </button>
            ))}
          </div>
          {items.isPending ? (
            <Skeleton rows={2} />
          ) : items.isError ? (
            <ErrorState error={items.error} retry={() => void items.refetch()} />
          ) : list.length ? (
            <ul className="mt-3 space-y-2 px-4">
              {list.map((i) => (
                <li key={i.id} className="card-flat px-4 py-3 text-sm">
                  <button
                    type="button"
                    onClick={() => setOpen(open === i.id ? null : i.id)}
                    className="block w-full text-left"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-semibold">{i.title}</span>
                        <span className="text-xs text-muted">
                          {KIND[i.kind]} · {i.creatorName} · {i.fileCount} 个文件
                        </span>
                      </span>
                      <span className="shrink-0 font-num font-bold text-navy">
                        {money(i.price, i.currency)}
                      </span>
                    </span>
                  </button>
                  {open === i.id && <Buy item={i} me={me} />}
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="这一类还没有作品" body="创作者在创作中心上架，审核通过后出现在这里。" />
          )}
          <Licenses />
        </>
      )}
    </main>
  );
}

function Buy({ item, me }: { item: MarketItem; me: Me }) {
  const queryClient = useQueryClient();
  const scopes = useScopes(me);
  const teams = workScopes(scopes.data ?? []).filter((s) => s.type === 'TEAM');
  const season = useQuery({
    queryKey: ['season-current'],
    queryFn: () => call(() => api.GET('/api/v1/seasons/current')),
    staleTime: 60 * 60_000,
  });
  const bindings = useQuery({
    queryKey: ['guardian-bindings'],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-bindings')),
    enabled: me.isMinor,
  });
  const [teamId, setTeamId] = useState('');
  const team = teamId || teams[0]?.id || '';
  const body = () => ({
    itemVersion: item.version,
    teamId: team,
    seasonId: season.data!.id,
    expectedAmount: item.price,
  });
  const buy = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/market/items/{id}/purchase', {
          params: { path: { id: item.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: body(),
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-licenses'] }),
  });
  const guardian = (Array.isArray(bindings.data) ? bindings.data : []).find(
    (b) => b.status === 'APPROVED',
  );
  const ask = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/market/items/{id}/consent', {
          params: { path: { id: item.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { ...body(), guardianUserId: guardian!.guardianUserId },
        }),
      ),
  });
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <p className="whitespace-pre-line leading-relaxed">{item.description}</p>
      {!teams.length ? (
        <p className="text-muted">
          授权按乐团和赛季购买：需要你在一支乐团担任管理员、教练或声部长。
        </p>
      ) : (
        <>
          {teams.length > 1 && (
            <select
              value={team}
              onChange={(e) => setTeamId(e.target.value)}
              aria-label="给哪支乐团买"
              className="h-10 w-full rounded-[3px] bg-surface px-2"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <p className="text-xs text-muted">
            授权给 {teams.find((t) => t.id === team)?.name} · {season.data?.name ?? '本赛季'}
            ；下载的文件带水印码，只限这支乐团本赛季使用。
          </p>
          {me.isMinor ? (
            ask.data ? (
              <p className="text-teng-deep">已请家长同意，同意后回来购买。</p>
            ) : guardian ? (
              <button
                type="button"
                disabled={ask.isPending || !season.data}
                onClick={() => ask.mutate()}
                className="btn btn-ghost btn-sm"
              >
                请家长同意购买
              </button>
            ) : (
              <p className="text-muted">未成年人购买要家长同意，先请家长在学堂里绑定你。</p>
            )
          ) : buy.data ? (
            <p className="text-lv-deep">已下单，在下面“我的授权”里付款。</p>
          ) : (
            <button
              type="button"
              disabled={buy.isPending || !season.data}
              onClick={() => buy.mutate()}
              className="btn btn-flag btn-sm"
            >
              购买授权 {money(item.price, item.currency)}
            </button>
          )}
          {(buy.isError || ask.isError) && (
            <p className="text-zhu">
              {(() => {
                const error = buy.error ?? ask.error;
                const reason =
                  error instanceof ApiError
                    ? (error.details as { reason?: string } | undefined)?.reason
                    : undefined;
                return reason === 'CREATOR_PAYOUT_NOT_READY'
                  ? '作者的收款信息还没完善，暂时不能购买。'
                  : errorText(error);
              })()}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Licenses() {
  const list = useQuery({
    queryKey: ['my-licenses'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/licenses', { params: { query: { pageSize: 50 } } })),
  });
  if (!list.data?.items.length) return null;
  return (
    <section className="px-4 pt-6">
      <h2 className="title text-[1.0625rem]">我的授权</h2>
      <ul className="mt-2 space-y-2">
        {list.data.items.map((l) => (
          <LicenseRow key={l.id} l={l} />
        ))}
      </ul>
    </section>
  );
}

function LicenseRow({ l }: { l: License }) {
  const queryClient = useQueryClient();
  const [qr, setQr] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['my-licenses'] });
  const pay = useMutation({
    mutationFn: async () => {
      const payment = await call(() =>
        api.POST('/api/v1/licenses/{id}/pay', {
          params: { path: { id: l.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { method: payMethod(), returnUrl: window.location.href },
        }),
      );
      setQr(await runPayment(payment, refresh));
      if (payment.action === 'NONE') refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/licenses/{id}/cancel', {
          params: { path: { id: l.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: l.version },
        }),
      ),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async () => {
      const file = await call(() =>
        api.GET('/api/v1/licenses/{id}/download', { params: { path: { id: l.id } } }),
      );
      if (!file.url) throw new Error('下载链接暂时不可用');
      window.open(file.url, '_blank', 'noopener,noreferrer');
    },
  });
  return (
    <li className="card-flat px-4 py-3 text-sm">
      <p className="flex items-start justify-between gap-3">
        <span className="font-semibold">{l.title}</span>
        <span
          className={clsx(
            'shrink-0 text-xs font-semibold',
            l.status === 'ACTIVE' ? 'text-lv-deep' : 'text-muted',
          )}
        >
          {LICENSE_STATUS[l.status]}
        </span>
      </p>
      <p className="text-xs text-muted">
        {money(l.amount, l.currency)} · 水印码 <span className="font-num">{l.watermarkCode}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        {l.status === 'PENDING_PAYMENT' && (
          <>
            <button
              type="button"
              disabled={pay.isPending}
              onClick={() => pay.mutate()}
              className="btn btn-flag btn-sm"
            >
              付款
            </button>
            <button
              type="button"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
              className="h-9 px-2 text-muted"
            >
              取消
            </button>
          </>
        )}
        {l.status === 'ACTIVE' && (
          <button
            type="button"
            disabled={download.isPending}
            onClick={() => download.mutate()}
            className="inline-flex h-9 items-center gap-1 font-semibold text-navy disabled:opacity-50"
          >
            <Download aria-hidden="true" className="size-4" />
            {download.isPending ? '准备下载…' : '下载授权文件'}
          </button>
        )}
      </div>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element -- 付款二维码是本地生成的 data URL
        <img src={qr} alt="付款二维码" className="mt-2 size-48" />
      )}
      {(pay.isError || cancel.isError || download.isError) && (
        <p className="mt-1 text-xs text-zhu">
          {errorText(pay.error ?? cancel.error ?? download.error)}
        </p>
      )}
    </li>
  );
}
