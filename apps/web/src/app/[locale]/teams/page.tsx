import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CountryFlag } from '@/components/brand/CountryFlag';
import { SystemIllustration } from '@/components/brand/SystemIllustration';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getTeams } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ page?: string }>;
};

const PAGE_SIZE = 24;
const TYPES = ['SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('teams'),
    description: t('teamsSub'),
    ...(await shareCard(locale, t('teams'), t('teamsSub'))),
    alternates: { languages: alternateLanguages('/teams') },
  };
}

/**
 * 乐团名录（09 §3.6、10 号计划 WP1.7）：队徽、名称、国家和城市、类型。
 * 按城市、项目、是否认领筛选和“本季节目、成员人数”等接口给出后再加。
 */
export default async function TeamsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const [tp, tr, list] = await Promise.all([
    getTranslations('pages'),
    getTranslations('review'),
    getTeams(locale, { page, pageSize: PAGE_SIZE }),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const pager =
    'inline-flex items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy';

  return (
    <>
      <PageHeader
        title={tp('teams')}
        captionSlot="teams.bands"
        en="Bands"
        subtitle={tp('teamsSub')}
      />
      <section className="container-content py-10 md:py-14">
        {list.items.length ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.items.map((team) => {
              const type = TYPES.find((item) => item === team.type);
              return (
                <li key={team.id}>
                  <Link
                    href={`/teams/${team.slug}`}
                    className="card group flex items-center gap-4 p-5 transition-shadow hover:shadow-lift"
                  >
                    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-navy ring-offset-2 ring-offset-white">
                      {team.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 队徽来自 CDN
                        <img
                          src={team.logo.url}
                          alt=""
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-serif text-2xl font-bold text-navy"
                        >
                          {[...team.name][0]}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="block font-serif text-lg font-bold leading-snug text-ink group-hover:text-navy">
                        {team.name}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-sm text-muted">
                        <CountryFlag code={team.countryCode} title={team.country.name} />
                        {[team.country.name, team.city].filter(Boolean).join(' · ')}
                      </span>
                      {type && (
                        <span className="mt-2 inline-block rounded-btn px-1.5 py-0.5 text-xs font-semibold text-navy ring-1 ring-navy/40">
                          {tr(`teamType.${type}`)}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center py-16 text-center">
            <SystemIllustration name="search" />
            <p className="mt-4 font-serif text-lg font-bold text-navy">{tp('teamsEmpty')}</p>
          </div>
        )}
        {pages > 1 && (
          <nav
            aria-label={tr('pagination')}
            className="mt-10 flex items-center justify-center gap-4 text-sm"
          >
            {page > 1 && (
              <Link href={{ pathname: '/teams', query: { page: page - 1 } }} className={pager}>
                {tr('prev')}
              </Link>
            )}
            <span className="font-num text-base text-navy">
              {page} / {pages}
            </span>
            {page < pages && (
              <Link href={{ pathname: '/teams', query: { page: page + 1 } }} className={pager}>
                {tr('next')}
              </Link>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
