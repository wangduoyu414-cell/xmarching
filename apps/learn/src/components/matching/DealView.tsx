'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Paperclip, Star } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { type Deal, DEAL_STATUS, MODE, money } from '@/lib/matching';
import { payMethod, runPayment } from '@/lib/pay';
import { useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/** 平台代收的进度：待付款 → 平台代管 → 已交付 → 已确认 → 已结算 */
const FLOW: Deal['status'][] = [
  'AWAITING_PAYMENT',
  'PAID_HELD',
  'DELIVERED',
  'CONFIRMED',
  'SETTLED',
];

/**
 * 成交（09 §4.5、10 号计划 WP3.4、WP3.5）：只撮合的双方各自确认完成；平台代收的买方付款，
 * 服务方交付，买方确认后结算（到期未确认会自动确认）。有问题可以申请处理。完成后写评价、加署名。
 * `as=provider` 是服务方从机构中心进来时看的操作。
 */
export function DealView({ id, asProvider }: { id: string; asProvider: boolean }) {
  const confirm = useConfirm();
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const deal = useQuery({
    queryKey: ['deal', id],
    queryFn: () => call(() => api.GET('/api/v1/deals/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
    refetchInterval: (q) =>
      q.state.data?.status === 'AWAITING_PAYMENT' || q.state.data?.status === 'CONFIRMED'
        ? 4000
        : false,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['deal', id] });
    void queryClient.invalidateQueries({ queryKey: ['my-deals'] });
  };
  const [qr, setQr] = useState<string | null>(null);
  const pay = useMutation({
    mutationFn: async () => {
      const payment = await call(() =>
        api.POST('/api/v1/deals/{id}/pay', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { method: payMethod(), returnUrl: window.location.href },
        }),
      );
      setQr(await runPayment(payment, refresh));
      if (payment.action === 'NONE') refresh();
    },
  });
  const simple = useMutation({
    mutationFn: (action: 'confirm' | 'cancel' | 'dispute') => {
      const d = deal.data!;
      const init = { params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } } };
      return call(() =>
        action === 'confirm'
          ? api.POST('/api/v1/deals/{id}/confirm', { ...init, body: { version: d.version } })
          : action === 'cancel'
            ? api.POST('/api/v1/deals/{id}/cancel', {
                ...init,
                body: { version: d.version, reason: asProvider ? '服务方取消' : '买方取消' },
              })
            : api.POST('/api/v1/deals/{id}/dispute', {
                ...init,
                body: { version: d.version, reason: disputeText.trim() },
              }),
      );
    },
    onSuccess: () => {
      setDisputing(false);
      refresh();
    },
  });
  const openFile = useMutation({
    mutationFn: async (fileId: string) => {
      const file = await call(() =>
        api.GET('/api/v1/deals/{id}/files/{fileId}', { params: { path: { id, fileId } } }),
      );
      if (file.url) window.open(file.url, '_blank', 'noopener,noreferrer');
    },
  });
  const [disputing, setDisputing] = useState(false);
  const [disputeText, setDisputeText] = useState('');

  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后查看成交进度。" />;
  if (deal.isError)
    return (
      <main>
        <AppBar title="成交" back="/requests" />
        <ErrorState error={deal.error} retry={() => void deal.refetch()} />
      </main>
    );
  if (!deal.data) return <Skeleton rows={3} />;
  const d = deal.data;
  const platform = d.mode === 'PLATFORM_PAY';
  const step = FLOW.indexOf(d.status === 'COMPLETED' ? 'CONFIRMED' : d.status);
  const myConfirm = asProvider ? d.providerConfirmedAt : d.buyerConfirmedAt;
  const done = ['COMPLETED', 'SETTLED'].includes(d.status);

  return (
    <main className="pb-10">
      <AppBar title="成交" back={asProvider ? '/org' : '/requests'} />
      <section className="px-4 pt-4">
        <div className="card px-4 py-4">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-num text-2xl font-bold text-navy">
              {money(d.amount, d.currency)}
            </span>
            <span className="text-sm font-semibold text-navy">{DEAL_STATUS[d.status]}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {MODE[d.mode].label}：{MODE[d.mode].hint}
          </p>
          {platform && d.commissionAmount > 0 && (
            <p className="mt-1 text-xs text-faint">
              平台服务费 {money(d.commissionAmount, d.currency)}（
              {(d.commissionRate * 100).toFixed(1)}%）
            </p>
          )}
          {platform && step >= 0 && (
            <ol className="mt-4 flex gap-1">
              {FLOW.map((s, i) => (
                <li key={s} className="flex-1">
                  <span
                    className={clsx('block h-1 rounded-full', i <= step ? 'bg-navy' : 'bg-line')}
                  />
                  <span
                    className={clsx(
                      'mt-1 block text-[0.6875rem]',
                      i <= step ? 'text-navy' : 'text-faint',
                    )}
                  >
                    {DEAL_STATUS[s].split('，')[0]}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <dl className="mt-3 space-y-1 text-xs text-muted">
            {d.paymentDeadlineAt && d.status === 'AWAITING_PAYMENT' && (
              <div>付款截止：{TIME.format(new Date(d.paymentDeadlineAt))}</div>
            )}
            {d.paidAt && <div>付款时间：{TIME.format(new Date(d.paidAt))}</div>}
            {d.deliveredAt && <div>交付时间：{TIME.format(new Date(d.deliveredAt))}</div>}
            {d.autoConfirmAt && d.status === 'DELIVERED' && (
              <div>到 {TIME.format(new Date(d.autoConfirmAt))} 还没确认会自动确认</div>
            )}
            {d.cancelReason && <div>取消原因：{d.cancelReason}</div>}
          </dl>
          {d.deliveryNote && (
            <div className="mt-3 rounded-[3px] bg-surface px-3 py-2 text-sm">
              <p className="font-semibold">交付说明</p>
              <p className="mt-1 whitespace-pre-line">{d.deliveryNote}</p>
              {d.attachmentIds.length > 0 && (
                <p className="mt-1 flex flex-wrap gap-3 text-xs">
                  {d.attachmentIds.map((f, i) => (
                    <button
                      key={f}
                      type="button"
                      disabled={openFile.isPending}
                      onClick={() => openFile.mutate(f)}
                      className="inline-flex items-center gap-1 text-navy underline underline-offset-2 disabled:opacity-50"
                    >
                      <Paperclip aria-hidden="true" className="size-3.5" />
                      交付文件 {i + 1}
                    </button>
                  ))}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 买方 */}
        {!asProvider && (
          <div className="mt-4 flex flex-wrap gap-2">
            {platform && d.status === 'AWAITING_PAYMENT' && (
              <button
                type="button"
                disabled={pay.isPending}
                onClick={() => pay.mutate()}
                className="btn btn-flag"
              >
                付款 {money(d.amount, d.currency)}
              </button>
            )}
            {platform && d.status === 'DELIVERED' && (
              <button
                type="button"
                disabled={simple.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: '确认已收到并验收？',
                      body: '确认后平台会把款项结算给对方。',
                      confirmText: '确认收货',
                    })
                  )
                    simple.mutate('confirm');
                }}
                className="btn btn-flag"
              >
                确认收货
              </button>
            )}
          </div>
        )}
        {/* 服务方 */}
        {asProvider &&
          d.status === (platform ? 'PAID_HELD' : 'AWARDED') &&
          !d.cancelRequestedBy && <Deliver deal={d} onDone={refresh} />}
        {!asProvider && d.status === (platform ? 'PAID_HELD' : 'AWARDED') && (
          <p className="mt-4 text-sm text-muted">等对方交付；对方标记“已交付”后，你再验收确认。</p>
        )}
        {platform && d.status === 'CONFIRMED' && (
          <p className="mt-4 text-sm text-muted">
            已确认验收，平台正在结算分账，完成后会在这里开放评价与署名入口。
          </p>
        )}
        {/* 只撮合：交付后双方各自确认，两边都确认才算完成 */}
        {!platform && d.status === 'DELIVERED' && (
          <div className="mt-4">
            {myConfirm ? (
              <p className="text-sm text-muted">你已确认完成，等对方确认。</p>
            ) : (
              <button
                type="button"
                disabled={simple.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: '确认这次合作已经完成？',
                      body: '双方都确认后，成交记为完成。',
                      confirmText: '确认已完成',
                    })
                  )
                    simple.mutate('confirm');
                }}
                className="btn btn-flag"
              >
                确认已完成
              </button>
            )}
          </div>
        )}
        {qr && (
          <div className="mt-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- 付款二维码是本地生成的 data URL */}
            <img src={qr} alt="付款二维码" className="mx-auto size-60" />
            <p className="mt-2 text-sm text-muted">用微信扫码付款，付完这里会自动更新。</p>
          </div>
        )}
        {(['AWARDED', 'AWAITING_PAYMENT', 'PAID_HELD', 'DELIVERED'] as Deal['status'][]).includes(
          d.status,
        ) && (
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            {(['PAID_HELD', 'DELIVERED'] as Deal['status'][]).includes(d.status) && !disputing && (
              <button
                type="button"
                onClick={() => setDisputing(true)}
                className="text-muted underline underline-offset-4"
              >
                有问题，申请处理
              </button>
            )}
            {(['AWARDED', 'AWAITING_PAYMENT'] as Deal['status'][]).includes(d.status) && (
              <button
                type="button"
                disabled={simple.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: '取消这次成交？',
                      confirmText: '取消成交',
                      cancelText: '再想想',
                      tone: 'danger',
                    })
                  )
                    simple.mutate('cancel');
                }}
                className="text-muted underline underline-offset-4"
              >
                取消成交
              </button>
            )}
          </div>
        )}
        {disputing && (
          <div className="mt-3 rounded-[3px] bg-surface px-3 py-3">
            <textarea
              value={disputeText}
              onChange={(e) => setDisputeText(e.target.value)}
              rows={3}
              maxLength={2000}
              aria-label="遇到的问题"
              placeholder="说明遇到的问题：没按期交付、和约定不符……平台会联系双方处理，款项先不结算。"
              className="block w-full rounded-[3px] bg-card px-3 py-2 text-base"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={!disputeText.trim() || simple.isPending}
                onClick={() => simple.mutate('dispute')}
                className="btn btn-flag btn-sm"
              >
                提交
              </button>
              <button
                type="button"
                onClick={() => setDisputing(false)}
                className="btn btn-ghost btn-sm"
              >
                取消
              </button>
            </div>
          </div>
        )}
        {(pay.isError || simple.isError) && (
          <p className="mt-2 text-sm text-zhu">{errorText(pay.error ?? simple.error)}</p>
        )}
      </section>

      {done && (
        <section className="px-4 pt-6">
          <h2 className="title text-[1.0625rem]">接下来</h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {d.nextSteps.includes('ADD_CREDIT') && (
              <li>
                · 把这次合作加入节目的演职员表（带“经成交核验”标记）：
                <Link href="/manage" className="ml-1 text-navy underline underline-offset-2">
                  去学校与乐团管理
                </Link>
              </li>
            )}
            {d.nextSteps.includes('ADD_TEAM_GEAR') && <li>· 如果是装备，可以加到本团装备墙。</li>}
          </ul>
          {!asProvider && d.nextSteps.includes('WRITE_REVIEW') && <Reviews dealId={d.id} />}
        </section>
      )}
    </main>
  );
}

