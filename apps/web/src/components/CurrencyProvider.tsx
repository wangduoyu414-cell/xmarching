'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { CURRENCY_COOKIE, resolveCurrency } from '@/lib/currency';
import type { CurrencyCode, SiteCurrency } from '@/lib/types';

interface CurrencyValue {
  enabled: boolean;
  currency: CurrencyCode;
  currencies: SiteCurrency[];
  setCurrency: (code: CurrencyCode) => void;
}

const CurrencyContext = createContext<CurrencyValue | null>(null);

const readCookie = () =>
  document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${CURRENCY_COOKIE}=`))
    ?.split('=')[1] ?? null;
const ignoreCookie = () => null;
const subscribe = () => () => {};

/**
 * 默认只显示人民币，忽略旧 Cookie。启用换算后先按语言的默认币种渲染，
 * 再在浏览器中读取用户偏好，保留整页缓存。
 */
export function CurrencyProvider({
  enabled,
  currencies,
  defaultCurrency,
  children,
}: {
  currencies: SiteCurrency[];
  enabled: boolean;
  defaultCurrency: CurrencyCode;
  children: ReactNode;
}) {
  const stored = useSyncExternalStore(subscribe, enabled ? readCookie : ignoreCookie, ignoreCookie);
  const [chosen, setChosen] = useState<CurrencyCode | null>(null);
  const currency = enabled ? resolveCurrency(chosen ?? stored, currencies, defaultCurrency) : 'CNY';

  const setCurrency = useCallback(
    (code: CurrencyCode) => {
      if (!enabled) return;
      document.cookie = `${CURRENCY_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
      setChosen(code);
    },
    [enabled],
  );

  const value = useMemo(
    () => ({ enabled, currency, currencies, setCurrency }),
    [enabled, currency, currencies, setCurrency],
  );
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function WithExchangeRates({ children }: { children: ReactNode }) {
  return useCurrency().enabled ? children : null;
}

export function useCurrency(): CurrencyValue {
  const value = useContext(CurrencyContext);
  if (!value) throw new Error('useCurrency must be used inside CurrencyProvider');
  return value;
}
