import type { CurrencyCode, PriceView, SiteCurrency, SiteView } from './types';

/** 用户选择的币种记在 Cookie 里，所有页面通用（协作文档 §5.5） */
export const CURRENCY_COOKIE = 'xm_currency';

/** 默认币种跟随语言：zh-CN→CNY、en→USD、zh-TW→TWD、ja→JPY、ko→KRW、es/fr/de→EUR */
export function defaultCurrencyFor(site: Pick<SiteView, 'locales'>, locale: string): CurrencyCode {
  return site.locales.find((item) => item.code === locale)?.defaultCurrency ?? 'CNY';
}

/** Cookie 里的币种已停用或不认识时，退回语言的默认币种 */
export function resolveCurrency(
  chosen: string | null | undefined,
  currencies: Pick<SiteCurrency, 'code'>[],
  fallback: CurrencyCode,
): CurrencyCode {
  return chosen && currencies.some((item) => item.code === chosen) ? chosen : fallback;
}

/** 金额是最小单位的整数（JPY、KRW 没有小数）；整数金额不显示 .00 */
export function formatMoney(
  amount: number,
  currency: CurrencyCode,
  exponent: number,
  locale: string,
): string {
  const digits = amount % 10 ** exponent === 0 ? 0 : exponent;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / 10 ** exponent);
}

/** 从后端给的 display 里挑出当前币种；缺这个币种时显示基准价（CNY） */
export function pickPrice(
  price: PriceView,
  currency: CurrencyCode,
  currencies: Pick<SiteCurrency, 'code' | 'exponent'>[],
): { amount: number; currency: CurrencyCode; exponent: number } {
  const amount = price.display[currency];
  if (amount === undefined) return { amount: price.base.amount, currency: 'CNY', exponent: 2 };
  return {
    amount,
    currency,
    exponent: currencies.find((item) => item.code === currency)?.exponent ?? 2,
  };
}