function Deliver({ deal, onDone }: { deal: Deal; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const deliver = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/deals/{id}/deliver', {
          params: { path: { id: deal.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { note: note.trim(), attachmentIds: files.map((f) => f.id), version: deal.version },
        }),
      ),
    onSuccess: onDone,
  });
  return (
    <div className="card mt-4 px-4 py-4">
      <p className="font-semibold">标记已交付</p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="交付说明"
        placeholder="交付了什么、怎么验收，物流单号或文件说明。"
        className="mt-2 block w-full rounded-[3px] bg-surface px-3 py-2 text-base"
      />
      <div className="mt-2">
        <EvidencePicker
          files={files}
          onChange={setFiles}
          purpose="MATCHING_ATTACHMENT"
          label="添加交付文件"
          max={10}
        />
      </div>
      {deliver.isError && <p className="mt-2 text-sm text-zhu">{errorText(deliver.error)}</p>}
      <button
        type="button"
        disabled={!note.trim() || deliver.isPending}
        onClick={() => deliver.mutate()}
        className="btn btn-flag mt-3"
      >
        提交交付
      </button>
    </div>
  );
}

const ASPECTS = [
  ['quality', '质量'],
  ['timeliness', '准时'],
  ['communication', '沟通'],
  ['value', '性价比'],
] as const;

