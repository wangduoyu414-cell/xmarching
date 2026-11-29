import { ExternalLink, Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArchiveFace, Badge, Fact } from '@/components/archive/ArchiveBits';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import type { AppLocale } from '@/i18n/routing';
import { getDisclosures, getOrg, getOrgCategories } from '@/lib/api';
import { ORG_TYPES, oneOf } from '@/lib/archive';
import { regionLabel } from '@/lib/region';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const org = await getOrg(locale, slug);
  if (!org) return {};
  return {
    title: org.name,
    ...shareCard(org.name, org.intro || undefined, org.logo?.url),
    alternates: { languages: alternateLanguages(`/orgs/${slug}`) },
  };
}

/**
 * 机构页（09 §3.9）：名称、品类、地区和状态；简介；和联盟有利益关系时自动显示说明。
 * 产品、服务过的节目、服务数据、评价随机构中心和需求单页面接入。任何情况下都没有私聊。
 */
export default async function OrgPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, org, categories] = await Promise.all([
    getTranslations('archive'),
    getOrg(locale, slug),
    getOrgCategories(locale),
  ]);
  if (!org) notFound();
  const disclosures = await getDisclosures(locale, 'ORG', org.id);
  const names = new Map(categories.map((c) => [c.code, c.name]));
  const type = oneOf(ORG_TYPES, org.type) ? t(`orgType.${org.type}`) : null;
  const place = org.city || regionLabel(org.regionCode, locale);

  return (
    <>
      <PageHeader title={org.name} en="" kicker={[type, place].filter(Boolean).join(' · ')} />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ArchiveFace name={org.name} image={org.logo} />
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
              <SectionTitle title={t('about')} en="About" />
              <p className="whitespace-pre-line leading-relaxed text-ink">{org.intro}</p>
            </section>
          )}
          {disclosures.length > 0 && (
            <section aria-labelledby="disclosure-title" className="card px-5 py-4">
              <h2
                id="disclosure-title"
                className="flex items-center gap-2 font-serif text-lg font-bold text-navy"
              >
                <Info className="size-5" aria-hidden="true" />
                {t('disclosure')}
              </h2>
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
                {disclosures.map((item) => (
                  <li key={item.id}>
                    <span className="font-semibold">
                      {t.has(`relation.${item.relationType}`)
                        ? t(`relation.${item.relationType}`)
                        : item.relationType}
                    </span>
                    {typeof item.statement === 'string' && item.statement
                      ? `：${item.statement}`
                      : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {org.claimStatus === 'UNCLAIMED' && (
            <p className="border-l-2 border-brass pl-4 text-sm leading-relaxed text-muted">
              {t('unclaimed')} {/* 认领在学堂完成（09 §5.1）；学堂是同域的另一个应用，整页跳转 */}
              <a
                href={`/learn/claim?type=ORG&id=${encodeURIComponent(org.id)}&name=${encodeURIComponent(org.name)}`}
                className="font-semibold text-navy underline underline-offset-4"
              >
                {t('claimOrg')}
              </a>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
