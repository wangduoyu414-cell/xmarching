'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { AccountPager } from '../account/AccountPager';
import { useErrorText } from '../account/errors';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { PageSkeleton } from '../brand/PageSkeleton';
import { useSite } from '../providers/AppProviders';
import { EventTicket } from './EventTicket';

const PAGE_SIZE = 20;

/** 我关注的赛事（11 月调整）：按开赛时间排，开报、截止前会按通知设置提醒 */
export function MyFollowedEvents() {
  const t = useTranslations('event');
  const tm = useTranslations('me');
  const errorText = useErrorText();
  const user = useCurrentUser();
  const { features } = useSite();
  const [page, setPage] = useState(1);
  const events = useQuery({
    queryKey: ['my-followed-events', user.id, page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/followed-events', {
          params: { query: { page, pageSize: PAGE_SIZE } },
        }),
      ),
  });
  return (
    <MePanel title={tm('following')}>
      {events.isLoading ? (
        <PageSkeleton />
      ) : events.isError ? (
        <p role="alert" className="py-6 text-accent">
          {errorText(events.error)}
        </p>
      ) : !events.data || events.data.items.length === 0 ? (
        <EmptyState
          text={t('followedEmpty')}
          action={
            <Link href="/season" className="btn btn-navy">
              {t('seasonLink')}
            </Link>
          }
        />
      ) : (
        <>
          <p className="mb-5 text-sm text-muted">{t('followHint')}</p>
          <ul className="grid gap-5">
            {events.data.items.map((event) => (
              <li key={event.id}>
                <EventTicket event={event} registrationEnabled={features.eventOnlineRegistration} />
              </li>
            ))}
          </ul>
        </>
      )}
      <AccountPager
        page={page}
        total={events.data?.total ?? 0}
        size={PAGE_SIZE}
        onChange={setPage}
      />
    </MePanel>
  );
}