/** 评价：四项各 1–5 星加文字；对方可以回复，评价先审核再公开 */
function Reviews({ dealId }: { dealId: string }) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['deal-reviews', dealId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/deals/{id}/reviews', {
          params: { path: { id: dealId }, query: { pageSize: 20 } },
        }),
      ),
  });
  const [scores, setScores] = useState<Record<(typeof ASPECTS)[number][0], number>>({
    quality: 0,
    timeliness: 0,
    communication: 0,
    value: 0,
  });
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/deals/{id}/reviews', {
          params: { path: { id: dealId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { ...scores, text: text.trim() },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['deal-reviews', dealId] }),
  });
  const mine = list.data?.items[0];
  if (list.isPending) return <Skeleton rows={1} />;
  if (mine)
    return (
      <div className="card-flat mt-3 px-4 py-3 text-sm">
        <p className="font-semibold">
          你的评价
          {mine.status === 'PENDING_REVIEW' && (
            <span className="ml-2 text-xs font-normal text-teng-text">审核中</span>
          )}
        </p>
        <p className="mt-1 text-xs text-muted">
          {ASPECTS.map(([k, label]) => `${label} ${mine[k]}`).join(' · ')}
        </p>
        <p className="mt-1 whitespace-pre-line">{mine.text}</p>
        {mine.reply && (
          <p className="mt-2 rounded-[3px] bg-surface px-3 py-2 text-xs">对方回复：{mine.reply}</p>
        )}
      </div>
    );
  const valid = Object.values(scores).every((v) => v > 0) && text.trim().length >= 5;
  return (
    <div className="card mt-3 px-4 py-4">
      <p className="font-semibold">写评价</p>
      <div className="mt-2 space-y-2">
        {ASPECTS.map(([k, label]) => (
          <div key={k} className="flex items-center gap-3">
            <span className="w-14 text-sm text-muted">{label}</span>
            <div role="radiogroup" aria-label={label} className="flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={scores[k] === n}
                  aria-label={`${n} 星`}
                  onClick={() => setScores((s) => ({ ...s, [k]: n }))}
                  className="grid size-9 place-items-center"
                >
                  <Star
                    aria-hidden="true"
                    className={clsx(
                      'size-5',
                      n <= scores[k] ? 'fill-teng text-teng' : 'text-line-strong',
                    )}
                  />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        aria-label="评价内容"
        placeholder="说说实际体验：做得怎么样、有没有按期、沟通是否顺畅。"
        className="mt-3 block w-full rounded-[3px] bg-surface px-3 py-2 text-base"
      />
      {send.isError && <p className="mt-2 text-sm text-zhu">{errorText(send.error)}</p>}
      <button
        type="button"
        disabled={!valid || send.isPending}
        onClick={() => send.mutate()}
        className="btn btn-flag mt-3"
      >
        提交评价
      </button>
    </div>
  );
}
