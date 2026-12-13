import {
  BookOpen,
  Building2,
  CalendarDays,
  Clapperboard,
  Contact,
  Drum,
  GraduationCap,
  MessagesSquare,
  PlayCircle,
  ShoppingBag,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Fragment } from 'react';
import { articleFit } from '@xmarching/image-editor/article-fit';
import { Link } from '@/i18n/navigation';
import { highlightParts } from '@/lib/highlight';
import type { SearchItem, SearchType } from '@/lib/types';

/** 结果分组的顺序：赛事、社区档案（乐团、节目、人物、机构，10 号计划 WP1.7）、文章、文创、名人堂 */
export const SEARCH_TYPES: SearchType[] = [
  'EVENT',
  'TEAM',
  'SHOW',
  'PERSON',
  'ORG',
  'QUESTION',
  'GEAR',
  'COURSE',
  'LESSON',
  'ARTICLE',
  'PRODUCT',
  'EXPERT',
];
export const TYPE_ICON: Record<SearchType, LucideIcon> = {
  EVENT: CalendarDays,
  TEAM: UsersRound,
  SHOW: Clapperboard,
  PERSON: Contact,
  ORG: Building2,
  QUESTION: MessagesSquare,
  GEAR: Drum,
  COURSE: GraduationCap,
  LESSON: PlayCircle,
  ARTICLE: BookOpen,
  PRODUCT: ShoppingBag,
  EXPERT: UserRound,
};
const HREF: Record<SearchType, ((item: SearchItem) => string) | null> = {
  EXPERT: (item) => `/experts/${item.id}`,
  EVENT: (item) => `/events/${item.slug}`,
  TEAM: (item) => `/teams/${item.slug}`,
  // 节目以 id 作稳定路径；人物、机构用 slug（09 §3.7–3.9）
  SHOW: (item) => `/shows/${item.id}`,
  PERSON: (item) => `/people/${item.slug || item.id}`,
  ORG: (item) => `/orgs/${item.slug}`,
  QUESTION: (item) => `/community/questions/${item.id}`,
  GEAR: (item) => `/gear/${item.slug || item.id}`,
  // 课程和课时在学堂（同域另一个应用），用接口给的学堂链接
  COURSE: (item) => item.learnHref ?? `/learning`,
  LESSON: (item) => item.learnHref ?? `/learning`,
  ARTICLE: (item) => `/learning/${item.slug}`,
  PRODUCT: (item) => `/shop/${item.slug}`,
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
  const href = HREF[item.type]?.(item);
  const className = 'group flex gap-4 border-b border-line py-5 sm:gap-6';
  const content = (
    <>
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
          className="h-20 w-28 shrink-0 bg-surface sm:h-24 sm:w-36"
          style={{
            objectFit:
              item.type === 'EXPERT' || item.type === 'ARTICLE'
                ? articleFit(item.cover.width, item.cover.height)
                : 'cover',
          }}
        />
      )}
    </>
  );
  return (
    <li>
      {href?.startsWith('/learn/') ? (
        // 学堂是同域的另一个应用，整页跳转
        <a href={href} className={className}>
          {content}
        </a>
      ) : href ? (
        <Link href={href} className={className}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
