import { clsx } from 'clsx';
import { Users } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { VoteCandidate } from '@/lib/types';
import { CountryFlag } from '../brand/CountryFlag';

type Team = NonNullable<VoteCandidate['team']>;

/** 投票候选队伍：队伍照片在上，国旗紧挨队名，下面是来自哪里（人气投票是给“队伍”投票）。 */
export function TeamTile({ team, tone = 'light' }: { team: Team; tone?: 'dark' | 'light' }) {
  return (
    <Link href={`/teams/${team.slug}`} className="group block" id={`team-${team.slug}`}>
      <div
        className={clsx(
          'relative aspect-video overflow-hidden',
          tone === 'dark' ? 'bg-navy-deep' : 'bg-surface',
        )}
      >
        {team.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- 队伍照片来自 CDN
          <img
            src={team.logo.url}
            alt={team.logo.alt || team.name}
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-yard">
            <Users
              className={clsx('size-12', tone === 'dark' ? 'text-white/30' : 'text-navy/25')}
              aria-hidden="true"
            />
          </span>
        )}
      </div>
      <p
        className={clsx(
          'mt-3 flex items-center gap-2 font-serif text-lg font-bold leading-snug',
          tone === 'dark'
            ? 'text-white group-hover:text-brass-light'
            : 'text-navy underline-offset-4 group-hover:underline',
        )}
      >
        <CountryFlag code={team.countryCode} title={team.country.name} />
        <span className="min-w-0 break-words">{team.name}</span>
      </p>
      <p className={clsx('mt-1 text-sm', tone === 'dark' ? 'text-white/60' : 'text-muted')}>
        {[team.city, team.country.name].filter(Boolean).join(' · ')}
      </p>
    </Link>
  );
}
