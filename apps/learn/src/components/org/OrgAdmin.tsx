'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { useRef, useState } from 'react';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { money } from '@/lib/matching';
import {
  ANALYTICS,
  DAY,
  i18nName,
  type OrgCenter,
  type OrgMember,
  type OrgProduct,
  ROLE,
  SUBSCRIPTION_STATUS,
} from '@/lib/org';
import { useConfirm } from '@xmarching/community-ui';

/** 产品：名称、介绍、价格（可不填）、图片；“N 支乐团在用”来自装备墙 */
export function Products({ orgId }: { orgId: string }) {
  const list = useQuery({
    queryKey: ['org-products', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/products', {
          params: { path: { orgId }, query: { pageSize: 100 } },
        }),
      ),
  });
  const [editing, setEditing] = useState<OrgProduct | 'new' | null>(null);
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  return (
    <div>
      {!editing && (
        <button type="button" onClick={() => setEditing('new')} className="btn btn-flag btn-sm">
          添加产品
        </button>
      )}
      {editing && (
        <ProductForm
          orgId={orgId}
          product={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      )}
      {list.data.items.length ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {list.data.items.map((p) => (
            <li key={p.id} className="card-flat flex gap-3 px-3 py-3 text-sm">
              {p.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element -- 产品图来自 CDN
                <img
                  src={p.images[0].url}
                  alt=""
                  className="size-16 shrink-0 rounded-[3px] object-cover"
                />
              ) : (
                <span className="grid size-16 shrink-0 place-items-center rounded-[3px] bg-surface text-xl font-semibold text-navy">
                  {[...i18nName(p.name)][0]}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{i18nName(p.name)}</span>
                <span className="text-xs text-muted">
                  {p.price ? money(p.price.amount, p.price.currency) : '价格面议'} · {p.teamCount}{' '}
                  支乐团在用
                  {!p.enabled && ' · 已下架'}
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="mt-1 block text-xs font-semibold text-navy underline underline-offset-2"
                >
                  编辑
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        !editing && (
          <Empty
            title="还没有产品"
            body="产品会显示在官网的机构页上；乐团把它加到装备墙后，显示“N 支乐团在用”。"
          />
        )
      )}
    </div>
  );
}

function ProductForm({
  orgId,
  product,
  onDone,
}: {
  orgId: string;
  product: OrgProduct | null;
  onDone: () => void;
}) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [name, setName] = useState(product ? i18nName(product.name) : '');
  const [desc, setDesc] = useState(product ? i18nName(product.description ?? {}) : '');
  const [price, setPrice] = useState(product?.price ? String(product.price.amount / 100) : '');
  const [enabled, setEnabled] = useState(product?.enabled ?? true);
  const [images, setImages] = useState<Uploaded[]>(
    (product?.imageFileIds ?? []).map((id, i) => ({ id, name: `图片 ${i + 1}` })),
  );
  const done = () => {
    void queryClient.invalidateQueries({ queryKey: ['org-products', orgId] });
    onDone();
  };
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: { 'zh-CN': name.trim() },
        ...(desc.trim() ? { description: { 'zh-CN': desc.trim() } } : {}),
        imageFileIds: images.map((f) => f.id),
        price: price.trim() ? { amount: Math.round(Number(price) * 100), currency: 'CNY' } : null,
        enabled,
      };
      return call(() =>
        product
          ? api.PATCH('/api/v1/org-center/{orgId}/products/{id}', {
              params: {
                path: { orgId, id: product.id },
                header: { 'Idempotency-Key': idempotencyKey() },
              },
              body: { ...body, version: product.version },
            })
          : api.POST('/api/v1/org-center/{orgId}/products', {
              params: { path: { orgId }, header: { 'Idempotency-Key': key.current } },
              body,
            }),
      );
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: () =>
      call(() =>
        api.DELETE('/api/v1/org-center/{orgId}/products/{id}', {
          params: {
            path: { orgId, id: product!.id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
        }),
      ),
    onSuccess: done,
  });
  const box = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  return (
    <div className="card mt-3 space-y-3 px-4 py-4 text-sm">
      <label className="block font-semibold">
        名称
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          className={`${box} h-11`}
        />
      </label>
      <label className="block font-semibold">
        介绍
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          rows={3}
          maxLength={2000}
          className={`${box} py-2`}
        />
      </label>
      <label className="block font-semibold">
        价格（元，可不填，不填显示“面议”）
        <input
          type="number"
          min={0}
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className={`${box} h-11`}
        />
      </label>
      <EvidencePicker
        files={images}
        onChange={setImages}
        purpose="ORG_PRODUCT_IMAGE"
        label="添加图片"
        max={6}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="size-4"
        />
        在机构页上显示
      </label>
      {(save.isError || remove.isError) && (
        <p className="text-zhu">
          {(() => {
            const error = save.error ?? remove.error;
            return error instanceof ApiError && error.code === 'POLICY_DENIED'
              ? '产品数量到了会员上限（见“会员”）。'
              : errorText(error);
          })()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!name.trim() || save.isPending}
          onClick={() => save.mutate()}
          className="btn btn-flag btn-sm"
        >
          保存
        </button>
        <button type="button" onClick={onDone} className="btn btn-ghost btn-sm">
          取消
        </button>
        {product && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={async () => {
              if (
                await confirm({
                  title: '删除这个产品？',
                  body: '装备墙上的记录不受影响。',
                  confirmText: '删除',
                  tone: 'danger',
                })
              )
                remove.mutate();
            }}
            className="h-9 px-2 text-muted"
          >
            删除
          </button>
        )}
      </div>
    </div>
  );
}

/** 成员：负责人、管理员、成员；可以改角色和职务、移出机构（席位数见会员权益） */
export function Members({ orgId }: { orgId: string }) {
  const list = useQuery({
    queryKey: ['org-members', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/members', {
          params: { path: { orgId }, query: { pageSize: 50 } },
        }),
      ),
  });
  if (list.isPending) return <Skeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  return (
    <div>
      <ul className="card-flat divide-y divide-line">
        {list.data.items.map((m) => (
          <MemberRow key={m.id} m={m} orgId={orgId} />
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        邀请新成员需要对方先注册学堂账号；邀请入口随成员邀请上线。
      </p>
    </div>
  );
}

function MemberRow({ m, orgId }: { m: OrgMember; orgId: string }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(m.title ?? '');
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['org-members', orgId] });
  const patch = useMutation({
    mutationFn: (body: { role?: OrgMember['role']; title?: string }) =>
      call(() =>
        api.PATCH('/api/v1/org-center/{orgId}/members/{id}', {
          params: { path: { orgId, id: m.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { ...body, version: m.version },
        }),
      ),
    onSuccess: refresh,
  });
  const revoke = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/org-center/{orgId}/members/{id}/revoke', {
          params: { path: { orgId, id: m.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: m.version },
        }),
      ),
    onSuccess: refresh,
  });
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title !== (m.title ?? '') && patch.mutate({ title })}
        maxLength={40}
        aria-label="职务"
        placeholder="职务"
        className="h-9 min-w-0 flex-1 rounded-[3px] bg-surface px-2"
      />
      <select
        value={m.role}
        disabled={patch.isPending || m.status !== 'ACTIVE'}
        onChange={(e) => patch.mutate({ role: e.target.value as OrgMember['role'] })}
        aria-label="角色"
        className="h-9 rounded-[3px] bg-surface px-2"
      >
        {(Object.keys(ROLE) as OrgMember['role'][]).map((r) => (
          <option key={r} value={r}>
            {ROLE[r]}
          </option>
        ))}
      </select>
      <span className="text-xs text-muted">
        {m.status === 'ACTIVE' ? '在职' : m.status === 'INVITED' ? '已邀请' : '已移出'}
      </span>
      {m.status === 'ACTIVE' && m.role !== 'OWNER' && (
        <button
          type="button"
          disabled={revoke.isPending}
          onClick={async () => {
            if (
              await confirm({ title: '把这位成员移出机构？', confirmText: '移出', tone: 'danger' })
            )
              revoke.mutate();
          }}
          className="h-9 px-1 text-muted underline underline-offset-2"
        >
          移出
        </button>
      )}
      {(patch.isError || revoke.isError) && (
        <p className="basis-full text-xs text-zhu">{errorText(patch.error ?? revoke.error)}</p>
      )}
    </li>
  );
}

