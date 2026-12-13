import { ArrowUpRight, PenLine, Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { FeedCard } from '@/components/community/FeedCard';
import { ForYou } from '@/components/community/ForYou';
import { SeasonClock } from '@/components/community/SeasonClock';
import { Link, redirect } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getCommunityFeed, getCommunityOverview } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';
import type { FeedType } from '@/lib/types';

type Param = string | string[] | undefined;
type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<Record<string, Param>>;
};

const FEED_TYPES: FeedType[] = [
  'QUESTION',
  'SHOW',
  'RESULT',
  'OPPORTUNITY',
  'GEAR',
  'CARD',
  'CLINIC',
];
const one = (v: Param) => (Array.isArray(v) ? v[0] : v) || undefined;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'community' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community') },
  };
}

/** 北京时间的今天 */
function beijingToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * 社区首页（09 §3.5，按“打开就是内容”改版）：顶部搜索和“提问”，下面一排分区标签，
 * 点哪个就在同一页换成哪类内容（地址跟着变，可以分享）。电脑右侧放赛季时钟、本季概况和档案馆。
 * 信息流有尽头（09 §8.5）；商业内容由内容流按规则插入并标注（FR-54）。提问、回答在学堂完成。
 */
export default async function CommunityPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const clinicId = one(sp.clinicId);
  if (clinicId && /^[a-zA-Z0-9_-]+$/.test(clinicId))
    redirect({ href: '/community/clinics/' + clinicId, locale });
  const tab = one(sp.tab) === 'latest' ? 'latest' : 'recommended';
  const type = FEED_TYPES.find((x) => x === one(sp.type));
  const [t, tg, format, overview, feed] = await Promise.all([
    getTranslations('community'),
    getTranslations('gear'),
    getFormatter(),
    getCommunityOverview(locale),
    getCommunityFeed(locale, { tab, type, cursor: one(sp.cursor), browseId: one(sp.browseId) }),
  ]);
  if (!overview) notFound();

  const query = (q: { tab?: string; type?: string; cursor?: string; browseId?: string }) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(q))
      if (v && !(k === 'tab' && v === 'recommended')) s.set(k, v);
    const str = s.toString();
    return `/community${str ? `?${str}` : ''}`;
  };
  // 数字只用真实数据，没有就不显示（09 §8.5）
  const counts = (
    [
      ['activeTeams', overview.counts.activeTeams],
      ['shows', overview.counts.shows],
      ['answeredQuestions', overview.counts.answeredQuestions],
      ['newOrgs', overview.counts.newOrgs],
    ] as const
  ).filter(([, v]) => v != null && v > 0);
  const archive = [
    { href: '/teams', icon: 'tenors', title: t('teams') },
    { href: '/orgs', icon: 'marimba', title: t('orgs') },
    { href: '/gear', icon: 'snare', title: tg('title') },
    { href: '/community/clinics', icon: 'mace', title: t('clinics') },
    ...(overview.yearbookPublished
      ? [
          {
            href: `/community/yearbook/${overview.year}`,
            icon: 'flag',
            title: t('yearbook', { year: overview.year }),
          },
        ]
      : []),
    { href: '/experts', icon: 'mace', title: t('experts') },
    { href: '/review', icon: 'cymbals', title: t('review') },
    { href: '/community/rules', icon: 'flag', title: t('rules') },
  ];
  const chip = (active: boolean) =>
    active ? 'border-navy bg-navy text-white' : 'border-line bg-card text-ink hover:border-navy';

  return (
    <>
      <section className="forum-mast">
        <div className="container-content flex flex-wrap items-end justify-between gap-4 py-6">
          <div>
            <h1 className="font-serif text-3xl font-bold [overflow-wrap:anywhere]">
              <span aria-hidden="true" className="march-flags" />
              {t('title')}
            </h1>
            <p className="mt-2 text-sm [overflow-wrap:anywhere]">{t('sub')}</p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <form
              action={`/${locale.toLowerCase()}/search`}
              className="relative min-w-0 flex-1 sm:w-80"
            >
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
              />
              <input
                name="q"
                type="search"
                aria-label={t('searchPlaceholder')}
                placeholder={t('searchPlaceholder')}
                className="h-11 w-full rounded-[3px] border border-line bg-card pl-9 pr-3 text-sm text-ink"
              />
            </form>
            {overview.writeEnabled && (
              <>
                {/* 提问在学堂完成（要填声部、水平、场景），学堂是同域的另一个应用，整页跳转 */}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用跳转 */}
                <a href="/learn/community/ask" className="btn btn-navy h-11 shrink-0">
                  <PenLine aria-hidden="true" className="size-4" />
                  {t('ask')}
                </a>
              </>
            )}
          </div>
        </div>
      </section>

      <nav
        aria-label={t('filters')}
        className="forum-tabs sticky top-[4.625rem] z-20 border-b border-line bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85"
      >
        <div className="container-content flex items-center gap-2 overflow-x-auto py-3">
          {(['recommended', 'latest'] as const).map((x) => (
            <Link
              key={x}
              href={query({ tab: x, type })}
              aria-current={tab === x ? 'page' : undefined}
              className={`shrink-0 border-b-2 px-1 py-1.5 text-sm font-semibold ${tab === x ? 'border-zhu text-navy' : 'border-transparent text-muted hover:text-navy'}`}
            >
              {t(x)}
            </Link>
          ))}
          <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-line" />
          <Link
            href={query({ tab })}
            aria-current={!type ? 'page' : undefined}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${chip(!type)}`}
          >
            {t('all')}
          </Link>
          {FEED_TYPES.map((x) => (
            <Link
              key={x}
              href={query({ tab, type: x })}
              aria-current={type === x ? 'page' : undefined}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${chip(type === x)}`}
            >
              {t(`type.${x}`)}
            </Link>
          ))}
        </div>
      </nav>

      <div className="container-content py-8 [--focus-inset:9.5rem]">
        {/* 手机上内容优先：赛季时钟只留一行，平板以上显示完整时钟 */}
        <div className="md:hidden">
          <SeasonClock overview={overview} today={beijingToday()} variant="line" />
        </div>
        <div className="hidden md:block">
          <SeasonClock overview={overview} today={beijingToday()} />
        </div>
        <div className="mt-4 grid gap-8 md:mt-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="min-w-0 space-y-3">
            <ForYou />
            {feed?.items.length ? (
              feed.items.map((item) => <FeedCard key={`${item.type}-${item.id}`} item={item} />)
            ) : (
              <p className="rounded-[4px] bg-surface px-5 py-8 text-center text-sm text-muted">
                {t('emptyFeed')}
              </p>
            )}
            {feed?.hasMore && feed.nextCursor ? (
              <Link
                href={query({
                  tab,
                  type,
                  cursor: feed.nextCursor,
                  browseId: feed.browseId ?? undefined,
                })}
                className="btn btn-ghost mx-auto mt-4 flex w-fit"
              >
                {t('more')}
              </Link>
            ) : (
              feed &&
              feed.items.length > 0 && (
                <p className="pt-4 text-center text-sm text-faint">{t('end')}</p>
              )
            )}
          </div>

          <aside className="space-y-6 lg:sticky lg:top-36 lg:self-start">
            {counts.length > 0 && (
              <section>
                <h2 className="font-serif font-bold text-navy">{t('counts')}</h2>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  {counts.map(([key, value]) => (
                    <div key={key} className="rounded-[4px] bg-surface px-3 py-2">
                      <dt className="text-xs text-muted">{t(key)}</dt>
                      <dd className="font-num text-xl font-semibold text-navy">
                        {format.number(value!)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <section>
              <h2 className="font-serif font-bold text-navy">{t('explore')}</h2>
              <ul className="mt-2 space-y-1">
                {archive.map((a) => (
                  <li key={a.href}>
                    <Link
                      href={a.href}
                      className="flex items-center gap-3 rounded-[3px] px-2 py-2 text-sm text-ink hover:bg-surface hover:text-navy"
                    >
                      <svg aria-hidden="true" className="size-6 shrink-0 text-navy">
                        <use href={`/art/instrument-icons.svg#${a.icon}`} />
                      </svg>
                      {a.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="border-t border-line pt-4 text-sm text-muted">
              <p>{t('joinSub')}</p>
              {/* 学堂是同域的另一个应用，整页跳转 */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用跳转 */}
              <a
                href="/learn/community"
                className="mt-2 inline-flex items-center gap-1 font-semibold text-navy"
              >
                {t('join')}
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </a>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
