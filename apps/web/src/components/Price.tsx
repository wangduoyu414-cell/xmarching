'use client';

import { useLocale } from 'next-intl';
import { formatMoney, pickPrice } from '@/lib/currency';
import type { PriceView } from '@/lib/types';
import { useCurrency } from './CurrencyProvider';

/** 按当前币种显示后端换算好的价格；前端不自己换算（协作文档 §5.5） */
export function Price({ price, className }: { price: PriceView; className?: string }) {
  const locale = useLocale();
  const { currency, currencies } = useCurrency();
  const picked = pickPrice(price, currency, currencies);
  return (
    <span className={className}>
      {formatMoney(picked.amount, picked.currency, picked.exponent, locale)}
    </span>
  );
}
