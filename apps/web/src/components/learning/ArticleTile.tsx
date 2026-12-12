import { CalendarDays, MapPin, Pin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { businessDate } from '@/lib/format';
import { timeZoneLabel } from './time-zone';
import type { ArticleCard } from '@/lib/types';
import { categoryTone } from '../brand/category-tone';
import { FlagTag } from '../brand/FlagTag';

/** 文章卡片：封面、日期、分类、标题、摘要；培训和研学再显示活动时间和地点 */
export function ArticleTile({
  article,
  listQuery,
}: {
  article: ArticleCard;
  listQuery?: Record<string, string>;
}) {
  const t = useTranslations('learning');
  const locale = useLocale();
  const { activity } = article;
  return (
    <Link
      href={{ pathname: `/learning/${article.slug}`, query: listQuery }}
      className="group flex h-full flex-col overflow-hidden card transition-shadow hover:shadow-lift"
    >
      <div className="relative aspect-[2/1] overflow-hidden bg-navy/10">
        {article.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
          <img
            src={article.cover.url}
            alt={article.cover.alt}
            className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        )}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
          <FlagTag tone={categoryTone(article.category.code)}>{article.category.name}</FlagTag>
          <time dateTime={article.publishedAt} className="font-num text-sm text-brass-dark">
            {businessDate(article.publishedAt)}
          </time>
          {article.pinned && (
            <span className="inline-flex items-center gap-1 font-medium text-accent">
              <Pin className="size-3" aria-hidden="true" />
              {t('pinned')}
            </span>
          )}
        </p>
        <h3 className="mt-3 line-clamp-2 font-serif font-bold leading-snug text-ink group-hover:text-navy">
          {article.title}
        </h3>
        {article.summary && (
          <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted">{article.summary}</p>
        )}
        {activity && (activity.startAt || activity.location) && (
          <div className="mt-auto space-y-1 pt-4 text-xs text-muted">
            {activity.startAt && (
              <p className="flex items-center gap-1.5">
                <CalendarDays className="size-3.5 text-accent" aria-hidden="true" />
                {businessDate(activity.startAt, activity.timezone ?? 'Asia/Shanghai')}
                {activity.endAt &&
                businessDate(activity.endAt, activity.timezone ?? 'Asia/Shanghai') !==
                  businessDate(activity.startAt, activity.timezone ?? 'Asia/Shanghai')
                  ? ` – ${businessDate(activity.endAt, activity.timezone ?? 'Asia/Shanghai')}`
                  : ''}{' '}
                · {timeZoneLabel(activity.timezone ?? 'Asia/Shanghai', locale, t('beijingTime'))}
              </p>
            )}
            {activity.location && (
              <p className="flex items-center gap-1.5">
                <MapPin className="size-3.5 text-accent" aria-hidden="true" />
                {activity.location}
              </p>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}
