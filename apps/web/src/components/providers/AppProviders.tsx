'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useLocale } from 'next-intl';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { setApiLocale } from '@/lib/client';
import type { CurrencyCode, SiteView } from '@/lib/types';
import { CurrencyProvider } from '../CurrencyProvider';

const SiteContext = createContext<SiteView | null>(null);

/** 客户端组件读取站点配置（协议版本、未成年人规则、语言、币种等） */
export function useSite(): SiteView {
  const site = useContext(SiteContext);
  if (!site) throw new Error('useSite must be used inside AppProviders');
  return site;
}

export function AppProviders({
  site,
  defaultCurrency,
  children,
}: {
  site: SiteView;
  defaultCurrency: CurrencyCode;
  children: ReactNode;
}) {
  const locale = useLocale();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            // 4xx 是确定的结果，不重试
            retry: (count, error) =>
              !(error instanceof ApiError && error.status < 500) && count < 2,
          },
        },
      }),
  );

  useEffect(() => setApiLocale(locale), [locale]);

  return (
    <QueryClientProvider client={queryClient}>
      <SiteContext.Provider value={site}>
        <CurrencyProvider currencies={site.currencies} defaultCurrency={defaultCurrency}>
          {children}
        </CurrencyProvider>
      </SiteContext.Provider>
    </QueryClientProvider>
  );
}
