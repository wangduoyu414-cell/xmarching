'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CompleteProfile } from '@/components/me/CompleteProfile';
import { GuardianStatus, useGuardianAuthorization } from '@/components/me/GuardianAuthorization';
import { IntakeNotice, useIntake } from '@/components/IntakeNotice';
import { canPay, useFeatures } from '@/lib/features';
import { matchesPurchase } from '@/lib/guardians';
import { api, call, type CourseDetail, errorText, idempotencyKey, type Me } from '@/lib/client';
import { payMethod, runPayment, yuan } from '@/lib/pay';
import { useMe } from '@/lib/session';

type Package = NonNullable<Awaited<ReturnType<typeof fetchPackages>>>['items'][number];

function fetchPackages(courseId: string) {
  return call(() =>
    api.GET('/api/v1/learn-packages', {
      params: { query: { resourceId: courseId, enabled: true, pageSize: 20 } },
    }),
  );
}

/**
 * 开通这门课（WP2.12）：兑换码、购买（按月，不超过预付上限）、学校或乐团统一开通。
 * 未成年人买课要家长先确认这一单（套餐、月数、金额）；iOS 微信里不显示价格，也不能买（验收项）。
 */
export function PurchasePanel({ course }: { course: CourseDetail }) {
  const intake = useIntake({ kind: 'write' });
  const { me } = useMe();
  const queryClient = useQueryClient();
  const packages = useQuery({
    queryKey: ['learn-packages', course.id],
    queryFn: () => fetchPackages(course.id),
    enabled: Boolean(me),
  });
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const redeem = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/redeem', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { code: code.trim() },
        }),
      ),
    onSuccess: (result) => {
      setMessage(result.alreadyRedeemed ? '这个兑换码你已经用过了。' : '开通成功。');
      setCode('');
      for (const key of ['course', 'courses', 'entitlements'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const list = packages.data?.items ?? [];
  const payment = canPay(useFeatures().data, 'learning');
  const offers = list.filter((p) => p.purchaseAllowed && !p.priceHidden && p.monthlyPrice != null);
  const buyable = offers.filter((pkg) => pkg.monthlyPrice === 0 || payment);
  const hidden = list.some((p) => p.priceHidden);

  return (
    <div className="mt-5 space-y-3">
      <IntakeNotice state={intake} />
      <form
        className="rounded-[4px] bg-surface px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim() && !intake.block) redeem.mutate();
        }}
      >
        <label htmlFor="redeem-code" className="text-sm font-semibold">
          有兑换码
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="redeem-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoCapitalize="characters"
            placeholder="输入兑换码"
            className="h-11 min-w-0 flex-1 rounded-[3px] bg-card px-3 font-num text-base tracking-widest"
          />
          <button
            type="submit"
            disabled={!!intake.block || !code.trim() || redeem.isPending}
            className="btn btn-ghost btn-sm disabled:opacity-50"
          >
            兑换
          </button>
        </div>
        {redeem.isError && <p className="mt-2 text-sm text-zhu">{errorText(redeem.error)}</p>}
        {message && <p className="mt-2 text-sm text-lv-deep">{message}</p>}
      </form>

      {me && buyable.map((pkg) => <BuyRow key={pkg.id} pkg={pkg} me={me} />)}

      {buyable.length < offers.length && (
        <p className="text-sm text-muted">在线付款暂不可用，仍可使用兑换码。</p>
      )}
      {hidden && (
        <p className="rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
          在 iOS 微信里不能直接购买。可以用兑换码，或者在电脑、安卓手机上购买。
        </p>
      )}
      <p className="text-sm text-muted">学校或乐团统一开通的，入团后自动生效；有问题请联系老师。</p>
    </div>
  );
}

