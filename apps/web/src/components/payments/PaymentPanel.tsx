'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTranslations, useLocale } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { api, call } from '@/lib/client';
import { Button, Alert } from '../ui/form';
import { useErrorText } from '../account/errors';

type Method = 'PC' | 'WAP' | 'JSAPI' | 'H5' | 'NATIVE' | 'PAYPAL';
type Business = 'ORDER' | 'REGISTRATION';
type Bridge = {
  invoke(
    name: string,
    params: Record<string, string>,
    cb: (result: { err_msg: string }) => void,
  ): void;
};
function environmentMethod(method: string, mobile: boolean, inWechat: boolean) {
  if (method === 'PAYPAL') return false;
  if (method === 'PC') return !mobile;
  if (method === 'WAP') return mobile;
  if (method === 'NATIVE') return !mobile;
  return method === 'JSAPI' ? inWechat : mobile && !inWechat;
}
export function PaymentPanel({
  business,
  no,
  amountBase,
}: {
  business: Business;
  no: string;
  amountBase: number;
}) {
  const t = useTranslations('onlinePay'),
    locale = useLocale(),
    errorText = useErrorText(),
    cache = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [qr, setQr] = useState('');
  const options = useQuery({
    queryKey: ['payment-options', business],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/payment-options', { params: { query: { businessType: business } } }),
      ),
  });
  const path =
    business === 'ORDER'
      ? '/api/v1/orders/{no}/payment-status'
      : '/api/v1/registrations/{no}/payment-status';
  const payment = useQuery({
    queryKey: ['payment-status', business, no],
    queryFn: () => call(() => api.GET(path, { params: { path: { no } } })),
    refetchInterval: (q) =>
      q.state.data?.status === 'CREATED' || q.state.data?.status === 'REFUNDING' ? 5000 : false,
  });
  const current = payment.data;
  const status = current?.status;
  useEffect(() => {
    if (!status || !['PAID', 'REFUNDING', 'REFUNDED'].includes(status)) return;
    void cache.invalidateQueries({
      queryKey: [business === 'ORDER' ? 'order' : 'registration', no],
    });
    void cache.invalidateQueries({
      queryKey: [business === 'ORDER' ? 'my-orders' : 'my-registrations'],
    });
  }, [status, business, no, cache]); // Refresh the business after a verified transition.
  async function act(method?: Method) {
    setError('');
    setBusy(true);
    try {
      if (!method) {
        const close =
          business === 'ORDER'
            ? '/api/v1/orders/{no}/payment/close'
            : '/api/v1/registrations/{no}/payment/close';
        await call(() => api.POST(close, { params: { path: { no } } }));
        setQr('');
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
      if (p.channelMode === 'MOCK' && p.mockUrl) {
        location.assign(p.mockUrl);
        return;
      }
      const checkout = p.checkout;
      if (!checkout) return;
      if (checkout.kind === 'redirect' && checkout.url) {
        location.assign(checkout.url);
        return;
      }
      if (checkout.kind === 'qr' && checkout.url) {
        const encoder = await import('qrcode');
        setQr(await encoder.toDataURL(checkout.url, { width: 240, margin: 4 }));
        return;
      }
      const bridge = (window as Window & { WeixinJSBridge?: Bridge }).WeixinJSBridge;
      if (!bridge || !checkout.parameters) {
        setError(t('wechat'));
        return;
      }
      bridge.invoke('getBrandWCPayRequest', checkout.parameters, () => void payment.refetch());
    } catch (e) {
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
      void payment.refetch();
      setBusy(false);
    }
  }
  if (options.isError || payment.isError)
    return <Alert>{errorText(options.error || payment.error)}</Alert>;
  if (!options.data) return null;
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const wx = /MicroMessenger/i.test(userAgent),
    mobile = wx || /Android|iPhone|iPad|Mobile/i.test(userAgent);
  const active = current?.status === 'CREATED';
  const methods = options.data.methods.filter(
    (m) => environmentMethod(m, mobile, wx) && (!active || m === current.method),
  ) as Method[];
  if (!methods.length && !active) return null;
  return (
    <section className="mt-3 space-y-3" aria-label={t('payment')}>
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
      {qr && active && (
        <div className="w-fit text-center">
          <Image unoptimized width={200} height={200} src={qr} alt={t('scan')} />
          <p>{t('scan')}</p>
        </div>
      )}
      {active && (
        <button type="button" className="underline" onClick={() => void payment.refetch()}>
          {t('refresh')}
        </button>
      )}
    </section>
  );
}
