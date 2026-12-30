'use client';

import { IntakeNotice, useIntake } from '../IntakeNotice';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { ImageOff, Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import {
  checkoutSelection,
  matchesAddress,
  matchesCheckout,
  shippingSnapshot,
  type SavedAddress,
} from '@/lib/purchase-selection';
import { supportedMethods } from '@/lib/payment-state';
import type { OrderQuote } from '@/lib/types';
import { useAccountTask, useMe } from '@/lib/session';
import { QueryRetry } from '../account/QueryRetry';
import { useErrorText } from '../account/errors';
import { CountrySelect, defaultCallingCode, PhoneFields, TextField } from '../account/fields';
import { EmptyState } from '../brand/EmptyState';
import { useCurrency } from '../CurrencyProvider';
import { Alert, Button, Field, inputClass } from '../ui/form';

interface Values {
  name: string;
  phone: { countryCode: string; number: string };
  email: string;
  receiverName: string;
  receiverPhone: { countryCode: string; number: string };
  country: string;
  province: string;
  city: string;
  district: string;
  addressLine: string;
  postcode: string;
  saveAddress: boolean;
  buyerRemark: string;
}

const NEW_ADDRESS = '';

/**
 * 下单确认（思维导图 #21 登录后下单）：服务端报价 → 联系人、收货地址、备注 → 提交订单。
 * 金额以报价为准，提交时带上报价的金额，价格变了后端会拒绝并要求重新确认（协作文档 §5.5）。
 */
export function Checkout() {
  const params = useSearchParams();
  const identity = useMe({ required: true });
  const selection = checkoutSelection(params);
  return (
    <CheckoutForm
      key={JSON.stringify([identity.me?.id, selection?.skuId, selection?.quantity])}
      identity={identity}
      selection={selection}
    />
  );
}

function CheckoutForm({
  identity,
  selection,
}: {
  identity: ReturnType<typeof useMe>;
  selection: ReturnType<typeof checkoutSelection>;
}) {
  const t = useTranslations('shop');
  const payment = useTranslations('shopPayment');
  const online = useTranslations('onlinePay');
  const orders = useTranslations('orders');
  const [choice, choose] = useState<OrderQuote['paymentRoutes'][number]>();
  const availability = useTranslations('intake');
  const intake = useIntake({ kind: 'order', business: 'ORDER' });
  const tf = useTranslations('form');
  const locale = useLocale();
  const errorText = useErrorText();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { me, loading } = identity;
  const currentTask = useAccountTask(me?.id);
  const shippingGroup = useRef<HTMLFieldSetElement>(null);
  const submitting = useRef(false);
  const { enabled: exchangeRates, currency, currencies } = useCurrency();
  const { skuId, quantity } = selection ?? { skuId: '', quantity: 0 };
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const quote = useQuery({
    queryKey: ['order-quote', me?.id, skuId, quantity, currency],
    queryFn: () =>
      call(() =>
        api.POST('/api/v1/orders/quote', {
          body: { items: [{ skuId, quantity }], displayCurrency: currency },
        }),
      ),
    enabled: !!me && !!skuId && !intake.block,
  });
  const addresses = useQuery({
    queryKey: ['address-book', me?.id],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/me/addresses', { signal, cache: 'no-store' })),
    enabled: !!me && !!skuId && !intake.block,
  });
  const [savedAddress, chooseAddress] = useState<SavedAddress | null>();
  if (savedAddress === undefined && (addresses.isSuccess || addresses.isError)) {
    chooseAddress(addresses.data?.find((item) => item.isDefault) ?? addresses.data?.[0] ?? null);
  }
  const addressChanged = !!savedAddress && !matchesAddress(savedAddress, addresses.data ?? []);
  const addressId = addressChanged ? undefined : (savedAddress?.id ?? NEW_ADDRESS);

  const schema = useMemo(() => {
    const required = z.string().trim().min(1, tf('required'));
    const addressText = (min: number, max: number) =>
      savedAddress ? z.string() : z.string().trim().max(max, tf('length', { min, max }));
    const phone = z.object({
      countryCode: z.string().min(1, tf('required')),
      number: z
        .string()
        .trim()
        .regex(/^\d{5,20}$/, tf('invalidPhone')),
    });
    return z
      .object({
        name: required.max(50, tf('length', { min: 1, max: 50 })),
        phone,
        email: z.union([z.literal(''), z.string().trim().email(tf('invalidEmail'))]),
        receiverName: addressText(1, 50),
        receiverPhone: z.object({ countryCode: z.string(), number: z.string().trim() }),
        country: z.string(),
        province: addressText(1, 50),
        city: addressText(1, 50),
        district: addressText(0, 50),
        addressLine: addressText(1, 200),
        postcode: addressText(0, 20),
        saveAddress: z.boolean(),
        buyerRemark: z
          .string()
          .trim()
          .max(500, tf('length', { min: 0, max: 500 })),
      })
      .superRefine((values, ctx) => {
        if (savedAddress) return;
        for (const field of ['receiverName', 'country', 'province', 'city', 'addressLine'] as const)
          if (!values[field].trim())
            ctx.addIssue({ code: 'custom', path: [field], message: tf('required') });
        if (!/^\d{5,20}$/.test(values.receiverPhone.number))
          ctx.addIssue({
            code: 'custom',
            path: ['receiverPhone', 'number'],
            message: tf('invalidPhone'),
          });
      });
  }, [tf, savedAddress]);

  const calling = defaultCallingCode(locale);
  const verifiedPhone = me?.phone?.verified ? me.phone : null;
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: me
      ? {
          name: me.realName || me.nickname,
          phone: {
            countryCode: verifiedPhone?.countryCode ?? calling,
            number: verifiedPhone?.number ?? '',
          },
          email: me.email?.verified ? me.email.address : '',
          receiverName: me.realName || me.nickname,
          receiverPhone: {
            countryCode: verifiedPhone?.countryCode ?? calling,
            number: verifiedPhone?.number ?? '',
          },
          country: me.country ?? (locale === 'zh-CN' ? 'CN' : ''),
          province: '',
          city: '',
          district: '',
          addressLine: '',
          postcode: '',
          saveAddress: true,
          buyerRemark: '',
        }
      : undefined,
    resetOptions: { keepDirtyValues: true },
  });

  if (identity.error) return <QueryRetry query={identity} />;
  if (loading || (me && (quote.isLoading || addresses.isLoading)))
    return (
      <div className="flex justify-center py-20 text-navy/50">
        <Loader2 className="size-8 animate-spin" aria-hidden="true" />
      </div>
    );
  if (!me)
    return (
      <EmptyState
        text={t('loginToOrder')}
        action={
          <Link
            href={`/login?from=${encodeURIComponent(`${pathname}?${searchParams.toString()}`)}`}
            className="btn btn-flag"
          >
            {t('login')}
          </Link>
        }
      />
    );
  if (intake.block)
    return (
      <div className="space-y-4">
        <IntakeNotice state={intake} />
        <Link href="/me/orders" className="btn btn-ghost">
          {availability('orders')}
        </Link>
      </div>
    );
  if (quote.isError)
    return (
      <div className="space-y-4">
        <QueryRetry query={quote} />
        <Link href="/shop" className="btn btn-ghost">
          {t('backToShop')}
        </Link>
      </div>
    );
  if (!skuId || !quote.data || !matchesCheckout(quote.data.items, skuId, quantity))
    return (
      <EmptyState
        text={t('nothingToOrder')}
        action={
          <Link href="/shop" className="btn btn-navy">
            {t('backToShop')}
          </Link>
        }
      />
    );

  const data = quote.data;
  const exponent = currencies.find((item) => item.code === data.display.currency)?.exponent ?? 2;
  const money = (amount: number) => formatMoney(amount, data.display.currency, exponent, locale);
  const itemIssue = data.items.find((item) => item.issue);
  const blocked =
    !!itemIssue ||
    addressChanged ||
    quote.isFetching ||
    (!!savedAddress && (addresses.isFetching || addresses.isError));
  const methods = supportedMethods(
    data.onlineMethods,
    typeof navigator === 'undefined' ? '' : navigator.userAgent,
  );
  const routes = data.paymentRoutes.filter((route) => route !== 'ONLINE_PAYMENT' || methods.length);
  const selected = choice && routes.includes(choice) ? choice : choice ? undefined : routes[0];
  const labels = {
    BANK_TRANSFER: payment('bank'),
    OFFLINE_CONFIRM: payment('manual'),
    ONLINE_PAYMENT: methods
      .map((m) => online(m === 'PC' || m === 'WAP' ? 'alipay' : 'wxpay'))
      .join(' / '),
  };
  const cny = (amount: number) => formatMoney(amount, 'CNY', 2, locale);
  const immediate = data.shippingFeeBase !== null;

  const submitOrder = async (values: Values) => {
    if (!selected || blocked || submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      const task = currentTask();
      if (savedAddress) {
        const fresh = await addresses.refetch();
        task.assertCurrent();
        if (!fresh.isSuccess || !matchesAddress(savedAddress, fresh.data)) {
          shippingGroup.current?.focus();
          return;
        }
      }
      const order = await call(() => {
        task.assertCurrent();
        return api.POST('/api/v1/orders', {
          params: { header: { 'Idempotency-Key': idempotencyKey } },
          body: {
            items: [{ skuId, quantity }],
            displayCurrency: data.display.currency,
            expectedSubtotalBase: data.subtotalBase,
            expectedShippingFeeBase: data.shippingFeeBase ?? undefined,
            paymentRoute: selected,
            contact: {
              name: values.name.trim(),
              phone: values.phone,
              ...(values.email ? { email: values.email.trim() } : {}),
            },
            shipping: savedAddress
              ? shippingSnapshot(savedAddress)
              : {
                  receiverName: values.receiverName.trim(),
                  phone: values.receiverPhone,
                  country: values.country,
                  province: values.province.trim(),
                  city: values.city.trim(),
                  ...(values.district.trim() ? { district: values.district.trim() } : {}),
                  addressLine: values.addressLine.trim(),
                  ...(values.postcode.trim() ? { postcode: values.postcode.trim() } : {}),
                },
            saveAddress: !savedAddress && values.saveAddress,
            ...(values.buyerRemark.trim() ? { buyerRemark: values.buyerRemark.trim() } : {}),
          },
        });
      });
      task.assertCurrent();
      queryClient.setQueryData(['submitted-order', order.orderNo, me.id], true);
      void queryClient.invalidateQueries({ queryKey: ['my-orders', me.id] });
      if (!savedAddress && values.saveAddress)
        void queryClient.invalidateQueries({ queryKey: ['address-book', me.id] });
      router.push(`/me/orders/${order.orderNo}`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        ['PRICE_CHANGED', 'OUT_OF_STOCK', 'FEATURE_DISABLED'].includes(error.code)
      )
        await quote.refetch();
      setFormError(errorText(error));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <FormProvider {...form}>
      <form
        onSubmit={(event) => void form.handleSubmit(submitOrder)(event)}
        noValidate
        className="grid grid-cols-1 gap-6 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10"
      >
        <div className="min-w-0 space-y-6">
          {itemIssue?.issue && (
            <Alert tone="warning">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {itemIssue.productName} · {t(`issue.${itemIssue.issue}`)}
                </strong>
                <Link
                  href={
                    itemIssue.productSlug
                      ? '/shop/' + encodeURIComponent(itemIssue.productSlug)
                      : '/shop'
                  }
                  className="btn btn-ghost"
                >
                  {itemIssue.productSlug ? t('details') : t('backToShop')}
                </Link>
              </div>
            </Alert>
          )}
          <fieldset className="min-w-0 space-y-5 card p-4 sm:p-6">
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('contact')}</legend>
            <TextField name="name" label={t('contactName')} autoComplete="name" />
            <PhoneFields name="phone" label={t('contactPhone')} />
            <TextField
              name="email"
              type="email"
              label={t('contactEmail')}
              optional
              autoComplete="email"
            />
          </fieldset>

          <fieldset
            ref={shippingGroup}
            tabIndex={-1}
            className="min-w-0 scroll-mt-24 space-y-5 card p-4 sm:p-6"
          >
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('shipping')}</legend>
            {addresses.isError && <QueryRetry query={addresses} />}
            {addressChanged && <Alert tone="warning">{t('addressChanged')}</Alert>}
            {((addresses.data ?? []).length > 0 || addressChanged) && (
              <div className="space-y-2">
                {(addresses.data ?? []).map((address) => (
                  <label
                    key={address.id}
                    className={clsx(
                      'flex min-h-12 cursor-pointer gap-3 border p-3 text-sm focus-within:ring-2 focus-within:ring-navy/20',
                      addressId === address.id ? 'border-navy bg-navy/5' : 'border-line',
                    )}
                  >
                    <input
                      type="radio"
                      value={address.id}
                      name="addressId"
                      checked={addressId === address.id}
                      disabled={form.formState.isSubmitting}
                      onChange={() => chooseAddress(address)}
                      className="mt-1 size-4 shrink-0 accent-navy"
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="font-semibold">{address.receiverName}</span>{' '}
                      <span className="text-muted">
                        {address.phone.countryCode} {address.phone.number}
                      </span>
                      <span className="mt-0.5 block text-muted">
                        {[
                          address.country,
                          address.province,
                          address.city,
                          address.district,
                          address.addressLine,
                          address.postcode,
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      </span>
                    </span>
                  </label>
                ))}
                <label
                  className={clsx(
                    'flex min-h-12 cursor-pointer gap-3 border p-3 text-sm focus-within:ring-2 focus-within:ring-navy/20',
                    addressId === NEW_ADDRESS ? 'border-navy bg-navy/5' : 'border-line',
                  )}
                >
                  <input
                    type="radio"
                    className="size-4 shrink-0 self-center accent-navy"
                    value={NEW_ADDRESS}
                    name="addressId"
                    checked={addressId === NEW_ADDRESS}
                    disabled={form.formState.isSubmitting}
                    onChange={() => chooseAddress(null)}
                  />
                  {t('newAddress')}
                </label>
              </div>
            )}
            {addressId === NEW_ADDRESS && (
              <div className="space-y-5">
                <TextField
                  name="receiverName"
                  label={t('receiverName')}
                  autoComplete="shipping name"
                />
                <PhoneFields name="receiverPhone" label={t('receiverPhone')} />
                <Field label={t('country')} htmlFor="checkout-country">
                  <CountrySelect name="country" id="checkout-country" />
                </Field>
                <div className="grid gap-5 sm:grid-cols-3">
                  <TextField name="province" label={t('province')} autoComplete="address-level1" />
                  <TextField name="city" label={t('city')} autoComplete="address-level2" />
                  <TextField name="district" label={t('district')} optional />
                </div>
                <TextField
                  name="addressLine"
                  label={t('addressLine')}
                  autoComplete="street-address"
                />
                <TextField
                  name="postcode"
                  label={t('postcode')}
                  optional
                  autoComplete="postal-code"
                />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" {...form.register('saveAddress')} />
                  {t('saveAddress')}
                </label>
              </div>
            )}
          </fieldset>

          <Field label={t('remark')} optional htmlFor="checkout-remark">
            <textarea
              id="checkout-remark"
              rows={3}
              {...form.register('buyerRemark')}
              className={inputClass()}
            />
          </Field>
        </div>

        {/* 汇总像一张签收单：商品、数量、小计，运费说明，提交按钮 */}
        <aside className="checkout-summary min-w-0 lg:self-start lg:top-24">
          <section className="relative overflow-hidden card">
            <h2 className="p-5 pb-4 font-serif text-lg font-bold text-navy">{t('summary')}</h2>
            <ul className="space-y-4 px-5 pb-5">
              {data.items.map((item) => (
                <li key={item.skuId} className="flex gap-3">
                  <span className="size-16 shrink-0 overflow-hidden bg-surface">
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN
                      <img src={item.image.url} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="grid size-full place-items-center">
                        <ImageOff aria-hidden="true" className="size-5 text-faint" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-semibold">{item.productName}</span>
                    {item.specText && <span className="block text-muted">{item.specText}</span>}
                    <span className="block text-muted">× {item.quantity}</span>
                    {item.issue && (
                      <span className="block text-accent">{t(`issue.${item.issue}`)}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div aria-hidden="true" className="relative border-t-2 border-dashed border-line">
              <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
              <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
            </div>
            <div className="space-y-2 p-5 text-sm">
              <p className="flex items-baseline justify-between">
                <span className="text-muted">{t('subtotal')}</span>
                <span
                  className={immediate ? 'font-num text-ink' : 'font-num text-2xl text-brass-dark'}
                >
                  {money(data.display.subtotal)}
                </span>
              </p>
              {data.shippingFeeBase !== null && data.totalBase !== null && (
                <>
                  <p className="flex items-baseline justify-between">
                    <span className="text-muted">{orders('shippingFee')}</span>
                    <span>
                      {data.shippingFeeBase === 0 ? payment('free') : cny(data.shippingFeeBase)}
                    </span>
                  </p>
                  <p className="flex items-baseline justify-between gap-2 border-t border-line pt-3">
                    <strong className="text-navy">{orders('total')}</strong>
                    <strong className="font-num text-2xl text-brass-dark">
                      {cny(data.totalBase)}
                    </strong>
                  </p>
                </>
              )}
              {!immediate && (
                <p className="text-sm leading-relaxed text-muted">{payment('freightPending')}</p>
              )}
              {exchangeRates && <p className="text-xs text-muted">{t('refPrice')}</p>}
            </div>
            <div className="border-t border-line p-5">
              {routes.length ? (
                <fieldset className="mb-4 space-y-2">
                  <legend className="text-sm font-semibold text-navy">{payment('method')}</legend>
                  {routes.map((route) => (
                    <label
                      key={route}
                      className={clsx(
                        'flex min-h-12 cursor-pointer items-center gap-3 border px-3 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-brass',
                        selected === route
                          ? 'border-navy bg-surface text-navy'
                          : 'border-line text-ink',
                      )}
                    >
                      <input
                        type="radio"
                        name="paymentRoute"
                        className="size-4 shrink-0 accent-navy"
                        value={route}
                        checked={selected === route}
                        disabled={form.formState.isSubmitting}
                        onChange={() => choose(route)}
                      />
                      {labels[route]}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <div className="mb-4">
                  <Alert tone="warning">{payment('blocked')}</Alert>
                  <Button
                    variant="ghost"
                    loading={quote.isFetching}
                    onClick={() => void quote.refetch()}
                  >
                    {online('refresh')}
                  </Button>
                </div>
              )}
              {formError && (
                <div className="mb-4">
                  <Alert tone="error">{formError}</Alert>
                </div>
              )}
              <Button
                type="submit"
                variant="accent"
                loading={form.formState.isSubmitting}
                disabled={blocked || !selected}
                className="w-full"
              >
                {immediate && selected === 'BANK_TRANSFER'
                  ? payment('transferNext')
                  : immediate && selected === 'ONLINE_PAYMENT'
                    ? payment('next')
                    : t('placeOrder')}
              </Button>
            </div>
          </section>
        </aside>
      </form>
    </FormProvider>
  );
}
