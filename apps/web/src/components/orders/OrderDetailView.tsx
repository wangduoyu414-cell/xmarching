'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowLeft, Loader2, Truck } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import { useCountries } from '@/lib/session';
import type { OrderView } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { MePanel } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { FlagTag } from '../brand/FlagTag';
import { useCurrency } from '../CurrencyProvider';
import { ServiceContact } from '../ServiceContact';
import { Alert, Button, inputClass } from '../ui/form';
import { Modal } from '../ui/Modal';
import { ORDER_STEPS, ORDER_TONE, canCancel, canReceive } from './order-status';

/** 订单状态步骤条：SET 1–5（待确认 → 待付款 → 已付款 → 已发货 → 已完成） */
function Steps({ status }: { status: OrderView['status'] }) {
  const t = useTranslations('orders');
  const at = ORDER_STEPS.indexOf(status);
  return (
    <ol className="flex">
      {ORDER_STEPS.map((step, index) => (
        <li key={step} className="relative flex-1">
          {index > 0 && (
            <span
              aria-hidden="true"
              className={clsx(
                'absolute right-1/2 top-2.5 h-0.5 w-full',
                index <= at ? 'bg-navy' : 'bg-line',
              )}
            />
          )}
          <span
            aria-current={index === at ? 'step' : undefined}
            className={clsx(
              'relative z-10 flex flex-col items-center gap-1 text-center',
              index === at ? 'text-ink' : 'text-muted',
            )}
          >
            <span
              className={clsx(
                'size-5 rounded-full border-2',
                index < at && 'border-navy bg-navy',
                index === at && 'scale-110 border-accent bg-accent',
                index > at && 'border-navy bg-card',
              )}
            />
            <span className="font-num text-[11px] tracking-widest">SET {index + 1}</span>
            <span className="text-xs">{t(`status.${step}`)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 订单详情：状态、付款说明、商品与金额、联系人和收货地址、物流、时间线；可取消或确认收货 */
export function OrderDetailView({ orderNo }: { orderNo: string }) {
  const t = useTranslations('orders');
  const format = useFormatter();
  const locale = useLocale();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { currencies } = useCurrency();
  const countries = useCountries();
  const key = ['order', orderNo];
  const order = useQuery({
    queryKey: key,
    queryFn: () =>
      call(() => api.GET('/api/v1/orders/{orderNo}', { params: { path: { orderNo } } })),
  });
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.isLoading)
    return (
      <div className="flex justify-center py-16 text-navy/50">
        <Loader2 className="size-8 animate-spin" aria-hidden="true" />
      </div>
    );
  if (!order.data)
    return <EmptyState text={order.error ? errorText(order.error) : t('notFound')} />;

  const data = order.data;
  const cny = (amount: number) => formatMoney(amount, 'CNY', 2, locale);
  const exponent = currencies.find((item) => item.code === data.display.currency)?.exponent ?? 2;
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });
  const address = data.shipping;

  const act = async (action: 'cancel' | 'receive') => {
    setBusy(true);
    setError(null);
    try {
      const updated = await call(() =>
        action === 'cancel'
          ? api.POST('/api/v1/orders/{orderNo}/cancel', {
              params: { path: { orderNo } },
              body: reason.trim() ? { reason: reason.trim() } : {},
            })
          : api.POST('/api/v1/orders/{orderNo}/receive', { params: { path: { orderNo } } }),
      );
      queryClient.setQueryData(key, updated);
      void queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      setCancelling(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/me/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('back')}
      </Link>
      <MePanel
        title={t('orderNo', { no: data.orderNo })}
        description={t('createdAt', { time: date(data.createdAt) })}
        actions={<FlagTag tone={ORDER_TONE[data.status]}>{t(`status.${data.status}`)}</FlagTag>}
      >
        {ORDER_STEPS.includes(data.status) ? (
          <Steps status={data.status} />
        ) : (
          <p className="text-sm text-muted">
            {data.status === 'CANCELLED'
              ? t('cancelledNote', { reason: data.cancelReason || '—' })
              : t('refundedNote')}
          </p>
        )}
        {data.status === 'AWAITING_PAYMENT' && (
          <div className="mt-6 border-l-4 border-brass bg-surface p-4 text-sm">
            <p className="font-semibold text-navy">{t('paymentTitle')}</p>
            {data.paymentDeadlineAt && (
              <p className="mt-1 text-muted">
                {t('deadline', { time: date(data.paymentDeadlineAt) })}
              </p>
            )}
            {data.paymentInstructions && (
              <p className="mt-2 whitespace-pre-line leading-relaxed">{data.paymentInstructions}</p>
            )}
          </div>
        )}
        {data.status === 'PENDING_CONFIRM' && (
          <p className="mt-6 text-sm text-muted">{t('pendingNote')}</p>
        )}
        {(data.shippingCarrier || data.trackingNo) && (
          <p className="mt-6 flex items-center gap-2 text-sm">
            <Truck className="size-4 text-brass" aria-hidden="true" />
            {data.shippingCarrier}{' '}
            <span className="font-num tracking-wider">{data.trackingNo}</span>
          </p>
        )}
        {error && (
          <div className="mt-4">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
        {(canCancel(data.status) || canReceive(data.status)) && (
          <div className="mt-6 flex flex-wrap gap-3">
            {canReceive(data.status) && (
              <Button variant="accent" loading={busy} onClick={() => act('receive')}>
                {t('receive')}
              </Button>
            )}
            {canCancel(data.status) && (
              <Button variant="outline" onClick={() => setCancelling(true)}>
                {t('cancel')}
              </Button>
            )}
          </div>
        )}
      </MePanel>

      <MePanel title={t('items')}>
        <ul className="divide-y divide-line">
          {data.items.map((item) => (
            <li key={`${item.productSlug}-${item.specText}`} className="flex gap-3 py-3">
              <span className="size-16 shrink-0 overflow-hidden bg-surface">
                {item.image && (
                  // eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN
                  <img src={item.image.url} alt="" className="size-full object-cover" />
                )}
              </span>
              <span className="min-w-0 flex-1 text-sm">
                <Link href={`/shop/${item.productSlug}`} className="font-semibold hover:underline">
                  {item.productName}
                </Link>
                {item.specText && <span className="block text-muted">{item.specText}</span>}
                <span className="block text-muted">
                  {cny(item.unitPriceBase)} × {item.quantity}
                </span>
              </span>
              <span className="font-num text-lg text-ink">{cny(item.subtotalBase)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-dashed border-line pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">{t('subtotal')}</dt>
            <dd className="font-num">{cny(data.subtotalBase)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{t('shippingFee')}</dt>
            <dd className="font-num">{cny(data.shippingFeeBase)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="font-semibold text-navy">{t('total')}</dt>
            <dd className="font-num text-2xl text-brass-dark">{cny(data.totalBase)}</dd>
          </div>
          {data.display.currency !== 'CNY' && (
            <p className="text-right text-xs text-muted">
              ≈ {formatMoney(data.display.total, data.display.currency, exponent, locale)}
            </p>
          )}
        </dl>
      </MePanel>

      <div className="grid gap-6 md:grid-cols-2">
        <MePanel title={t('contact')}>
          <p className="text-sm">{data.contact.name}</p>
          <p className="text-sm text-muted">
            {data.contact.phone.countryCode} {data.contact.phone.number}
          </p>
          {data.contact.email && <p className="text-sm text-muted">{data.contact.email}</p>}
        </MePanel>
        <MePanel title={t('shipping')}>
          <p className="text-sm">
            {address.receiverName}{' '}
            <span className="text-muted">
              {address.phone.countryCode} {address.phone.number}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {[
              countries.find((item) => item.code === address.country)?.name ?? address.country,
              address.province,
              address.city,
              address.district,
              address.addressLine,
            ]
              .filter(Boolean)
              .join(' ')}
            {address.postcode ? ` · ${address.postcode}` : ''}
          </p>
          {data.buyerRemark && (
            <p className="mt-3 text-sm">{t('remark', { text: data.buyerRemark })}</p>
          )}
        </MePanel>
      </div>

      {data.timeline.length > 0 && (
        <MePanel title={t('timeline')}>
          <ol className="ml-2 border-l-2 border-navy/40 pl-5">
            {data.timeline.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="relative pb-4 text-sm last:pb-0">
                <span
                  aria-hidden="true"
                  className="absolute -left-[27px] top-1 size-3 rounded-full border-2 border-accent bg-card"
                />
                <span className="font-num text-xs text-brass-dark">{date(entry.at)}</span>
                <span className="ml-2 font-semibold">
                  {ORDER_STEPS.includes(entry.status as OrderView['status']) ||
                  entry.status === 'CANCELLED' ||
                  entry.status === 'REFUNDED'
                    ? t(`status.${entry.status as OrderView['status']}`)
                    : entry.status}
                </span>
                {entry.remark && <span className="mt-0.5 block text-muted">{entry.remark}</span>}
              </li>
            ))}
          </ol>
        </MePanel>
      )}

      {data.customerServices.length > 0 && (
        <MePanel title={t('help')}>
          <div className="grid gap-6 sm:grid-cols-2">
            {data.customerServices.map((item) => (
              <div key={item.id}>
                <ServiceContact item={item} showAutoReply={false} />
              </div>
            ))}
          </div>
        </MePanel>
      )}

      <Modal open={cancelling} onOpenChange={setCancelling} title={t('cancelTitle')}>
        <p className="text-sm text-muted">{t('cancelConfirm')}</p>
        <label className="mt-4 block text-sm font-medium" htmlFor="cancel-reason">
          {t('cancelReason')}
        </label>
        <textarea
          id="cancel-reason"
          rows={3}
          maxLength={200}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={clsx(inputClass(), 'mt-1.5')}
        />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setCancelling(false)}>
            {t('keep')}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => act('cancel')}>
            {t('cancel')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
