'use client';

import { useSite } from '../providers/AppProviders';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Bookmark, Heart, Vote } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';
import type { WorkDetail } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { Enso } from '../brand/Enso';
import { buzz, campaignKey, useCampaign, useVote, useWork, voteLimit, workKey } from './hooks';

type Message = { tone: 'ok' | 'error'; text: string; favorites?: boolean };

function WorkVoteButton({
  entry,
  pending,
  cast,
  signedIn,
}: {
  entry: WorkDetail['votes'][number];
  pending: boolean;
  cast: () => void;
  signedIn: boolean;
}) {
  const t = useTranslations('review');
  const { data } = useCampaign(entry.campaignId);
  const item = data?.items.find((item) => item.itemId === entry.itemId);
  const limit = voteLimit(data, entry.itemId);
  const count = item ? item.voteCount : entry.voteCount;
  const label =
    data && data.phase !== 'ONGOING' ? t(`phase.${data.phase}`) : limit ? t(limit) : null;
  return (
    <button
      type="button"
      disabled={pending || !!label || (signedIn && !data?.my)}
      onClick={cast}
      className="btn btn-flag btn-flag-light disabled:cursor-not-allowed disabled:bg-white/15"
    >
      <Vote className="size-4" aria-hidden="true" />
      {label ?? t('voteForThis')}
      {count !== null && <span className="font-num">· {count}</span>}
    </button>
  );
}

/**
 * 节目页的点赞、收藏和投票（思维导图 #25、#28）：点赞时三角旗挥动、手机轻震；
 * 收藏后一笔圆描一圈并提示去“我的收藏”；投票按活动规则，需要时自动做人机验证（docs/04 §5.4）。
 */
export function WorkActions({
  id,
  initial,
}: {
  id: string;
  initial: Pick<WorkDetail, 'likeCount' | 'favoriteCount' | 'votes'>;
}) {
  const { features } = useSite();
  const t = useTranslations('review');
  const errorText = useErrorText();
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { data: work } = useWork(id);
  const { vote, pending } = useVote();
  const [busy, setBusy] = useState<'like' | 'favorite' | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const liked = work?.liked ?? false;
  const favorited = work?.favorited ?? false;
  const votes = work?.votes ?? initial.votes;

  const update = (patch: Partial<WorkDetail>) =>
    queryClient.setQueryData<WorkDetail>(workKey(id), (old) => (old ? { ...old, ...patch } : old));
  const login = () => router.push(`/login?from=${encodeURIComponent(pathname)}`);

  const toggleLike = async () => {
    if (!me) return login();
    setBusy('like');
    setMessage(null);
    try {
      const params = { params: { path: { id } } };
      const result = await call(() =>
        liked
          ? api.DELETE('/api/v1/works/{id}/like', params)
          : api.PUT('/api/v1/works/{id}/like', params),
      );
      update({ liked: result.liked, likeCount: result.likeCount });
      if (result.liked) buzz();
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  const toggleFavorite = async () => {
    if (!me) return login();
    setBusy('favorite');
    setMessage(null);
    try {
      const params = { params: { path: { id } } };
      const result = await call(() =>
        favorited
          ? api.DELETE('/api/v1/favorites/WORK/{id}', params)
          : api.PUT('/api/v1/favorites/WORK/{id}', params),
      );
      update({ favorited: result.favorited, favoriteCount: result.favoriteCount });
      if (result.favorited) {
        buzz();
        setMessage({ tone: 'ok', text: t('favorited'), favorites: true });
      }
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  const castVote = async (entry: WorkDetail['votes'][number]) => {
    if (!me) return login();
    setMessage(null);
    try {
      const result = await vote(entry.campaignId, entry.itemId);
      update({
        votes: votes.map((item) =>
          item.itemId === entry.itemId ? { ...item, voteCount: result.voteCount } : item,
        ),
      });
      await queryClient.invalidateQueries({ queryKey: campaignKey(entry.campaignId) });
      buzz();
      setMessage({ tone: 'ok', text: t('voted', { remaining: result.remainingToday }) });
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error) });
    }
  };

  const chip =
    'relative inline-flex items-center gap-2 border border-white/25 px-4 py-2 text-sm text-white transition-colors hover:border-white disabled:opacity-60';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {features.likes && (
          <button
            type="button"
            aria-pressed={liked}
            disabled={busy === 'like'}
            onClick={toggleLike}
            className={clsx(chip, liked && 'border-accent bg-accent/20')}
          >
            <Heart
              className={clsx('size-4', liked && 'fill-flag-red text-flag-red')}
              aria-hidden="true"
            />
            {t('like')}
            <span className="font-num">{work?.likeCount ?? initial.likeCount}</span>
            {liked && (
              <span
                aria-hidden="true"
                className="absolute -right-2 -top-3 h-3 w-5 origin-left animate-[pennant-wave_0.9s_ease-in-out_2] bg-flag-red [clip-path:polygon(0_0,100%_50%,0_100%)]"
              />
            )}
          </button>
        )}
        {features.favorites && (
          <button
            type="button"
            aria-pressed={favorited}
            disabled={busy === 'favorite'}
            onClick={toggleFavorite}
            className={clsx(chip, favorited && 'border-brass-light bg-brass/20')}
          >
            <span className="relative">
              <Bookmark
                className={clsx('size-4', favorited && 'fill-brass-light text-brass-light')}
                aria-hidden="true"
              />
              {favorited && (
                <span data-in="" className="absolute -inset-2.5 text-brass-light">
                  <Enso className="size-full" />
                </span>
              )}
            </span>
            {t('favorite')}
            <span className="font-num">{work?.favoriteCount ?? initial.favoriteCount}</span>
          </button>
        )}
        {features.voting &&
          votes
            .filter((entry) => entry.phase === 'ONGOING')
            .map((entry) => (
              <WorkVoteButton
                key={entry.itemId}
                entry={entry}
                pending={pending !== null}
                signedIn={!!me}
                cast={() => void castVote(entry)}
              />
            ))}
        {votes.map((entry) => (
          <Link
            key={`campaign-${entry.campaignId}`}
            href={`/review/vote/${entry.campaignId}`}
            className="text-sm text-brass-light underline-offset-4 hover:underline"
          >
            {t('viewCampaign')}
          </Link>
        ))}
      </div>
      {message && (
        <p
          role="status"
          className={clsx(
            'mt-3 text-sm',
            message.tone === 'ok' ? 'text-brass-light' : 'text-flag-yellow',
          )}
        >
          {message.text}
          {message.favorites && (
            <Link href="/me/favorites" className="ml-2 underline underline-offset-4">
              {t('viewFavorites')}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
