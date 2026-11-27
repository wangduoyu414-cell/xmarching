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
import { useErrorText } from '../account/errors';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { StatusStamp } from '../brand/StatusStamp';
import { ENTRY_STAMP } from './entry-status';

/** 报名记录（思维导图 #28）：每条报名是一张票根，状态是印章（docs/04 §5.3） */
export function MyRegistrations() {
  const errorText = useErrorText();
  const t = useTranslations('registration');
  const tm = useTranslations('me');
  const format = useFormatter();
  const locale = useLocale();
  const [page, setPage] = useState(1),
    user = useCurrentUser();
  const list = useQuery({
    queryKey: ['my-registrations', user.id, page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/registrations', { params: { query: { page, pageSize: 50 } } }),
      ),
  });

  return (
    <MePanel title={tm('registrations')}>
      {list.isLoading ? (
        <PageSkeleton />
      ) : list.isError ? (
        <p role="alert" className="py-6 text-accent">
          {errorText(list.error)}
        </p>
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState
          illustration="registrations"
          text={t('myEmpty')}
          action={
            <Link href="/season" className="btn btn-navy">
              {t('browseEvents')}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {list.data.items.map((entry) => (
            <li key={entry.no}>
              <Link
                href={`/me/registrations/${entry.no}`}
                className="group grid overflow-hidden border border-line bg-card transition-shadow hover:shadow-card sm:grid-cols-[minmax(0,1fr)_12rem]"
              >
                <span className="min-w-0 p-4">
                  <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
                    <span className="font-num text-sm tracking-wider">{entry.no}</span>
                    {format.dateTime(new Date(entry.event.startAt), {
                      dateStyle: 'medium',
                      timeZone: entry.event.timezone,
                    })}
                  </span>
                  <span className="mt-1.5 block truncate font-serif text-lg font-bold text-ink group-hover:text-navy">
                    {entry.event.name}
                  </span>
                  <span className="mt-1 block truncate text-sm text-muted">
                    {[
                      entry.teamName,
                      entry.division?.name,
                      t('members', { count: entry.memberCount }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-3 border-t-2 border-dashed border-line px-4 py-3 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0">
                  <StatusStamp tone={ENTRY_STAMP[entry.status]}>
                    {t(`status.${entry.status}`)}
                  </StatusStamp>
                  <span className="flex items-center gap-2">
                    <span className="font-num text-lg text-brass-dark">
                      {formatMoney(entry.quote.finalBase, 'CNY', 2, locale)}
                    </span>
                    <ChevronRight className="size-4 text-navy sm:hidden" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <AccountPager page={page} total={list.data?.total ?? 0} size={50} onChange={setPage} />
    </MePanel>
  );
}
