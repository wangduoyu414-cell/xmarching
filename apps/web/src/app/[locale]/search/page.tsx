import { clsx } from 'clsx';
import { ArrowRight, Search as SearchIcon } from 'lucide-react';
import type { Metadata } from 'next';
import Form from 'next/form';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DrillX } from '@/components/brand/DrillX';
import { EmptyState } from '@/components/brand/EmptyState';
import { SearchHit, TYPE_ICON } from '@/components/search/SearchHit';
import { getPathname, Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getSearch } from '@/lib/api';
import { LEARN_COURSES } from '@/lib/academy-catalog';
import { searchOptions, WEB_SEARCH_TYPES } from '@/lib/web-search';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { SearchResult, SearchType } from '@/lib/types';

type Param = string | string[] | undefined;
type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ q?: Param; type?: Param; page?: Param }>;
};

/** 选了类型时每页条数；“全部”一次取前 60 条按类型分组，每组先显示 5 条 */
const PAGE_SIZE = 20;
const ALL_SIZE = 60;
const GROUP_SIZE = 5;
/** 没有搜索词时，按类型直接去对应栏目 */
const BROWSE: Partial<Record<SearchType, string>> = {
  EVENT: '/season',
  TEAM: '/teams',
  ORG: '/orgs',
  COURSE: LEARN_COURSES,
  QUESTION: '/community/questions',
  GEAR: '/gear',
  ARTICLE: '/learning',
  PRODUCT: '/shop',
  EXPERT: '/experts',
};

const one = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? '';

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { q } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('search'),
    ...(await shareCard(locale, t('search'), t('searchSub'))),
    description: t('searchSub'),
    alternates: { languages: alternateLanguages('/search') },
    ...(one(q) ? { robots: { index: false } } : {}),
  };
}

