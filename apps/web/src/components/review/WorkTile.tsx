import { clsx } from 'clsx';
import { CalendarDays, Eye, Heart, Play } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { WorkCard } from '@/lib/types';
import { ShowLink } from './ShowLink';

export function duration(seconds: number | null): string | null {
  if (!seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/**
 * 播放入口保留完整题名和队名。节目档案和赛事用独立链接，不嵌入播放链接。
 */
export function WorkTile({
  work,
  tone = 'light',
  linkTo,
}: {
  work: WorkCard;
  tone?: 'dark' | 'light';
  linkTo?: 'event' | 'show';
}) {
  const t = useTranslations('home');
  const archive = useTranslations('archive');
  const format = useFormatter();
  const length = duration(work.durationSec);
  const dark = tone === 'dark';
  const cover = work.cover ?? (linkTo === 'show' ? work.show?.cover : null);
  const meta = dark ? 'text-white/80' : 'text-muted';
  return (
    <div className={clsx('min-w-0 [overflow-wrap:anywhere]', dark ? 'text-white' : 'text-navy')}>
      <Link href={`/works/${work.id}`} className="group block">
        <div className="relative aspect-video overflow-hidden bg-navy-deep">
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
            <img
              src={cover.url}
              alt={cover.alt}
              className="absolute inset-0 size-full object-contain"
              loading="lazy"
              decoding="async"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_236_190/45%),transparent_55%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          />
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-12 place-items-center rounded-full border-2 border-white/85 bg-navy-deep/55 text-white transition-transform group-focus-visible:border-teng motion-safe:group-hover:scale-110">
              <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
            </span>
          </span>
          {length && (
            <span className="absolute bottom-2 right-2 rounded-btn bg-navy-deep/85 px-2 py-0.5 font-num text-xs text-white">
              {length}
            </span>
          )}
        </div>
        <div className="mt-3 border-l-2 border-teng pl-2.5">
          <span className="block font-serif font-bold leading-snug group-hover:underline">
            {work.title}
          </span>
          {work.team && <span className={clsx('mt-1 block text-sm', meta)}>{work.team.name}</span>}
        </div>
        <p className={clsx('mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs', meta)}>
          <span>{archive('seasonYear', { year: work.season.year })}</span>
          <span className="inline-flex items-center gap-1">
            <Eye className="size-3.5" aria-hidden="true" />
            {t('views', { count: format.number(work.viewCount) })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Heart className="size-3.5" aria-hidden="true" />
            {t('likes', { count: format.number(work.likeCount) })}
          </span>
        </p>
      </Link>
      {linkTo === 'show' && work.show && (
        <ShowLink show={work.show} caption={archive('teamShows')} dark={dark} thumbnail={false} />
      )}
      {linkTo === 'event' && work.event && (
        <Link
          href={`/events/${work.event.slug}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm underline decoration-current/35 underline-offset-4 hover:decoration-current"
        >
          <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
          {work.event.name}
        </Link>
      )}
    </div>
  );
}
