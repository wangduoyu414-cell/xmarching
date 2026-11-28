'use client';

import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Share2, Vote } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useMe } from '@/lib/session';
import type { TeamDetail } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { useSite } from '../providers/AppProviders';
import { buzz, campaignKey, useCampaign, useVote, voteLimit } from './hooks';

type Entry = TeamDetail['votes'][number];
const PHASES = ['NOT_STARTED', 'ONGOING', 'ENDED'] as const;
const isPhase = (value: string): value is (typeof PHASES)[number] =>
  (PHASES as readonly string[]).includes(value);
type Message = { tone: 'ok' | 'error'; text: string };

function TeamVoteCard({
  entry,
  onMessage,
}: {
  entry: Entry;
  onMessage: (message: Message | null) => void;
}) {
  const t = useTranslations('review');
  const format = useFormatter();
  const errorText = useErrorText();
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const voting = useSite().features.voting;
  const { data } = useCampaign(entry.campaignId);
  const { vote, pending } = useVote();
  const item = data?.items.find((candidate) => candidate.itemId === entry.itemId);
  const count = item ? item.voteCount : entry.voteCount;
  const rank = item ? item.rank : entry.rank;
  const phase = data?.phase ?? entry.phase;
  const limit = voteLimit(data, entry.itemId);
  const label = !voting
    ? t('votingClosed')
    : phase !== 'ONGOING'
      ? isPhase(phase)
        ? t(`phase.${phase}`)
        : t('votingClosed')
      : limit
        ? t(limit)
        : null;

  const cast = async () => {
    if (!me) return router.push(`/login?from=${encodeURIComponent(pathname)}`);
    onMessage(null);
    try {
      const result = await vote(entry.campaignId, entry.itemId);
      await queryClient.invalidateQueries({ queryKey: campaignKey(entry.campaignId) });
      buzz();
      onMessage({ tone: 'ok', text: t('voted', { remaining: result.remainingToday }) });
    } catch (error) {
      onMessage({ tone: 'error', text: errorText(error) });
    }
  };

  return (
    <li className="card p-5">
      <p className="text-sm text-muted">{entry.campaignTitle}</p>
      <p className="mt-2 font-serif text-lg font-bold text-navy">
        {count === null
          ? t('teamVoteHidden')
          : rank !== null && count > 0
            ? t('teamVoteRank', { rank, count: format.number(count) })
            : `${format.number(count)} ${t('votesUnit')}`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          disabled={!!label || pending !== null || (!!me && !data?.my)}
          onClick={() => void cast()}
          className="btn btn-sm btn-flag disabled:cursor-not-allowed disabled:bg-surface disabled:text-faint"
        >
          <Vote className="size-4" aria-hidden="true" />
          {label ?? t('voteForThis')}
        </button>
        <Link href={`/review/vote/${entry.campaignId}`} className="link-yard">
          {t('viewCampaign')}
        </Link>
      </div>
    </li>
  );
}

/**
 * 队伍页的人气投票（11 月调整：当前赛季参赛队伍人气投票）：每个活动一张卡，显示名次和票数，
 * 直接在这里投票；“为这支队伍拉票”调起系统分享，不支持时复制链接。
 */
export function TeamVotes({ votes, teamName }: { votes: Entry[]; teamName: string }) {
  const t = useTranslations('review');
  const [message, setMessage] = useState<Message | null>(null);

  const share = async () => {
    const url = window.location.href.split('#')[0];
    try {
      if (navigator.share) {
        await navigator.share({ title: teamName, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage({ tone: 'ok', text: t('shareCopied') });
    } catch {
      // 用户取消分享时什么也不做
    }
  };

  return (
    <div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {votes.map((entry) => (
          <TeamVoteCard key={entry.itemId} entry={entry} onMessage={setMessage} />
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => void share()} className="btn btn-sm btn-ghost">
          <Share2 className="size-4" aria-hidden="true" />
          {t('shareTeam')}
        </button>
        {message && (
          <p
            role="status"
            className={clsx('text-sm', message.tone === 'ok' ? 'text-lv-deep' : 'text-accent')}
          >
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
