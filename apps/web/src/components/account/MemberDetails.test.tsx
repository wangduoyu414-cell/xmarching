import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import messages from '../../../messages/zh-CN.json';
import { OrderDetailView } from '../orders/OrderDetailView';
import { RegistrationDetailView } from '../registration/RegistrationDetailView';

vi.mock('./MeShell', () => ({ useCurrentUser: () => ({ id: 'current' }) }));
vi.mock('../CurrencyProvider', () => ({ useCurrency: () => ({ currencies: [] }) }));
vi.mock('@/lib/session', () => ({ useCountries: () => [] }));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

it.each(['registration', 'order'])(
  '%s detail hides other accounts and stale results after a failed recheck',
  async (kind) => {
    const cache = new QueryClient();
    const key = [kind, 'number', 'current', 'zh-CN'];
    const render = () =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
          <QueryClientProvider client={cache}>
            {kind === 'registration' ? (
              <RegistrationDetailView no="number" />
            ) : (
              <OrderDetailView orderNo="number" />
            )}
          </QueryClientProvider>
        </NextIntlClientProvider>,
      );
    const record = { leaderName: 'private', contact: { name: 'private' } };
    cache.setQueryData([kind, 'number', 'other', 'zh-CN'], record);
    cache.setQueryData([kind, 'number'], record);
    expect(render()).not.toContain('private');
    cache.setQueryData(key, record);
    await cache.prefetchQuery({
      queryKey: key,
      queryFn: async () => {
        throw new ApiError(403, 'FORBIDDEN', 'private');
      },
    });
    const html = render();
    expect(html).toContain('没有权限');
    expect(html).not.toContain('private');
  },
);