/** 搜索“检阅台”：大搜索框，结果按赛事、文章、商品、人物分组，每组有类型图标 */
export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const q = one(query.q).trim().slice(0, 50);
  const { type, page, academyHref, academyType } = searchOptions(
    q,
    one(query.type),
    one(query.page),
  );
  const [t, tp, nav] = await Promise.all([
    getTranslations('search'),
    getTranslations('pages'),
    getTranslations('nav'),
  ]);

  let result: SearchResult | null = null;
  let overall: SearchResult | null = null;
  if (q) {
    try {
      // 选了类型时，各类型的数量另取一次（筛选后的统计只剩这一类）
      [result, overall] = await Promise.all([
        getSearch(
          locale,
          type ? { q, type, page, pageSize: PAGE_SIZE } : { q, pageSize: ALL_SIZE },
        ),
        type ? getSearch(locale, { q, pageSize: 1 }).catch(() => null) : null,
      ]);
    } catch {
      result = null;
    }
  }
  const summary = overall ?? result;
  const partial = !!type && !overall;
  const counts = summary?.facets.types ?? {};
  const total = summary?.total ?? 0;
  const pages = result && type ? Math.ceil(result.total / PAGE_SIZE) : 1;

  const browse = (
    <section>
      <h2 className="font-serif text-xl font-bold text-navy">{t('browse')}</h2>
      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4">
        {(Object.keys(BROWSE) as SearchType[]).map((item) => {
          const Open = item === 'COURSE' ? 'a' : Link;
          const Icon = TYPE_ICON[item];
          return (
            <li key={item}>
              <Open
                href={BROWSE[item]!}
                className="group card flex h-full min-h-14 items-center gap-2 px-2 py-3 transition-shadow hover:shadow-lift sm:gap-4 sm:p-5"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy text-white sm:size-10">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 font-serif text-base font-bold text-ink [overflow-wrap:anywhere] group-hover:text-navy sm:text-lg">
                  {t(`type.${item}`)}
                </span>
                <ArrowRight
                  className="hidden size-4 shrink-0 text-brass md:block"
                  aria-hidden="true"
                />
              </Open>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <>
      <section className="relative overflow-hidden bg-card text-navy">
        <DrillX className="pointer-events-none absolute -right-6 top-1/2 hidden h-[120%] -translate-y-1/2 text-navy/10 md:block" />
        <div className={clsx('container-content relative', q ? 'py-4 md:py-5' : 'py-7 md:py-12')}>
          <h1 className={q ? 'sr-only' : 'font-serif text-3xl font-bold md:text-[2.75rem]'}>
            {tp('search')}
          </h1>
          <Form
            action={getPathname({ href: '/search', locale })}
            role="search"
            className={clsx(
              !q && 'mt-5',
              'flex max-w-3xl items-center gap-3 border-b-2 border-line-strong transition-colors focus-within:border-navy',
            )}
          >
            <SearchIcon className="size-6 shrink-0 text-navy" aria-hidden="true" />
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              maxLength={50}
              required
              placeholder={t('placeholder')}
              aria-label={t('placeholder')}
              className="min-w-0 flex-1 bg-transparent py-3 font-serif text-xl text-navy outline-none placeholder:text-faint md:text-3xl"
            />
            <button type="submit" className="btn btn-flag mb-1 shrink-0">
              {t('submit')}
            </button>
          </Form>
          <div className="mt-2 flex max-w-3xl flex-wrap items-center justify-between gap-x-5 gap-y-1 text-sm">
            <p className="text-muted">{tp('searchSub')}</p>
            {q && (
              <a
                href={academyHref}
                className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-navy underline-offset-4 hover:underline"
              >
                {nav('academy')} · {academyType ? t(`type.${academyType}`) : t('submit')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
        <div aria-hidden="true" className="yard-ruler h-2.5" />
      </section>

      <div
        className={clsx(
          'container-content [overflow-wrap:anywhere]',
          q ? 'py-4 md:py-5' : 'py-6 md:py-10',
        )}
      >
        {!q ? (
          browse
        ) : !result ? (
          // 搜索服务不可用（WP4.2）：说明暂不可用，不当成“没有结果”；给出可以直接逛的入口
          <>
            <EmptyState
              text={t('failed')}
              action={
                <a
                  href={getPathname({
                    locale,
                    href: { pathname: '/search', query: type ? { q, type, page } : { q } },
                  })}
                  className="btn btn-navy"
                >
                  {tp('retry')}
                </a>
              }
            />
            <div className="mt-10">{browse}</div>
          </>
        ) : total === 0 && !type ? (
          <>
            <EmptyState illustration="search" text={t('empty', { q })} />
            <div className="mt-8">{browse}</div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">
              {type && <span className="mr-2 font-semibold text-navy">{t(`type.${type}`)}</span>}
              {t('resultCount', { count: result.total, q })}
              {type && overall && (
                <span className="ml-2 inline-block">
                  · {t('all')} {overall.total}
                </span>
              )}
            </p>
            <nav
              aria-label={t('filter')}
              className="mt-4 flex flex-wrap gap-2 border-b border-line pb-5"
            >
              {[undefined, ...WEB_SEARCH_TYPES].map((item) => {
                const count =
                  item && item === type
                    ? result.total
                    : item
                      ? (counts[item] ?? 0)
                      : partial
                        ? undefined
                        : total;
                if (item && item !== type && !count) return null;
                const Icon = item ? TYPE_ICON[item] : null;
                return (
                  <Link
                    key={item ?? 'ALL'}
                    href={{ pathname: '/search', query: item ? { q, type: item } : { q } }}
                    aria-current={item === type ? 'page' : undefined}
                    className={clsx(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
                      item === type
                        ? 'border-navy bg-navy text-white'
                        : 'border-line bg-card text-ink hover:border-navy',
                    )}
                  >
                    {Icon && <Icon className="size-3.5" aria-hidden="true" />}
                    {item ? t(`type.${item}`) : t('all')}
                    {count !== undefined && (
                      <span className="font-num text-xs opacity-80">{count}</span>
                    )}
                  </Link>
                );
              })}
            </nav>

            {type && !result.items.length ? (
              <EmptyState
                illustration="search"
                text={
                  result.total > 0
                    ? t('viewAll', { count: result.total })
                    : t(`type.${type}`) + ' · ' + t('empty', { q })
                }
                action={
                  <Link
                    href={{
                      pathname: '/search',
                      query: result.total > 0 && page > 1 ? { q, type } : { q },
                    }}
                    className="btn btn-navy"
                  >
                    {result.total > 0 && page > 1
                      ? t('viewAll', { count: result.total })
                      : overall?.total
                        ? t('viewAll', { count: overall.total })
                        : t('all')}
                  </Link>
                }
              />
            ) : type ? (
              <>
                <ul>
                  {result.items.map((item) => (
                    <SearchHit key={`${item.type}-${item.id}`} item={item} />
                  ))}
                </ul>
                {pages > 1 && (
                  <nav className="mt-8 flex flex-wrap items-center justify-between gap-2 text-sm">
                    {page > 1 ? (
                      <Link
                        href={{ pathname: '/search', query: { q, type, page: page - 1 } }}
                        className="btn btn-ghost"
                      >
                        {t('prev')}
                      </Link>
                    ) : (
                      <span />
                    )}
                    <span className="font-num text-muted">{t('pageOf', { page, pages })}</span>
                    {page < pages ? (
                      <Link
                        href={{ pathname: '/search', query: { q, type, page: page + 1 } }}
                        className="btn btn-ghost"
                      >
                        {t('next')}
                      </Link>
                    ) : (
                      <span />
                    )}
                  </nav>
                )}
              </>
            ) : (
              WEB_SEARCH_TYPES.filter((item) => (counts[item] ?? 0) > 0).map((item) => {
                const Icon = TYPE_ICON[item];
                const hits = result.items.filter((hit) => hit.type === item).slice(0, GROUP_SIZE);
                const count = counts[item] ?? 0;
                return (
                  <section key={item} className="mt-10">
                    <h2 className="flex items-center gap-2.5 font-serif text-xl font-bold text-navy">
                      <span className="grid size-8 place-items-center rounded-full bg-navy text-white">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      {t(`type.${item}`)}
                      <span className="font-num text-sm font-normal text-muted">{count}</span>
                    </h2>
                    <ul className="mt-1">
                      {hits.map((hit) => (
                        <SearchHit key={`${hit.type}-${hit.id}`} item={hit} showType={false} />
                      ))}
                    </ul>
                    {count > hits.length && (
                      <Link
                        href={{ pathname: '/search', query: { q, type: item } }}
                        className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
                      >
                        {t('viewAll', { count })}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    )}
                  </section>
                );
              })
            )}
          </>
        )}
      </div>
    </>
  );
}
