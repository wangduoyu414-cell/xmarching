'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';
import { AccountPager } from '../account/AccountPager';

const PAGE_SIZE = 4;

/** 只在已登录的赛事详情里取数。切换账号或赛事时，分页和请求一起重置。 */
export function EventRegistrationProgress({ eventId }: { eventId: string }) {
  const { me } = useMe({ verifyOnFocus: true });
  if (!me) return null;
  return <Entries key={`${me.id}/${eventId}`} userId={me.id} eventId={eventId} />;
}

function Entries({ userId, eventId }: { userId: string; eventId: string }) {
  const [page, setPage] = useState(1);
  const t = useTranslations();
  const locale = useLocale();
  const list = useQuery({
    queryKey: ['my-registrations', userId, 'event', eventId, locale, page],
    queryFn: async ({ signal }) => {
      const result = await call(() =>
        api.GET('/api/v1/me/registrations', {
          params: { query: { eventId, page, pageSize: PAGE_SIZE, lang: locale } },
          signal,
          cache: 'no-store',
        }),
      );
      // 不在公开详情的客户端缓存中留存联系人、报价、材料等完整报名信息。
      const items = result.items
        .filter((entry) => entry.event.id === eventId)
        .map(({ no, status, teamName }) => ({ no, status, teamName }));
      return { total: result.total, items };
    },
    retry: false,
    gcTime: 0,
    // 返回前台时先由 useMe 核验 Cookie，避免把新账号的响应写进旧账号的查询。
    refetchOnWindowFocus: false,
  });

  if (list.isPending || (list.isSuccess && !list.data.items.length && page === 1)) return null;
  return (
    <section className="mt-3 border-y border-line py-3 text-sm [overflow-wrap:anywhere] [&_nav]:flex-wrap">
      <h3 className="font-semibold text-navy">{t('registration.eventProgress')}</h3>
      {list.isError ? (
        <p role="status" className="flex flex-wrap items-center justify-between gap-x-3">
          {t('tasks.failed')}
          <button
            type="button"
            className="min-h-11 text-navy underline underline-offset-4"
            disabled={list.isFetching}
            onClick={() => void list.refetch()}
          >
            {t('pages.retry')}
          </button>
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {list.data.items.map((entry) => (
              <li key={entry.no}>
                <Link
                  href={`/me/registrations/${encodeURIComponent(entry.no)}`}
                  prefetch={false}
                  className="flex min-h-11 items-center gap-2 py-2 text-navy hover:underline"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted">
                      {t('registration.entryNo')} {entry.no}
                    </span>
                    <span className="font-medium">{entry.teamName}</span>
                    <span className="ml-2 font-bold">
                      {t(`registration.status.${entry.status}`)}
                    </span>
                  </span>
                  <span className="sr-only">{t('registration.viewRegistration')}</span>
                  <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <AccountPager page={page} total={list.data.total} size={PAGE_SIZE} onChange={setPage} />
        </>
      )}
    </section>
  );
}
