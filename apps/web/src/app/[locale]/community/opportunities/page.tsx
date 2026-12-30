import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { OpportunityMeta } from '@/components/community/OpportunityMeta';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getOpportunities } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'opportunity' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community/opportunities') },
  };
}

/**
 * 机会与招募（09 §3.12）：类型、地点、时间、截止，是否接受未成年人；商演标“商业演出”。
 * 投递在学堂完成。需求与机会开关关着时 404。
 */
export default async function OpportunitiesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { page: raw } = await searchParams;
  const requested = Number(raw);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  const [t, list] = await Promise.all([
    getTranslations('opportunity'),
    getOpportunities(locale, page),
  ]);
  if (!list) notFound();
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));

  return (
    <>
      <PageHeader
        title={t('title')}
        captionSlot="community_opportunities.opportunities"
        en="Opportunities"
        subtitle={t('sub')}
      />
      <div className="container-content py-10 md:py-14">
        {list.items.length ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {list.items.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/community/opportunities/${item.id}`}
                  className="card block h-full px-5 py-4 transition-shadow hover:shadow-lift"
                >
                  <span className="block font-serif text-lg font-bold leading-snug text-ink">
                    {item.title}
                  </span>
                  <span className="mt-2 block">
                    <OpportunityMeta item={item} locale={locale} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t('empty')}</p>
        )}
        {pages > 1 && (
          <nav className="mt-8 flex items-center justify-between text-sm" aria-label="pagination">
            {page > 1 ? (
              <Link
                href={`/community/opportunities?page=${page - 1}`}
                className="text-navy hover:underline"
              >
                {t('prev')}
              </Link>
            ) : (
              <span />
            )}
            <span className="font-num text-muted">
              {page} / {pages}
            </span>
            {page < pages ? (
              <Link
                href={`/community/opportunities?page=${page + 1}`}
                className="text-navy hover:underline"
              >
                {t('next')}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </>
  );
}