function BuyRow({ pkg, me }: { pkg: Package; me: Me }) {
  const queryClient = useQueryClient();
  const [months, setMonths] = useState(1);
  const [qr, setQr] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const amount = (pkg.monthlyPrice ?? 0) * months;
  const intake = useIntake({ kind: 'order', business: 'LEARN_ORDER', amount, existing: !!orderId });
  const authorization = useGuardianAuthorization(me);
  const { guardian, eligible } = authorization;
  const matching = eligible?.filter(
    (r) =>
      r.kind === 'PURCHASE' &&
      !r.consumed &&
      matchesPurchase(r.purchase, {
        packageId: pkg.id,
        packageVersion: pkg.version,
        months,
        amount,
        currency: pkg.currency,
      }),
  );
  const consent = matching?.find((r) => r.status === 'APPROVED');
  const waiting = matching?.some((r) => r.status === 'PENDING');
  const ask = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/guardian-requests', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            kind: 'PURCHASE',
            guardianUserId: guardian!.guardianUserId,
            purchase: { packageId: pkg.id, months, expectedAmount: amount },
          },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['guardian-requests'] }),
  });
  const pay = useMutation({
    mutationFn: async (id: string) => {
      const payment = await call(() =>
        api.POST('/api/v1/learn-orders/{id}/pay', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { method: payMethod(), returnUrl: window.location.href },
        }),
      );
      setQr(
        await runPayment(
          payment,
          () => void queryClient.invalidateQueries({ queryKey: ['learn-order'] }),
        ),
      );
    },
  });
  const buy = useMutation({
    mutationFn: async () => {
      const order = await call(() =>
        api.POST('/api/v1/learn-orders', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            packageId: pkg.id,
            months,
            expectedAmount: amount,
            ...(consent ? { guardianConsentId: consent.id } : {}),
          },
        }),
      );
      setOrderId(order.id);
      void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['learn-orders'] });
      if (order.status === 'PENDING_PAYMENT') pay.mutate(order.id);
    },
  });
  const order = useQuery({
    queryKey: ['learn-order', orderId],
    queryFn: () =>
      call(() => api.GET('/api/v1/learn-orders/{id}', { params: { path: { id: orderId! } } })),
    enabled: Boolean(orderId),
    refetchInterval: (q) => (q.state.data?.status === 'PENDING_PAYMENT' ? 3000 : false),
  });
  const paid = order.data?.status === 'PAID';
  const awaitingPayment = orderId && (!order.data || order.data.status === 'PENDING_PAYMENT');
  useEffect(() => {
    if (paid)
      for (const key of ['course', 'courses', 'entitlements'])
        void queryClient.invalidateQueries({ queryKey: [key] });
  }, [paid, queryClient]);

  return (
    <div className="card-flat px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{pkg.name}</p>
        <p className="text-sm text-muted">
          <span className="font-num text-base text-navy">
            {yuan(pkg.monthlyPrice ?? 0, pkg.currency)}
          </span>{' '}
          / 月
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="text-sm">
          开通
          <select
            value={months}
            disabled={ask.isPending || buy.isPending || !!awaitingPayment || paid}
            onChange={(event) => {
              setMonths(Number(event.target.value));
              ask.reset();
              buy.reset();
            }}
            className="mx-2 h-10 rounded-[3px] bg-surface px-2 font-num text-base"
          >
            {Array.from({ length: Math.max(1, pkg.maxMonths) }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          个月
        </label>
        <span className="text-sm">
          共 <b className="font-num text-navy">{yuan(amount, pkg.currency)}</b>
        </span>
      </div>
      {order.data?.status === 'PAID' ? (
        <p className="mt-3 text-sm text-lv-deep">已开通，可以开始学习了。</p>
      ) : awaitingPayment ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {!qr && (
            <button
              type="button"
              className="btn btn-flag btn-sm"
              disabled={pay.isPending || !order.data}
              onClick={() => pay.mutate(orderId!)}
            >
              {pay.isPending ? '等待付款…' : '继续付款'}
            </button>
          )}
          <Link href="/me/entitlements" className="underline">
            查看或取消订单
          </Link>
        </div>
      ) : intake.block ? (
        <IntakeNotice state={intake} />
      ) : me.isMinor && !consent ? (
        guardian && !authorization.pending && !authorization.error ? (
          <button
            type="button"
            disabled={Boolean(waiting) || ask.isPending}
            onClick={() => ask.mutate()}
            className="btn btn-ghost btn-sm mt-3 disabled:opacity-60"
          >
            {waiting ? '等家长确认…' : '请家长确认这一单'}
          </button>
        ) : (
          <GuardianStatus {...authorization} />
        )
      ) : (
        <button
          type="button"
          disabled={buy.isPending}
          onClick={() => buy.mutate()}
          className="btn btn-flag btn-sm mt-3 disabled:opacity-60"
        >
          {buy.isPending ? '正在开通…' : amount === 0 ? '免费开通' : '付款开通'}
        </button>
      )}
      {qr && awaitingPayment && (
        <div className="mt-3 flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- 本地生成的付款二维码 */}
          <img src={qr} alt="微信扫码付款" width={240} height={240} className="size-48" />
          <p className="mt-1 text-sm text-muted">用微信扫一扫付款，付完这里会自动更新。</p>
        </div>
      )}
      <CompleteProfile
        error={pay.error}
        resume={() => {
          if (orderId) pay.mutate(orderId);
        }}
        cancel={pay.reset}
      />
      {(ask.isError || buy.isError || pay.isError || order.isError) && (
        <p className="mt-2 text-sm text-zhu">
          {errorText(ask.error ?? buy.error ?? pay.error ?? order.error)}
        </p>
      )}
    </div>
  );
}
