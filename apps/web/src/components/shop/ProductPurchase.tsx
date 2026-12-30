'use client';

import { clsx } from 'clsx';
import { Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import type { ProductDetail } from '@/lib/types';
import { WithExchangeRates } from '../CurrencyProvider';
import { Price } from '../Price';
import { useSite } from '../providers/AppProviders';

type Sku = ProductDetail['skus'][number];
type Selection = Record<string, string>;

const specValues = (sku: Sku) => sku.specValues as Record<string, string>;
const matches = (sku: Sku, selection: Selection) =>
  Object.entries(selection).every(([spec, value]) => specValues(sku)[spec] === value);

/**
 * 选规格、数量和下单方式（思维导图 #11、#21）：选规格时价格、库存一起更新；
 * “仅咨询”的商品只显示咨询按钮，其余进入下单确认页（登录后下单）。
 */
export function ProductPurchase({ product }: { product: ProductDetail }) {
  const t = useTranslations('shop');
  const payment = useTranslations('shopPayment');
  const { contact } = useSite();
  const hasSceneLink = product.customerServices.some((person) => !!person.contactUrl);
  const contactHref = product.customerServices.length
    ? '#contacts'
    : contact.email || contact.phone
      ? '#site-contact'
      : undefined;
  const first = product.skus.find((sku) => sku.available) ?? product.skus[0];
  const [selection, setSelection] = useState<Selection>(() => (first ? specValues(first) : {}));
  const [quantity, setQuantity] = useState(1);
  const sku = product.skus.find((item) => matches(item, selection)) ?? null;
  const stock = sku?.stock ?? 0;
  const contactOnly = product.orderMode === 'CONTACT_ONLY';
  const max = Math.max(1, Math.min(stock, 99));

  const choose = (spec: string, value: string) => {
    setSelection((current) => ({ ...current, [spec]: value }));
    setQuantity(1);
  };
  const possible = (spec: string, value: string) =>
    product.skus.some(
      (item) =>
        item.available &&
        specValues(item)[spec] === value &&
        Object.entries(selection).every(([other, chosen]) =>
          other === spec ? true : specValues(item)[other] === chosen,
        ),
    );

  return (
    <div>
      <p aria-live="polite" className="flex flex-wrap items-baseline gap-2">
        <Price price={sku?.price ?? product.price} className="font-num text-4xl text-brass-dark" />
        {!sku && product.hasMultiplePrices && (
          <span className="text-sm text-muted">{t('from')}</span>
        )}
      </p>
      <WithExchangeRates>
        <p className="mt-1 text-xs text-muted">{t('refPrice')}</p>
      </WithExchangeRates>

      {product.specs.map((spec) => (
        <fieldset key={spec.code} className="mt-6 min-w-0">
          <legend className="mb-2 text-sm font-semibold text-navy">{spec.name}</legend>
          <div className="flex flex-wrap gap-2">
            {spec.values.map((value) => {
              const active = selection[spec.code] === value.code;
              const enabled = possible(spec.code, value.code);
              return (
                <button
                  key={value.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(spec.code, value.code)}
                  className={clsx(
                    'min-h-11 border px-3 py-1.5 text-sm transition-colors',
                    active
                      ? 'border-navy bg-navy text-white'
                      : 'border-line bg-card text-ink hover:border-navy',
                    !enabled && !active && 'text-muted line-through decoration-muted/60',
                  )}
                >
                  {value.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      {!contactOnly && (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <span className="text-sm font-semibold text-navy">{t('quantity')}</span>
          <div className="flex items-center card">
            <button
              type="button"
              onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              disabled={quantity <= 1}
              aria-label={t('decrease')}
              className="grid size-11 place-items-center text-navy disabled:text-line"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="w-10 text-center font-num text-lg" aria-live="polite">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((value) => Math.min(max, value + 1))}
              disabled={!sku?.available || quantity >= max}
              aria-label={t('increase')}
              className="grid size-11 place-items-center text-navy disabled:text-line"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
          <span aria-live="polite" className="text-sm text-muted">
            {sku?.available ? t('stock', { count: stock }) : t('soldOut')}
          </span>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3 empty:hidden">
        {contactOnly ? (
          hasSceneLink ? null : contactHref ? (
            <a href={contactHref} className="btn btn-navy">
              {t('consult')}
            </a>
          ) : (
            <Link href="/shop" className="btn btn-ghost">
              {t('backToShop')}
            </Link>
          )
        ) : sku?.available && quantity <= max ? (
          <Link
            href={{ pathname: '/shop/checkout', query: { sku: sku.id, qty: quantity } }}
            className="btn btn-flag"
          >
            {t('buyNow')}
          </Link>
        ) : (
          <span className="btn cursor-not-allowed bg-surface text-muted hover:translate-y-0">
            {t('soldOut')}
          </span>
        )}
      </div>
      {(!contactOnly || hasSceneLink || contactHref) && (
        <p className="mt-3 text-xs text-muted">
          {contactOnly ? t('contactOnlyNote') : payment('productNote')}
        </p>
      )}
    </div>
  );
}
