import { clsx } from 'clsx';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ShowPublic } from '@/lib/types';

/** 入口只接收公开节目引用。海报按原比例显示，和旁边的录像播放入口分开。 */
export function ShowLink({
  show,
  caption,
  thumbnail = true,
  dark = false,
}: {
  show: Pick<ShowPublic, 'id' | 'title' | 'cover'>;
  caption?: string;
  thumbnail?: boolean;
  dark?: boolean;
}) {
  const t = useTranslations('archive');
  return (
    <Link
      href={`/shows/${show.id}`}
      className={clsx(
        'group flex min-h-11 w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm [overflow-wrap:anywhere]',
        dark ? 'text-white' : 'text-navy',
      )}
    >
      {thumbnail && show.cover && (
        // eslint-disable-next-line @next/next/no-img-element -- 公开节目封面来自 CDN
        <img
          src={show.cover.url}
          alt=""
          loading="lazy"
          decoding="async"
          className="aspect-video w-20 max-w-full rounded-btn bg-surface object-contain sm:w-24"
        />
      )}
      <span className="min-w-0 flex-[1_1_7rem] leading-snug">
        <span className={clsx('mr-2 text-xs', dark ? 'text-white/80' : 'text-muted')}>
          {caption ?? t('show')}
        </span>
        <span className="font-semibold underline decoration-current/35 underline-offset-4 group-hover:decoration-current">
          {show.title}
        </span>
      </span>
    </Link>
  );
}
