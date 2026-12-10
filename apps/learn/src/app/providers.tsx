'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { ConfirmProvider } from '@xmarching/community-ui';
import { useState, type ReactNode } from 'react';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // 没登录、没权限、不存在的不重试；弱网再试一次
            retry: (count, error) =>
              count < 1 && !(error instanceof ApiError && [401, 403, 404].includes(error.status)),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ConfirmProvider>{children}</ConfirmProvider>
    </QueryClientProvider>
  );
}
