import { clsx } from 'clsx';
import { Eye, Heart, Play } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { WorkCard } from '@/lib/types';

export function duration(seconds: number | null): string | null {
  if (!seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/**
 * 节目卡：移入时聚光灯扫过封面；节目名、队伍像转播字幕条压在画面下沿（docs/04 §5.4）。
 * 页面默认是浅色（日场）；放在深色区块里时用 dark。
 */
export function WorkTile({ work, tone = 'light' }: { work: WorkCard; tone?: 'dark' | 'light' }) {
  const t = useTranslations('home');
  const format = useFormatter();
  const length = duration(work.durationSec);
  return (
    <Link href={`/works/${work.id}`} className="group block">
      <div className="relative aspect-video overflow-hidden bg-navy-deep">
        {work.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
          <img
            src={work.cover.url}
            alt={work.cover.alt}
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
            loading="lazy"
          />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_236_190/45%),transparent_55%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-12 place-items-center rounded-full border-2 border-white/85 bg-navy-deep/40 text-white transition-transform group-hover:scale-110">
            <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
          </span>
        </span>
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-navy-deep/90 to-transparent px-3 pb-2 pt-8">
          <span className="min-w-0">
            <span className="block truncate border-l-2 border-teng pl-2 text-sm font-semibold text-white">
              {work.title}
            </span>
            {work.team && (
              <span className="block truncate pl-2.5 text-xs text-white/70">{work.team.name}</span>
            )}
          </span>
          {length && <span className="shrink-0 font-num text-xs text-white/85">{length}</span>}
        </span>
      </div>
      <p
        className={clsx(
          'mt-2 flex gap-4 text-xs',
          tone === 'dark' ? 'text-white/55' : 'text-muted',
        )}
      >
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
  );
}
