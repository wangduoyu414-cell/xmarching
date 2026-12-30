import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { clsx } from 'clsx';
import { Badge } from '@/components/archive/ArchiveBits';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getOrgCategories, getOrgs } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';
import { ORG_TYPES, oneOf } from '@/lib/archive';
import { regionLabel } from '@/lib/region';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ page?: string; category?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'archive' });
  return { title: t('orgs'), alternates: { languages: alternateLanguages('/orgs') } };
}

/**
 * 机构名录（09 §3.9）：按品类筛。排序不看是否付费；状态只给“档案条目／已认领”、已入驻、创始合作伙伴。
 * “机构中心”开关关着时整页 404。
 */
export default async function OrgsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { page: rawPage, category } = await searchParams;
  const page = Math.max(1, Number(rawPage) || 1);
  const [t, list, categories] = await Promise.all([
    getTranslations('archive'),
    getOrgs(locale, { page, category }),
    getOrgCategories(locale),
  ]);
  if (!list) notFound();
  const names = new Map(categories.map((c) => [c.code, c.name]));
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const query = (next: { page?: number; category?: string }) => {
    const search = new URLSearchParams();
    if (next.category) search.set('category', next.category);
    if (next.page && next.page > 1) search.set('page', String(next.page));
    const s = search.toString();
    return s ? `/orgs?${s}` : '/orgs';
  };

  return (
    <>
      <PageHeader
        title={t('orgs')}
        captionSlot="orgs.organizations"
        en="Organizations"
        subtitle={t('orgsSub')}
      />
      <div className="container-content py-10 md:py-14">
        {categories.length > 0 && (
          <nav aria-label={t('categories')} className="-mx-1 flex flex-wrap gap-2">
            {[{ code: '', name: t('allCategories') }, ...categories].map((c) => {
              const active = (category ?? '') === c.code;
              return (
                <Link
                  key={c.code || 'all'}
                  href={query({ category: c.code || undefined })}
                  aria-current={active ? 'page' : undefined}
                  className={clsx(
                    'inline-flex min-h-11 max-w-full items-center rounded-btn px-3 py-1.5 text-sm font-semibold [overflow-wrap:anywhere]',
                    active ? 'bg-navy text-white' : 'border border-line text-muted hover:text-navy',
                  )}
                >
                  {c.name}
                </Link>
              );
            })}
          </nav>
        )}
        {list.items.length ? (
          <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.items.map((org) => (
              <li key={org.id}>
                <Link
                  href={`/orgs/${org.slug}`}
                  className="card flex h-full gap-3 px-4 py-4 transition-shadow hover:shadow-lift sm:gap-4 sm:px-5"
                >
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-btn bg-surface">
                    {org.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 机构徽标来自 CDN
                      <img
                        src={org.logo.url}
                        alt=""
                        loading="lazy"
                        className="size-full object-contain"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="font-serif text-2xl font-bold text-navy/30"
                      >
                        {[...org.name][0]}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <span className="block font-serif text-lg font-bold leading-snug text-ink">
                      {org.name}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">
                      {[
                        oneOf(ORG_TYPES, org.type) ? t(`orgType.${org.type}`) : null,
                        org.categories.map((code) => names.get(code) ?? code).join('、') || null,
                        org.city || regionLabel(org.regionCode, locale),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      <Badge>{t(`claim.${org.claimStatus}`)}</Badge>
                      {org.membershipStatus === 'ACTIVE' && <Badge>{t('joined')}</Badge>}
                      {org.foundingPartner && <Badge tone="brass">{t('foundingPartner')}</Badge>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-10 text-muted">{t('orgsEmpty')}</p>
        )}
        {pages > 1 && (
          <nav className="mt-10 flex items-center justify-between text-sm" aria-label="pagination">
            {page > 1 ? (
              <Link
                href={query({ page: page - 1, category })}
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
                href={query({ page: page + 1, category })}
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
