'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTranslations, useLocale } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { api, call } from '@/lib/client';
import { Button, Alert } from '../ui/form';
import { useErrorText } from '../account/errors';
import { useCompleteProfile } from '../account/CompleteProfile';
import { useCurrentUser } from '../account/MeShell';

import { zonedTime } from '@/lib/format';
import { receiptMessage, supportedMethods, type Method } from '@/lib/payment-state';
type Business = 'ORDER' | 'REGISTRATION';
type Bridge = {
  invoke(
    name: string,
    params: Record<string, string>,
    cb: (result: { err_msg: string }) => void,
  ): void;
};
export function PaymentPanel({
  business,
  no,
  amountBase,
  readOnly = false,
  unavailable,
}: {
  business: Business;
  no: string;
  amountBase: number;
  readOnly?: boolean;
  unavailable?: string;
}) {
  const t = useTranslations('onlinePay'),
    locale = useLocale(),
    errorText = useErrorText(),
    cache = useQueryClient();
  const pages = useTranslations('pages');
  const { id: userId } = useCurrentUser();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [qr, setQr] = useState<{ id: string; image: string } | null>(null);
  const options = useQuery({
    queryKey: ['payment-options', business, userId],
    enabled: !readOnly,
    refetchInterval: business === 'ORDER' ? 15000 : false,
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/payment-options', {
          cache: 'no-store',
          params: { query: { businessType: business } },
        }),
      ),
  });
  const path =
    business === 'ORDER'
      ? '/api/v1/orders/{no}/payment-status'
      : '/api/v1/registrations/{no}/payment-status';
  const payment = useQuery({
    queryKey: ['payment-status', business, no, userId],
    queryFn: () => call(() => api.GET(path, { params: { path: { no } } })),
    refetchInterval: (q) =>
      q.state.data?.status === 'CREATED' || q.state.data?.status === 'REFUNDING' ? 5000 : false,
  });
  const current = payment.isSuccess ? payment.data : undefined;
  const status = current?.status;
  useEffect(() => {
    if (readOnly || !status || !['PAID', 'REFUNDING', 'REFUNDED'].includes(status)) return;
    void cache.invalidateQueries({
      queryKey: [business === 'ORDER' ? 'order' : 'registration', no],
    });
    void cache.invalidateQueries({
      queryKey: [business === 'ORDER' ? 'my-orders' : 'my-registrations'],
    });
  }, [status, business, no, cache, readOnly]); // Refresh the business after a verified transition.
  const profile = useCompleteProfile();
  const receipt = receiptMessage(current);
  async function act(method?: Method) {
    if (readOnly || busy || payment.isError || payment.isPending || receipt) return;
    setError('');
    setBusy(true);
    try {
      if (!method) {
        const close =
          business === 'ORDER'
            ? '/api/v1/orders/{no}/payment/close'
            : '/api/v1/registrations/{no}/payment/close';
        await call(() => api.POST(close, { params: { path: { no } } }));
        setQr(null);
        return;
      }
      const create =
        business === 'ORDER' ? '/api/v1/orders/{no}/pay' : '/api/v1/registrations/{no}/pay';
      const p = await call(() =>
        api.POST(create, {
          params: { path: { no } },
          body: {
            method,
            returnUrl: new URL(location.pathname, location.origin).href,
            expectedAmountBase: amountBase,
          },
        }),
      );
      if (p.status !== 'CREATED') return;
      if (p.channelMode === 'MOCK' && p.mockUrl) {
        location.assign(p.mockUrl);
        return;
      }
      const checkout = p.checkout;
      if (!checkout) {
        setError(t('closing'));
        return;
      }
      if (checkout.kind === 'redirect' && checkout.url) {
        location.assign(checkout.url);
        return;
      }
      if (checkout.kind === 'qr' && checkout.url) {
        const encoder = await import('qrcode');
        setQr({
          id: p.id,
          image: await encoder.toDataURL(checkout.url, { width: 240, margin: 4 }),
        });
        return;
      }
      const bridge = (window as Window & { WeixinJSBridge?: Bridge }).WeixinJSBridge;
      if (!bridge || !checkout.parameters) {
        setError(t('wechat'));
        return;
      }
      bridge.invoke('getBrandWCPayRequest', checkout.parameters, () => void payment.refetch());
    } catch (e) {
      if (method && profile.request(e, () => void act(method))) return;
      const reason = e instanceof ApiError ? (e.details as { reason?: string })?.reason : '';
      setError(
        reason === 'WECHAT_IDENTITY_REQUIRED'
          ? t('wechat')
          : ['CASHIER_NOT_YET_CLOSED', 'PAYMENT_IN_PROGRESS', 'CLOSE_PREVIOUS_PAYMENT'].includes(
                reason ?? '',
              )
            ? t('closing')
            : errorText(e),
      );
    } finally {
      await payment.refetch();
      setBusy(false);
    }
  }
  const refresh = () => {
    void payment.refetch();
    if (!readOnly) void options.refetch();
    void cache.invalidateQueries({
      queryKey: [business === 'ORDER' ? 'order' : 'registration', no],
    });
  };
  const refreshButton = (
    <Button type="button" variant="outline" disabled={busy || payment.isFetching} onClick={refresh}>
      {t('refresh')}
    </Button>
  );

  if (receipt && current) {
    return (
      <div className="mt-3 space-y-3 text-sm">
        <Alert tone={receipt === 'lateReceipt' ? 'warning' : 'info'}>
          {t(receipt)}
          {current.paidAt && (
            <p className="mt-1">{t('paidAt', { time: zonedTime(current.paidAt, locale) })}</p>
          )}
        </Alert>
        {receipt !== 'refunded' && refreshButton}
      </div>
    );
  }
  if (payment.isError || (!readOnly && options.isError))
    return (
      <div className="mt-3 space-y-3">
        <Alert tone="error">{errorText(payment.error || options.error)}</Alert>
        {refreshButton}
      </div>
    );
  if (readOnly) return null;
  if (!options.data || payment.isPending)
    return (
      <p role="status" className="mt-2 text-muted">
        {pages('loading')}
      </p>
    );
  const active = current?.status === 'CREATED';
  const methods = supportedMethods(
    options.data.methods,
    typeof navigator === 'undefined' ? '' : navigator.userAgent,
    active ? current.method : undefined,
  );
  if (!methods.length && !active)
    return unavailable ? (
      <div className="mt-3 space-y-3">
        <Alert tone="warning">{unavailable}</Alert>
        {refreshButton}
      </div>
    ) : null;
  return (
    <section className="mt-3 space-y-3" aria-label={t('payment')}>
      {profile.dialog}
      <p>
        {t('amount', {
          amount: new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(
            amountBase / 100,
          ),
        })}
      </p>
      {['MOCK', 'SANDBOX'].includes(options.data.mode) && <p>{t('demo')}</p>}
      {active && <p role="status">{t('waiting')}</p>}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        {methods.map((m) => (
          <Button key={m} disabled={busy} type="button" onClick={() => act(m)}>
            {t(['PC', 'WAP'].includes(m) ? 'alipay' : 'wxpay')}
          </Button>
        ))}
        {active && (
          <Button variant="outline" disabled={busy} onClick={() => act()}>
            {t('change')}
          </Button>
        )}
      </div>
      {qr && active && qr.id === current.id && (
        <div className="w-fit text-center">
          <Image
            unoptimized
            width={200}
            height={200}
            className="h-auto max-w-full"
            src={qr.image}
            alt={t('scan')}
          />
          <p>{t('scan')}</p>
        </div>
      )}
      {active && refreshButton}
    </section>
  );
}
