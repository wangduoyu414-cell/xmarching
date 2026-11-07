'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { MePanel } from '../account/MeShell';
import { EmptyState } from '../brand/EmptyState';
import { WorkTile } from './WorkTile';

/** 我的收藏（思维导图 #28）：收藏的节目，点回节目页 */
export function MyFavorites() {
  const t = useTranslations('review');
  const tm = useTranslations('me');
  const favorites = useQuery({
    queryKey: ['my-favorites'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/favorites', {
          params: { query: { type: 'WORK', page: 1, pageSize: 48 } },
        }),
      ),
  });
  return (
    <MePanel title={tm('favorites')}>
      {favorites.isLoading ? (
        <div className="flex justify-center py-10 text-navy/50">
          <Loader2 className="size-6 animate-spin" aria-hidden="true" />
        </div>
      ) : !favorites.data || favorites.data.items.length === 0 ? (
        <EmptyState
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
    </MePanel>
  );
}