/** 会员：套餐和权益、开通与付款、发票申请。线上付款未开通时，线下转账由运营确认 */
export function Membership({
  orgId,
  subscription,
}: {
  orgId: string;
  subscription: OrgCenter['subscription'];
}) {
  const queryClient = useQueryClient();
  const plans = useQuery({
    queryKey: ['org-plans'],
    queryFn: () => call(() => api.GET('/api/v1/org-plans')),
  });
  const history = useQuery({
    queryKey: ['org-subscriptions', orgId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/subscriptions', {
          params: { path: { orgId }, query: { pageSize: 20 } },
        }),
      ),
  });
  const options = useQuery({
    queryKey: ['payment-options', 'ORG_SUBSCRIPTION'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/payment-options', {
          params: { query: { businessType: 'ORG_SUBSCRIPTION' } },
        }),
      ),
  });
  const subscribe = useMutation({
    mutationFn: ({
      planId,
      promotionId,
      amount,
    }: {
      planId: string;
      promotionId?: string;
      amount: number;
    }) =>
      call(() =>
        api.POST('/api/v1/org-center/{orgId}/subscriptions', {
          params: { path: { orgId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { planId, ...(promotionId ? { promotionId } : {}), expectedAmount: amount },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['org-subscriptions', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['org-center', orgId] });
    },
  });
  const online = options.data?.mode !== 'OFF' && (options.data?.methods.length ?? 0) > 0;
  return (
    <div className="space-y-5 text-sm">
      {subscription && (
        <section className="card-flat px-4 py-3">
          <p className="font-semibold">当前会员 · {SUBSCRIPTION_STATUS[subscription.status]}</p>
          <p className="mt-0.5 text-xs text-muted">
            {DAY.format(new Date(subscription.startAt))} –{' '}
            {DAY.format(new Date(subscription.endAt))}
            {subscription.graceUntil &&
              ` · 宽限到 ${DAY.format(new Date(subscription.graceUntil))}`}
          </p>
        </section>
      )}
      <section>
        <h2 className="title text-[1.0625rem]">套餐</h2>
        {plans.isPending ? (
          <Skeleton rows={1} />
        ) : plans.isError ? (
          <ErrorState error={plans.error} retry={() => void plans.refetch()} />
        ) : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {plans.data.map((o) => (
              <li key={o.plan.id} className="card px-4 py-4">
                <p className="font-semibold">{o.plan.name}</p>
                <p className="mt-1 font-num text-xl font-bold text-navy">
                  {money(o.payableAmount, o.plan.currency)}
                  <span className="ml-1 text-xs font-normal text-muted">
                    / {o.durationMonths} 个月
                  </span>
                </p>
                {o.payableAmount < o.plan.annualPrice && (
                  <p className="text-xs text-muted line-through">
                    {money(o.plan.annualPrice, o.plan.currency)}
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  每月报价 {o.plan.benefits.monthlyQuotes} 次 · 产品 {o.plan.benefits.products} 个 ·
                  成员 {o.plan.benefits.memberSeats} 人 · 每周品牌内容{' '}
                  {o.plan.benefits.weeklyBrandPosts} 条 · 数据
                  {ANALYTICS[o.plan.benefits.analyticsTier]}版
                  {o.plan.benefits.publishOpportunities && ' · 可发机会'}
                </p>
                {o.promotions[0] && (
                  <p className="mt-1 text-xs font-semibold text-teng-text">
                    {o.promotions[0].name}
                  </p>
                )}
                <button
                  type="button"
                  disabled={subscribe.isPending}
                  onClick={() =>
                    subscribe.mutate({
                      planId: o.plan.id,
                      promotionId: o.appliedPromotionId,
                      amount: o.payableAmount,
                    })
                  }
                  className="btn btn-flag btn-sm mt-3"
                >
                  {subscription?.status === 'ACTIVE' ? '续费' : '开通'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {subscribe.isError && <p className="mt-2 text-zhu">{errorText(subscribe.error)}</p>}
        {!online && (
          <p className="mt-2 text-xs text-muted">
            线上付款还没开通：开通后请线下转账，运营确认到账后会员生效。
          </p>
        )}
      </section>
      {history.data && history.data.items.length > 0 && (
        <section>
          <h2 className="title text-[1.0625rem]">开通记录与发票</h2>
          <ul className="card-flat mt-2 divide-y divide-line">
            {history.data.items.map((s) => (
              <SubscriptionRow
                key={s.id}
                s={s}
                online={online}
                methods={options.data?.methods ?? []}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Subscription = NonNullable<OrgCenter['subscription']>;

function SubscriptionRow({
  s,
  online,
  methods,
}: {
  s: Subscription;
  online: boolean;
  methods: string[];
}) {
  const [invoicing, setInvoicing] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const pay = useMutation({
    mutationFn: async () => {
      const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
      const wx = /MicroMessenger/i.test(navigator.userAgent);
      const method = (
        wx && methods.includes('JSAPI')
          ? 'JSAPI'
          : mobile
            ? methods.includes('H5')
              ? 'H5'
              : 'WAP'
            : methods.includes('NATIVE')
              ? 'NATIVE'
              : 'PC'
      ) as 'JSAPI' | 'H5' | 'NATIVE' | 'PC' | 'WAP';
      const p = await call(() =>
        api.POST('/api/v1/org-subscriptions/{id}/pay', {
          params: { path: { id: s.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { method, returnUrl: window.location.href },
        }),
      );
      if (p.channelMode === 'MOCK' && p.mockUrl) return void window.location.assign(p.mockUrl);
      const c = p.checkout;
      if (c?.kind === 'redirect' && c.url) return void window.location.assign(c.url);
      if (c?.kind === 'qr' && c.url) {
        const encoder = await import('qrcode');
        setQr(await encoder.toDataURL(c.url, { width: 240, margin: 3 }));
      }
    },
  });
  return (
    <li className="px-4 py-3">
      <p className="flex items-center justify-between gap-3">
        <span>
          <span className="font-num font-semibold">{money(s.payAmount, s.currency)}</span>
          <span className="ml-2 text-xs text-muted">
            {DAY.format(new Date(s.startAt))} – {DAY.format(new Date(s.endAt))}
            {s.paidOffline && ' · 线下付款'}
          </span>
        </span>
        <span
          className={clsx(
            'text-xs font-semibold',
            s.status === 'ACTIVE' ? 'text-lv-deep' : 'text-muted',
          )}
        >
          {SUBSCRIPTION_STATUS[s.status]}
        </span>
      </p>
      <div className="mt-1 flex gap-3 text-xs">
        {s.status === 'PENDING_PAYMENT' && online && s.payAmount > 0 && (
          <button
            type="button"
            disabled={pay.isPending}
            onClick={() => pay.mutate()}
            className="font-semibold text-navy underline underline-offset-2"
          >
            付款
          </button>
        )}
        {s.paidAt && !invoicing && (
          <button
            type="button"
            onClick={() => setInvoicing(true)}
            className="font-semibold text-navy underline underline-offset-2"
          >
            申请发票
          </button>
        )}
      </div>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element -- 付款二维码是本地生成的 data URL
        <img src={qr} alt="付款二维码" className="mt-2 size-48" />
      )}
      {pay.isError && <p className="mt-1 text-xs text-zhu">{errorText(pay.error)}</p>}
      {invoicing && <InvoiceForm subscriptionId={s.id} onDone={() => setInvoicing(false)} />}
    </li>
  );
}

function InvoiceForm({ subscriptionId, onDone }: { subscriptionId: string; onDone: () => void }) {
  const [form, setForm] = useState({
    title: '',
    taxNo: '',
    type: 'NORMAL' as 'NORMAL' | 'VAT_SPECIAL',
    email: '',
  });
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/org-subscriptions/{id}/invoice-requests', {
          params: { path: { id: subscriptionId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            ...form,
            title: form.title.trim(),
            taxNo: form.taxNo.trim(),
            email: form.email.trim(),
          },
        }),
      ),
    onSuccess: onDone,
  });
  const box = 'mt-1 block h-10 w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  return (
    <div className="mt-2 space-y-2 rounded-[3px] bg-surface/60 px-3 py-3">
      <label className="block text-xs font-semibold">
        发票抬头
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          maxLength={100}
          className={box}
        />
      </label>
      <label className="block text-xs font-semibold">
        税号
        <input
          value={form.taxNo}
          onChange={(e) => setForm({ ...form, taxNo: e.target.value })}
          maxLength={30}
          className={box}
        />
      </label>
      <div className="flex gap-3 text-xs">
        {(['NORMAL', 'VAT_SPECIAL'] as const).map((t) => (
          <label key={t} className="flex items-center gap-1">
            <input
              type="radio"
              checked={form.type === t}
              onChange={() => setForm({ ...form, type: t })}
            />
            {t === 'NORMAL' ? '普通发票' : '增值税专用发票'}
          </label>
        ))}
      </div>
      <label className="block text-xs font-semibold">
        接收邮箱
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className={box}
        />
      </label>
      {send.isError && <p className="text-xs text-zhu">{errorText(send.error)}</p>}
      <button
        type="button"
        disabled={
          !form.title.trim() || !form.taxNo.trim() || !form.email.includes('@') || send.isPending
        }
        onClick={() => send.mutate()}
        className="btn btn-ghost btn-sm"
      >
        提交申请
      </button>
    </div>
  );
}
