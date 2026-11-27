import { BookOpen, CalendarDays, ShoppingBag, UserRound } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Fragment } from 'react';
import { Link } from '@/i18n/navigation';
import { highlightParts } from '@/lib/highlight';
import type { SearchItem, SearchType } from '@/lib/types';

/** 结果分组的顺序（docs/04 §5.10：赛事、文章、商品…） */
export const SEARCH_TYPES: SearchType[] = ['EVENT', 'ARTICLE', 'PRODUCT', 'EXPERT'];
export const TYPE_ICON = {
  EVENT: CalendarDays,
  ARTICLE: BookOpen,
  PRODUCT: ShoppingBag,
  EXPERT: UserRound,
} as const;
const HREF: Record<SearchType, (slug: string) => string> = {
  EXPERT: (id) => `/experts/${id}`,
  EVENT: (slug) => `/events/${slug}`,
  ARTICLE: (slug) => `/learning/${slug}`,
  PRODUCT: (slug) => `/shop/${slug}`,
};

function Marked({ html }: { html: string }) {
  return highlightParts(html).map((part, index) =>
    part.hit ? (
      <mark key={index} className="bg-brass-light/45 px-0.5 text-inherit">
        {part.text}
      </mark>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

/** 一条搜索结果：类型、分类、日期，命中的词用铜黄底标出，右侧是封面 */
export function SearchHit({ item, showType = true }: { item: SearchItem; showType?: boolean }) {
  const t = useTranslations('search');
  const format = useFormatter();
  const Icon = TYPE_ICON[item.type];
  // 分组显示时组标题已经写了类型，条目里不再重复
  const meta = [
    showType ? t(`type.${item.type}`) : null,
    item.category?.name,
    item.date && item.type !== 'PRODUCT'
      ? format.dateTime(new Date(item.date), { dateStyle: 'medium' })
      : null,
  ].filter(Boolean);
  return (
    <li>
      <Link
        href={HREF[item.type](item.type === 'EXPERT' ? item.id : item.slug)}
        className="group flex gap-4 border-b border-line py-5 sm:gap-6"
      >
        <span className="min-w-0 flex-1">
          {meta.length > 0 && (
            <span className="mb-1.5 flex items-center gap-2 text-xs text-muted">
              <Icon className="size-3.5 shrink-0 text-brass" aria-hidden="true" />
              {meta.join(' · ')}
            </span>
          )}
          <span className="block font-serif text-lg font-bold leading-snug text-ink group-hover:text-navy">
            {item.highlight.title ? <Marked html={item.highlight.title} /> : item.title}
          </span>
          {item.summary && (
            <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">
              {item.highlight.summary ? <Marked html={item.highlight.summary} /> : item.summary}
            </span>
          )}
        </span>
        {item.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
          <img
            src={item.cover.url}
            alt=""
            loading="lazy"
            className="h-20 w-28 shrink-0 bg-surface object-cover sm:h-24 sm:w-36"
          />
        )}
      </Link>
    </li>
  );
}
