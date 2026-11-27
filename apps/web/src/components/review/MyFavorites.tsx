'use client';
import { PageSkeleton } from '../brand/PageSkeleton';

import { useState } from 'react';
import { AccountPager } from '../account/AccountPager';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { useErrorText } from '../account/errors';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { WorkTile } from './WorkTile';

/** 我的收藏（思维导图 #28）：收藏的节目，点回节目页 */
export function MyFavorites() {
  const errorText = useErrorText();
  const t = useTranslations('review');
  const tm = useTranslations('me');
  const [page, setPage] = useState(1),
    user = useCurrentUser();
  const favorites = useQuery({
    queryKey: ['my-favorites', user.id, page],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/favorites', {
          params: { query: { type: 'WORK', page, pageSize: 48 } },
        }),
      ),
  });
  return (
    <MePanel title={tm('favorites')}>
      {favorites.isLoading ? (
        <PageSkeleton />
      ) : favorites.isError ? (
        <p role="alert" className="py-6 text-accent">
          {errorText(favorites.error)}
        </p>
      ) : !favorites.data || favorites.data.items.length === 0 ? (
        <EmptyState
          illustration="favorites"
          text={t('favoritesEmpty')}
          action={
            <Link href="/review" className="btn btn-navy">
              {t('title')}
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
          {favorites.data.items.map((work) => (
            <li key={work.id}>
              <WorkTile work={work} tone="light" />
            </li>
          ))}
        </ul>
      )}
      <AccountPager page={page} total={favorites.data?.total ?? 0} size={48} onChange={setPage} />
    </MePanel>
  );
}
