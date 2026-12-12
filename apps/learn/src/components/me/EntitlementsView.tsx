'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { TaskReturn } from './TaskReturn';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { canPay, useFeatures } from '@/lib/features';
import { CompleteProfile } from './CompleteProfile';
import { isPastDue } from '@/lib/homework';
import { useCourses } from '@/lib/learn';
import { payMethod, runPayment, yuan } from '@/lib/pay';
import { taskOrder, useMe } from '@/lib/session';

const SOURCE: Record<string, string> = {
  GROUP: '学校或乐团开通',
  REDEEM: '兑换码',
  PURCHASE: '购买',
  TRIAL: '试学',
};
const ORDER_STATUS: Record<string, string> = {
  PENDING_PAYMENT: '待付款',
  PAID: '已付款',
  CANCELLED: '已取消',
  REFUNDED: '已退款',
};
const DATE = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/** 开通与兑换码（09 §2.2 `/learn/me/entitlements`）：兑换码、已开通的课程和有效期、学堂订单 */
export function EntitlementsView({ orderId: requested }: { orderId?: string }) {
  const orderId = taskOrder(requested);
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const courses = useCourses();
  const paymentAvailable = canPay(useFeatures().data, 'learning');
  const entitlements = useQuery({
    queryKey: ['entitlements', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/entitlements')),
    enabled: Boolean(me),
  });
  const orders = useQuery({
    queryKey: ['learn-orders', me?.id],
    refetchInterval: (q) =>
      q.state.data?.items.some((item) => item.status === 'PENDING_PAYMENT') ? 5000 : false,
    queryFn: () =>
      call(() => api.GET('/api/v1/me/learn-orders', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
  const selectedOrder = useRef<HTMLLIElement>(null);
  const found = orders.isSuccess && orders.data.items.some((o) => o.id === orderId);
  useEffect(() => {
    if (found) selectedOrder.current?.focus();
  }, [found, orderId]);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const redeem = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/redeem', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { code: code.trim() },
        }),
      ),
    onSuccess: (result) => {
      setMessage(result.alreadyRedeemed ? '这个兑换码你已经用过了。' : '兑换成功，已经开通。');
      setCode('');
      for (const key of ['entitlements', 'course', 'courses'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['learn-orders'] });
  const pay = useMutation({
    mutationFn: async (id: string) => {
      const payment = await call(() =>
        api.POST('/api/v1/learn-orders/{id}/pay', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { method: payMethod(), returnUrl: window.location.href },
        }),
      );
      setQr(await runPayment(payment, refresh));
    },
  });
  const cancel = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      call(() =>
        api.POST('/api/v1/learn-orders/{id}/cancel', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version },
        }),
      ),
    onSuccess: refresh,
  });
  const titles = new Map((courses.data ?? []).map((c) => [c.id, c.title]));

  return (
    <main className="pb-8">
      <AppBar title="开通与兑换码" back="/me" right={<TaskReturn />} />
      {loading ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard />
      ) : (
        <>
          <section className="px-4 pt-4">
            <form
              className="card px-4 py-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (code.trim()) redeem.mutate();
              }}
            >
              <label htmlFor="redeem" className="title text-base">
                兑换码
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="redeem"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  autoCapitalize="characters"
                  placeholder="输入兑换码"
                  className="h-11 min-w-0 flex-1 rounded-[3px] bg-surface px-3 font-num text-base tracking-widest"
                />
                <button
                  type="submit"
                  disabled={!code.trim() || redeem.isPending}
                  className="btn btn-flag btn-sm disabled:opacity-50"
                >
                  兑换
                </button>
              </div>
              {redeem.isError && <p className="mt-2 text-sm text-zhu">{errorText(redeem.error)}</p>}
              {message && <p className="mt-2 text-sm text-lv-deep">{message}</p>}
            </form>
          </section>

          <Section title="已开通">
            {entitlements.isPending ? (
              <Skeleton rows={1} />
            ) : entitlements.isError ? (
              <ErrorState error={entitlements.error} retry={() => void entitlements.refetch()} />
            ) : entitlements.data.length ? (
              <ul className="space-y-2">
                {entitlements.data.map((e) => {
                  const expired = isPastDue(e.validTo);
                  return (
                    <li key={e.id} className="card-flat px-4 py-3">
                      <p className="font-semibold">
                        {e.resourceType === 'COURSE'
                          ? (titles.get(e.resourceId) ?? '课程')
                          : e.resourceType === 'STAGE'
                            ? '课程阶段'
                            : '课程套餐'}
                      </p>
                      <p className="text-sm text-muted">
                        {SOURCE[e.source] ?? e.source} ·{' '}
                        {expired ? '已到期' : `${DATE.format(new Date(e.validTo))}前有效`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                还没有开通的课程。学校或乐团统一开通的，入团后会自动出现在这里。
              </p>
            )}
          </Section>

          {orders.isError && (
            <ErrorState error={orders.error} retry={() => void orders.refetch()} />
          )}
          {orderId && orders.isSuccess && !found && (
            <p className="mx-4 mt-4 text-sm text-muted">当前账号的近期订单中没有这笔记录。</p>
          )}
          {orders.isSuccess && orders.data.items.length > 0 && (
            <Section title="学堂订单">
              <ul className="space-y-2">
                {orders.data!.items.map((o) => (
                  <li
                    key={o.id}
                    ref={o.id === orderId ? selectedOrder : undefined}
                    tabIndex={o.id === orderId ? -1 : undefined}
                    className="card-flat scroll-mt-32 px-4 py-3 focus:outline-2 focus:outline-navy"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-semibold">
                        {o.packageName} · {o.months} 个月
                      </p>
                      <span className="text-sm text-muted">
                        {ORDER_STATUS[o.status] ?? o.status}
                      </span>
                    </div>
                    {!o.priceHidden && o.amount != null && (
                      <p className="text-sm text-muted">{yuan(o.amount, o.currency ?? 'CNY')}</p>
                    )}
                    {o.status === 'PENDING_PAYMENT' && !o.priceHidden && (
                      <div className="mt-2 flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={cancel.isPending}
                          onClick={() => cancel.mutate({ id: o.id, version: o.version })}
                          className="h-9 px-2 text-sm font-semibold text-muted"
                        >
                          取消
                        </button>
                        {paymentAvailable ? (
                          <button
                            type="button"
                            disabled={pay.isPending || cancel.isPending}
                            onClick={() => pay.mutate(o.id)}
                            className="btn btn-ghost btn-sm"
                          >
                            继续付款
                          </button>
                        ) : (
                          <span className="text-sm text-muted">在线付款暂不可用</span>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {qr && (
                <div className="mt-3 flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 本地生成的付款二维码 */}
                  <img src={qr} alt="微信扫码付款" width={240} height={240} className="size-48" />
                  <p className="mt-1 text-sm text-muted">用微信扫一扫付款。</p>
                </div>
              )}
              <CompleteProfile
                error={pay.error}
                resume={() => {
                  if (pay.variables) pay.mutate(pay.variables);
                }}
                cancel={pay.reset}
              />
              {(pay.isError || cancel.isError) && (
                <p className="mt-2 text-sm text-zhu">{errorText(pay.error ?? cancel.error)}</p>
              )}
            </Section>
          )}
        </>
      )}
    </main>
  );
}
