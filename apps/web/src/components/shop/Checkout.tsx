'use client';

import { IntakeNotice, useIntake } from '../IntakeNotice';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { ImageOff, Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import { supportedMethods } from '@/lib/payment-state';
import type { OrderQuote } from '@/lib/types';
import { useMe } from '@/lib/session';
import { useErrorText } from '../account/errors';
import { CountrySelect, defaultCallingCode, PhoneFields, TextField } from '../account/fields';
import { EmptyState } from '../brand/EmptyState';
import { useCurrency } from '../CurrencyProvider';
import { Alert, Button, Field, inputClass } from '../ui/form';

interface Values {
  name: string;
  phone: { countryCode: string; number: string };
  email: string;
  addressId: string;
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
  const { me, loading } = useMe({ required: true });
  const { enabled: exchangeRates, currency, currencies } = useCurrency();
  const skuId = searchParams.get('sku') ?? '';
  const quantity = Math.min(
    99,
    Math.max(1, Number.parseInt(searchParams.get('qty') ?? '1', 10) || 1),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const quote = useQuery({
    queryKey: ['order-quote', skuId, quantity, currency],
    queryFn: () =>
      call(() =>
        api.POST('/api/v1/orders/quote', {
          body: { items: [{ skuId, quantity }], displayCurrency: currency },
        }),
      ),
    enabled: !!me && !!skuId && !intake.block,
  });
  const addresses = useQuery({
    queryKey: ['addresses'],
    queryFn: () => call(() => api.GET('/api/v1/me/addresses')),
    enabled: !!me,
  });

  const schema = useMemo(() => {
    const required = z.string().trim().min(1, tf('required'));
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
        addressId: z.string(),
        receiverName: z
          .string()
          .trim()
          .max(50, tf('length', { min: 1, max: 50 })),
        receiverPhone: z.object({ countryCode: z.string(), number: z.string().trim() }),
        country: z.string(),
        province: z
          .string()
          .trim()
          .max(50, tf('length', { min: 1, max: 50 })),
        city: z
          .string()
          .trim()
          .max(50, tf('length', { min: 1, max: 50 })),
        district: z
          .string()
          .trim()
          .max(50, tf('length', { min: 0, max: 50 })),
        addressLine: z
          .string()
          .trim()
          .max(200, tf('length', { min: 1, max: 200 })),
        postcode: z
          .string()
          .trim()
          .max(20, tf('length', { min: 0, max: 20 })),
        saveAddress: z.boolean(),
        buyerRemark: z
          .string()
          .trim()
          .max(500, tf('length', { min: 0, max: 500 })),
      })
      .superRefine((values, ctx) => {
        if (values.addressId) return;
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
  }, [tf]);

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
          addressId:
            addresses.data?.find((item) => item.isDefault)?.id ??
            addresses.data?.[0]?.id ??
            NEW_ADDRESS,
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
  const addressId = useWatch({ control: form.control, name: 'addressId' });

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
  if (!skuId || quote.isError || !quote.data)
    return (
      <EmptyState
        text={quote.error ? errorText(quote.error) : t('nothingToOrder')}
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
  const issue = data.items.some((item) => item.issue);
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

  const onSubmit = form.handleSubmit(async (values) => {
    if (!selected || issue || quote.isFetching) return;
    setFormError(null);
    try {
      const order = await call(() =>
        api.POST('/api/v1/orders', {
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
            shipping: values.addressId
              ? { addressId: values.addressId }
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
            saveAddress: !values.addressId && values.saveAddress,
            ...(values.buyerRemark.trim() ? { buyerRemark: values.buyerRemark.trim() } : {}),
          },
        }),
      );
      queryClient.setQueryData(['submitted-order', order.orderNo, me.id], true);
      router.push(`/me/orders/${order.orderNo}`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        ['PRICE_CHANGED', 'OUT_OF_STOCK', 'FEATURE_DISABLED'].includes(error.code)
      )
        await quote.refetch();
      setFormError(errorText(error));
    }
  });

  return (
    <FormProvider {...form}>
      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <div className="space-y-8">
          <fieldset className="space-y-5 card p-5 sm:p-6">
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

          <fieldset className="space-y-5 card p-5 sm:p-6">
            <legend className="px-1 font-serif text-lg font-bold text-navy">{t('shipping')}</legend>
            {(addresses.data ?? []).length > 0 && (
              <div className="space-y-2">
                {(addresses.data ?? []).map((address) => (
                  <label
                    key={address.id}
                    className={clsx(
                      'flex cursor-pointer gap-3 border p-3 text-sm',
                      addressId === address.id ? 'border-navy bg-navy/5' : 'border-line',
                    )}
                  >
                    <input
                      type="radio"
                      value={address.id}
                      {...form.register('addressId')}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-semibold">{address.receiverName}</span>{' '}
                      <span className="text-muted">
                        {address.phone.countryCode} {address.phone.number}
                      </span>
                      <span className="mt-0.5 block text-muted">
                        {[address.province, address.city, address.district, address.addressLine]
                          .filter(Boolean)
                          .join(' ')}
                      </span>
                    </span>
                  </label>
                ))}
                <label
                  className={clsx(
                    'flex cursor-pointer gap-3 border p-3 text-sm',
                    addressId === NEW_ADDRESS ? 'border-navy bg-navy/5' : 'border-line',
                  )}
                >
                  <input type="radio" value={NEW_ADDRESS} {...form.register('addressId')} />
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
        <aside className="lg:sticky lg:top-24 lg:self-start">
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
                disabled={issue || !selected || quote.isFetching}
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
