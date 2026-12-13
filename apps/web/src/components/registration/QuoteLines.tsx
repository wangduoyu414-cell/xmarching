'use client';

import { useLocale, useTranslations } from 'next-intl';
import { formatMoney } from '@/lib/currency';
import type { RegistrationView } from '@/lib/types';
import { useCurrency } from '../CurrencyProvider';

type Quote = RegistrationView['quote'];

/** 报名费明细：单价 × 数量、会员折扣、应缴合计。以人民币为准，另附所选币种的约数 */
export function QuoteLines({ quote, note }: { quote: Quote; note?: string }) {
  const t = useTranslations('registration');
  const locale = useLocale();
  const { enabled: exchangeRates, currencies } = useCurrency();
  const cny = (amount: number) => formatMoney(amount, 'CNY', 2, locale);
  const exponent = currencies.find((item) => item.code === quote.display.currency)?.exponent ?? 2;
  return (
    <div className="text-sm">
      <dl className="space-y-1.5">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">
            {quote.feeUnit === 'PER_TEAM'
              ? t('perTeam', { price: cny(quote.unitPriceBase) })
              : t('perPerson', { price: cny(quote.unitPriceBase), count: quote.quantity })}
          </dt>
          <dd className="font-num">{cny(quote.subtotalBase)}</dd>
        </div>
        {quote.discountSource !== 'NONE' && (
          <div className="flex justify-between gap-4 text-accent">
            <dt>{quote.discountSource === 'OWN' ? t('discountOwn') : t('discountNo')}</dt>
            <dd className="font-num">−{cny(quote.subtotalBase - quote.finalBase)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-2">
          <dt className="font-semibold text-navy">{t('total')}</dt>
          <dd className="font-num text-3xl text-brass-dark">{cny(quote.finalBase)}</dd>
        </div>
      </dl>
      {exchangeRates && quote.display.currency !== 'CNY' && (
        <p className="mt-1 text-right text-xs text-muted">
          ≈ {formatMoney(quote.display.amount, quote.display.currency, exponent, locale)}
        </p>
      )}
      {note && <p className="mt-3 text-xs leading-relaxed text-muted">{note}</p>}
    </div>
  );
}
