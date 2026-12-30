import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { ArchiveFace, Badge, ClaimNote, Fact } from '@/components/archive/ArchiveBits';
import { DisclosureBlock } from '@/components/archive/DisclosureBlock';
import { SceneCsButton } from '@/components/SceneCsButton';
import { ProductGallery } from '@/components/shop/ProductGallery';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import {
  getCustomerServices,
  getDisclosures,
  getOrg,
  getOrgCategories,
  getOrgProducts,
  getSite,
} from '@/lib/api';
import { ORG_TYPES, oneOf } from '@/lib/archive';
import { formatMoney } from '@/lib/currency';
import { regionLabel } from '@/lib/region';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale; slug: string }>;
  searchParams: Promise<{ products?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const org = await getOrg(locale, slug);
  if (!org) return {};
  return {
    title: org.name,
    ...(await shareCard(locale, org.name, org.intro || undefined, org.logo?.url)),
    alternates: { languages: alternateLanguages(`/orgs/${slug}`) },
  };
}

/**
 * 机构页（09 §3.9）：名称、品类、地区和状态；简介；和联盟有利益关系时自动显示说明。
 */
export default async function OrgPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, org, categories] = await Promise.all([
    getTranslations('archive'),
    getOrg(locale, slug),
    getOrgCategories(locale),
  ]);
  if (!org) notFound();
  const requested = Number((await searchParams).products);
  const page =
    Number.isSafeInteger(requested) && requested > 0 && requested <= 10000 ? requested : 1;
  const [disclosures, sceneCs, products, site] = await Promise.all([
    getDisclosures(locale, 'ORG', org.id),
    getCustomerServices(locale, 'ORG', org.id),
    getOrgProducts(locale, org.id, page),
    getSite(locale),
  ]);
  const pages = products ? Math.ceil(products.total / products.pageSize) : 0;
  const productPage = (value: number) => `/orgs/${slug}?products=${value}#products`;
  const text = (labels?: Record<string, string>) =>
    labels?.[locale] ||
    labels?.['zh-CN'] ||
    labels?.en ||
    Object.values(labels ?? {}).find(Boolean) ||
    '';
  const names = new Map(categories.map((c) => [c.code, c.name]));
  const type = oneOf(ORG_TYPES, org.type) ? t(`orgType.${org.type}`) : null;
  const place = org.city || regionLabel(org.regionCode, locale);

  return (
    <>
      <PageHeader title={org.name} en="" kicker={[type, place].filter(Boolean).join(' · ')} />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ArchiveFace name={org.name} image={org.logo} />
          <ArchiveActions targetType="ORG" targetId={org.id} title={org.name} />
          <SceneCsButton items={sceneCs} />
          <p className="flex flex-wrap gap-1.5">
            <Badge>{t(`claim.${org.claimStatus}`)}</Badge>
            {org.membershipStatus === 'ACTIVE' && <Badge>{t('joined')}</Badge>}
            {org.foundingPartner && <Badge tone="brass">{t('foundingPartner')}</Badge>}
          </p>
          <dl className="space-y-2 text-sm">
            {org.categories.length > 0 && (
              <Fact label={t('categories')}>
                {org.categories.map((code) => names.get(code) ?? code).join('、')}
              </Fact>
            )}
            {place && <Fact label={t('region')}>{place}</Fact>}
          </dl>
          {org.website && (
            <a
              href={org.website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm text-navy underline-offset-4 hover:underline"
            >
              {t('website')}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </aside>
        <div className="min-w-0 space-y-12">
          {org.intro && (
            <section>
              <SectionTitle title={t('about')} captionSlot="orgs_slug.about" en="About" />
              <p className="whitespace-pre-line leading-relaxed text-ink">{org.intro}</p>
            </section>
          )}
          <DisclosureBlock disclosures={disclosures} />
          {products && products.total > 0 && (
            <section id="products" className="scroll-mt-24">
              <SectionTitle title={t('orgProducts')} en="Products & services" />
              <ul className="divide-y divide-line">
                {products.items.map((product) => {
                  const name = text(product.name);
                  const description = text(product.description);
                  const price = product.price;
                  const currency = site.currencies.find((c) => c.code === price?.currency);
                  return (
                    <li key={product.id} className="py-7 first:pt-0 last:pb-0">
                      <article
                        className={
                          product.images.length
                            ? 'grid gap-6 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'
                            : ''
                        }
                      >
                        {product.images.length > 0 && (
                          <ProductGallery images={product.images} name={name} landscape />
                        )}
                        <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
                          <h3 className="font-serif text-xl font-bold leading-snug text-navy">
                            {name}
                          </h3>
                          {price && currency && (
                            <p className="font-num text-lg font-semibold text-navy">
                              {formatMoney(price.amount, currency.code, currency.exponent, locale)}{' '}
                              <span className="text-sm">{currency.code}</span>
                            </p>
                          )}
                          {description && (
                            <p className="whitespace-pre-line leading-relaxed text-ink">
                              {description}
                            </p>
                          )}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
              {(page > 1 || pages > 1) && (
                <nav
                  aria-label={t('orgProducts')}
                  className="mt-6 flex items-center justify-between gap-4 text-sm text-navy"
                >
                  {page > 1 ? (
                    <Link href={productPage(Math.min(pages, page - 1))} className="py-3 underline">
                      {t('prev')}
                    </Link>
                  ) : (
                    <span />
                  )}
                  {page <= pages && (
                    <span className="font-num">
                      {page} / {pages}
                    </span>
                  )}
                  {page < pages ? (
                    <Link href={productPage(page + 1)} className="py-3 underline">
                      {t('next')}
                    </Link>
                  ) : (
                    <span />
                  )}
                </nav>
              )}
            </section>
          )}
          {org.claimStatus === 'UNCLAIMED' && (
            <ClaimNote
              text={t('unclaimed')}
              link={t('claimLink')}
              type="ORG"
              id={org.id}
              name={org.name}
            />
          )}
        </div>
      </div>
    </>
  );
}
