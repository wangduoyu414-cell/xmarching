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
const subscribe = () => () => {};

/**
 * 币种选择只在浏览器里生效：服务端按语言的默认币种渲染，页面可以整页缓存；
 * 用户选过别的币种时，加载后换成所选币种。
 */
export function CurrencyProvider({
  currencies,
  defaultCurrency,
  children,
}: {
  currencies: SiteCurrency[];
  defaultCurrency: CurrencyCode;
  children: ReactNode;
}) {
  const stored = useSyncExternalStore(subscribe, readCookie, () => null);
  const [chosen, setChosen] = useState<CurrencyCode | null>(null);
  const currency = resolveCurrency(chosen ?? stored, currencies, defaultCurrency);

  const setCurrency = useCallback((code: CurrencyCode) => {
    document.cookie = `${CURRENCY_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setChosen(code);
  }, []);

  const value = useMemo(
    () => ({ currency, currencies, setCurrency }),
    [currency, currencies, setCurrency],
  );
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyValue {
  const value = useContext(CurrencyContext);
  if (!value) throw new Error('useCurrency must be used inside CurrencyProvider');
  return value;
}
