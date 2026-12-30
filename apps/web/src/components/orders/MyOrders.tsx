'use client';
import { PageSkeleton } from '../brand/PageSkeleton';

import { useState } from 'react';
import { AccountPager } from '../account/AccountPager';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { formatMoney } from '@/lib/currency';
import { QueryRetry } from '../account/QueryRetry';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { FlagTag } from '../brand/FlagTag';
import { useCurrency } from '../CurrencyProvider';
import { ORDER_TONE } from './order-status';

/** 我的订单（思维导图 #28）：每笔订单像一张票根，状态是三角旗 */
export function MyOrders() {
  const t = useTranslations('orders');
  const tm = useTranslations('me');
  const format = useFormatter();
  const locale = useLocale();
  const { currencies } = useCurrency();
  const [page, setPage] = useState(1),
    user = useCurrentUser();
  const orders = useQuery({
    queryKey: ['my-orders', user.id, page],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/orders', { params: { query: { page, pageSize: 20 } } })),
  });

  return (
    <MePanel title={tm('orders')}>
      {orders.isLoading ? (
        <PageSkeleton />
      ) : orders.isError ? (
        <QueryRetry query={orders} />
      ) : !orders.data || orders.data.items.length === 0 ? (
        <EmptyState
          illustration="orders"
          text={t('empty')}
          action={
            <Link href="/shop" className="btn btn-navy">
              {t('goShopping')}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {orders.data.items.map((order) => {
            const first = order.items[0];
            const exponent =
              currencies.find((item) => item.code === order.display.currency)?.exponent ?? 2;
            const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
            return (
              <li key={order.orderNo}>
                <Link
                  href={`/me/orders/${order.orderNo}`}
                  className="group grid overflow-hidden card transition-shadow hover:shadow-lift sm:grid-cols-[minmax(0,1fr)_10rem]"
                >
                  <span className="flex min-w-0 gap-4 p-4">
                    <span className="size-16 shrink-0 overflow-hidden bg-surface">
                      {first?.image && (
                        // eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN
                        <img
                          src={first.image.url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <FlagTag tone={ORDER_TONE[order.status]}>
                          {t(`status.${order.status}`)}
                        </FlagTag>
                        <span className="font-num text-sm tracking-wider text-muted">
                          {order.orderNo}
                        </span>
                      </span>
                      <span className="mt-2 block font-serif font-bold text-ink group-hover:text-navy">
                        {first?.productName}
                      </span>
                      <span className="block text-xs text-muted">
                        {t('itemCount', { count })} ·{' '}
                        {format.dateTime(new Date(order.createdAt), { dateStyle: 'medium' })}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-dashed border-line px-4 py-3 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0">
                    <span className="font-num text-xl text-brass-dark">
                      {formatMoney(order.display.total, order.display.currency, exponent, locale)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-navy">
                      {t('view')}
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <AccountPager page={page} total={orders.data?.total ?? 0} size={20} onChange={setPage} />
    </MePanel>
  );
}
