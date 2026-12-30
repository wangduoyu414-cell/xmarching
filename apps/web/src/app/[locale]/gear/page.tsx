import { clsx } from 'clsx';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getGearCategories, getGearList, getGearRankings } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ category?: string; page?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'gear' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/gear') },
  };
}

/**
 * 装备库（09 §3.10）：按品类浏览；装备榜按在用乐团数排序（同一乐团多个声部只算一次）。
 * 装备库开关关着时 404。
 */
export default async function GearPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { category } = await searchParams;
  const [t, list, categories, rankings] = await Promise.all([
    getTranslations('gear'),
    getGearList(locale, { category }),
    getGearCategories(locale),
    getGearRankings(locale),
  ]);
  if (!list) notFound();
  const names = new Map(categories.map((c) => [c.code, c.name]));

  return (
    <>
      <PageHeader title={t('title')} captionSlot="gear.gear" en="Gear" subtitle={t('sub')} />
      <div className="container-content grid gap-10 py-10 md:py-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {categories.length > 0 && (
            <nav aria-label={t('category')} className="-mx-1 flex flex-wrap gap-2">
              {[{ code: '', name: t('all') }, ...categories].map((c) => (
                <Link
                  key={c.code || 'all'}
                  href={c.code ? `/gear?category=${encodeURIComponent(c.code)}` : '/gear'}
                  aria-current={(category ?? '') === c.code ? 'page' : undefined}
                  className={clsx(
                    'inline-flex min-h-11 max-w-full items-center rounded-btn px-3 py-1.5 text-sm font-semibold [overflow-wrap:anywhere]',
                    (category ?? '') === c.code
                      ? 'bg-navy text-white'
                      : 'border border-line text-muted hover:text-navy',
                  )}
                >
                  {c.name}
                </Link>
              ))}
            </nav>
          )}
          {list.items.length ? (
            <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.items.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/gear/${g.slug}`}
                    className="card flex h-full flex-col overflow-hidden transition-shadow hover:shadow-lift"
                  >
                    <span className="grid aspect-[4/3] place-items-center bg-surface">
                      {g.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 装备图来自 CDN
                        <img
                          src={g.images[0].url}
                          alt={g.images[0].alt || g.name}
                          loading="lazy"
                          className="size-full object-contain"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-serif text-5xl font-bold text-navy/25"
                        >
                          {[...g.name][0]}
                        </span>
                      )}
                    </span>
                    <span className="px-4 py-3 [overflow-wrap:anywhere]">
                      <span className="block font-serif font-bold leading-snug text-ink">
                        {g.name}
                      </span>
                      <span className="mt-1 block text-sm text-muted">
                        {[g.brand?.name, names.get(g.categoryCode)].filter(Boolean).join(' · ')}
                      </span>
                      <span className="mt-1 block font-num text-sm text-navy">
                        {t('inUse', { count: g.teamCount })}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-8 text-muted">{t('empty')}</p>
          )}
        </div>
        {rankings.length > 0 && (
          <aside>
            <SectionTitle title={t('ranking')} captionSlot="gear.ranking" en="Ranking" />
            <p className="-mt-2 mb-3 text-xs text-muted">{t('rankingSub')}</p>
            <ol className="divide-y divide-line border-y border-line">
              {rankings.map((r) => (
                <li key={r.gear.id}>
                  <Link
                    href={`/gear/${r.gear.slug}`}
                    className="flex items-center gap-3 py-2.5 hover:text-navy"
                  >
                    <span className="w-6 font-num text-lg text-navy">{r.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {r.gear.name}
                    </span>
                    <span className="font-num text-sm text-muted">{r.teamCount}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </>
  );
}
