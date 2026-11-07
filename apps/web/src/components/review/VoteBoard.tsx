'use client';

import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useMe } from '@/lib/session';
import type { VoteCampaign } from '@/lib/types';
import { useErrorText } from '../account/errors';
import { buzz, campaignKey, useCampaign, useVote } from './hooks';
import { WorkTile } from './WorkTile';

/**
 * 投票活动：今天的剩余票数画成一排点（投出一票熄一个点），候选节目带票数和投票按钮；
 * 票数不公开时显示盖着的铭牌“暂未公开”，和真实的 0 票区分开（docs/04 §5.4）。
 */
export function VoteBoard({ campaign }: { campaign: VoteCampaign }) {
  const t = useTranslations('review');
  const format = useFormatter();
  const errorText = useErrorText();
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { data } = useCampaign(campaign.id);
  const { vote, pending } = useVote();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const live = data ?? campaign;
  const my = data?.my ?? null;
  const { rules } = live;
  const ongoing = live.phase === 'ONGOING';
  const perItem = (my?.perItem ?? {}) as Record<string, number>;
  const remaining = my ? my.remainingToday : rules.votesPerUserPerDay;

  const cast = async (itemId: string) => {
    if (!me) {
      router.push(`/login?from=${encodeURIComponent(pathname)}`);
      return;
    }
    setMessage(null);
    try {
      const result = await vote(live.id, itemId);
      queryClient.setQueryData<VoteCampaign>(campaignKey(live.id), (old) =>
        old
          ? {
              ...old,
              items: old.items.map((item) =>
                item.itemId === itemId ? { ...item, voteCount: result.voteCount } : item,
              ),
              my: {
                votesToday: rules.votesPerUserPerDay - result.remainingToday,
                remainingToday: result.remainingToday,
                perItem: { ...perItem, [itemId]: result.myVotesToday },
                captchaRequired: result.captchaRequired,
              },
            }
          : old,
      );
      buzz();
      setMessage({ tone: 'ok', text: t('voted', { remaining: result.remainingToday }) });
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error) });
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-white/15 py-4">
        <div>
          <p className="text-sm text-white/70">
            {me ? t('remainingToday', { count: remaining }) : t('loginToVote')}
          </p>
          <p aria-hidden="true" className="mt-2 flex flex-wrap gap-1.5">
            {Array.from({ length: rules.votesPerUserPerDay }, (_, index) => (
              <span
                key={index}
                className={clsx(
                  'size-3 rounded-full border transition-colors duration-300',
                  index < remaining
                    ? 'border-flag-yellow bg-flag-yellow'
                    : 'border-white/30 bg-transparent',
                )}
              />
            ))}
          </p>
        </div>
        <ul className="space-y-1 text-xs text-white/60">
          <li>{t('ruleDaily', { count: rules.votesPerUserPerDay })}</li>
          <li>{t('rulePerItem', { count: rules.maxVotesPerItemPerUserPerDay })}</li>
          {rules.requirePhoneVerified && <li>{t('rulePhone')}</li>}
        </ul>
      </div>
      {message && (
        <p
          role="status"
          className={clsx(
            'mt-4 text-sm',
            message.tone === 'ok' ? 'text-brass-light' : 'text-flag-yellow',
          )}
        >
          {message.text}
          {message.tone === 'error' && !me && (
            <Link href="/login" className="ml-2 underline">
              {t('login')}
            </Link>
          )}
        </p>
      )}
      <ul className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {live.items.map((item) => {
          const used = perItem[item.itemId] ?? 0;
          const blocked = !ongoing || remaining <= 0 || used >= rules.maxVotesPerItemPerUserPerDay;
          return (
            <li key={item.itemId}>
              <WorkTile work={item.work} />
              <div className="mt-3 flex items-center justify-between gap-3">
                {item.voteCount !== null ? (
                  <span className="flex items-baseline gap-2">
                    {item.rank !== null && (
                      <span className="bg-brass-plate px-1.5 font-num text-sm text-navy-deep">
                        {item.rank}
                      </span>
                    )}
                    <span className="font-num text-2xl text-brass-light">
                      {format.number(item.voteCount)}
                    </span>
                    <span className="text-xs text-white/60">{t('votesUnit')}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-white/10 px-2 py-1 text-xs text-white/70">
                    <Lock className="size-3.5" aria-hidden="true" />
                    {t('hidden')}
                  </span>
                )}
                <button
                  type="button"
                  disabled={blocked || pending === item.itemId}
                  onClick={() => cast(item.itemId)}
                  className="btn btn-sm btn-red disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/50 disabled:hover:translate-y-0"
                >
                  {used > 0 && !ongoing ? t('votedLabel') : t('voteForThis')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
