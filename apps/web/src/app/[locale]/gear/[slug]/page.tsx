import { Box } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { ArchiveFace, Badge, Fact } from '@/components/archive/ArchiveBits';
import { DisclosureBlock } from '@/components/archive/DisclosureBlock';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getDisclosures, getGear, getGearCategories, getGearTeams } from '@/lib/api';
import { oneOf } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

const SPEC_KEYS = ['size', 'weight', 'material', 'color', 'model'] as const;
const ROLES = ['MAKER', 'SELLER', 'REPAIRER'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const gear = await getGear(locale, slug);
  if (!gear) return {};
  return {
    title: gear.name,
    ...(await shareCard(locale, gear.name, undefined, gear.images[0]?.url)),
    alternates: { languages: alternateLanguages(`/gear/${slug}`) },
  };
}

/**
 * 装备页（09 §3.10）：型号与参数、图片；在用的乐团（队徽墙）；销售和维修机构。
 * 乐团管理员在学堂里把它加到本团装备墙（“我们也在用”）。
 */
export default async function GearDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, ta, gear, categories] = await Promise.all([
    getTranslations('gear'),
    getTranslations('archive'),
    getGear(locale, slug),
    getGearCategories(locale),
  ]);
  if (!gear) notFound();
  const [teams, disclosures] = await Promise.all([
    getGearTeams(locale, gear.id),
    getDisclosures(locale, 'GEAR', gear.id),
  ]);
  const inUse = teams.filter((team) => team.status === 'IN_USE');
  const category = categories.find((c) => c.code === gear.categoryCode)?.name;

  return (
    <>
      <PageHeader
        title={gear.name}
        en=""
        kicker={[gear.brand?.name, category].filter(Boolean).join(' · ') || t('title')}
      />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ArchiveFace name={gear.name} image={gear.images[0]} />
          <ArchiveActions targetType="GEAR" targetId={gear.id} title={gear.name} />
          {gear.images.length > 1 && (
            <ul className="grid grid-cols-4 gap-2">
              {gear.images.slice(1, 9).map((image) => (
                <li key={image.id} className="aspect-square overflow-hidden rounded-btn bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 装备图来自 CDN */}
                  <img src={image.url} alt={image.alt || ''} className="size-full object-cover" />
                </li>
              ))}
            </ul>
          )}
          <dl className="space-y-2 text-sm">
            {gear.brand && (
              <Fact label={t('brand')}>
                <Link href={`/orgs/${gear.brand.slug}`} className="text-navy hover:underline">
                  {gear.brand.name}
                </Link>
              </Fact>
            )}
            {category && <Fact label={t('category')}>{category}</Fact>}
          </dl>
          <p className="font-num text-sm font-semibold text-navy">
            {t('inUse', { count: gear.teamCount })}
          </p>
          {gear.model3d && (
            <p className="inline-flex items-center gap-1.5 text-sm text-muted">
              <Box aria-hidden="true" className="size-4" />
              {t('model3d')}
            </p>
          )}
        </aside>
        <div className="min-w-0 space-y-12">
          {gear.specs.length > 0 && (
            <section>
              <SectionTitle
                title={t('specs')}
                captionSlot="gear_slug.specifications"
                en="Specifications"
              />
              <dl className="divide-y divide-line border-y border-line text-sm">
                {gear.specs.map((spec) => (
                  <div key={spec.key} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-muted">
                      {oneOf(SPEC_KEYS, spec.key) ? t(`spec.${spec.key}`) : spec.key}
                    </dt>
                    <dd className="text-right text-ink">{String(spec.value ?? '')}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section>
            <SectionTitle title={t('teams')} captionSlot="gear_slug.bands" en="Bands" />
            {inUse.length ? (
              <ul className="flex flex-wrap gap-2">
                {inUse.map((team) => (
                  <li key={team.id}>
                    <Link
                      href={`/teams/${team.teamSlug}`}
                      className="inline-flex items-center gap-2 rounded-btn border border-line px-3 py-1.5 text-sm hover:border-navy"
                    >
                      <span className="font-semibold text-ink">{team.teamName}</span>
                      {team.sinceYear && (
                        <span className="font-num text-xs text-muted">
                          {t('since', { year: team.sinceYear })}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">{t('teamsEmpty')}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                href={`/learn/manage?gearId=${encodeURIComponent(gear.id)}`}
                className="btn btn-ghost btn-sm"
              >
                {ta('weUseToo')}
              </a>
              <p className="text-xs text-faint">{t('claim')}</p>
            </div>
          </section>

          <DisclosureBlock disclosures={disclosures} />

          {gear.organizations.length > 0 && (
            <section>
              <SectionTitle
                title={t('orgs')}
                captionSlot="gear_slug.sales_repair"
                en="Sales & repair"
              />
              <ul className="space-y-2">
                {gear.organizations.map((org) => (
                  <li key={`${org.role}-${org.slug}`} className="flex items-center gap-3">
                    {oneOf(ROLES, org.role) && <Badge>{t(`role.${org.role}`)}</Badge>}
                    <Link
                      href={`/orgs/${org.slug}`}
                      className="font-semibold text-navy hover:underline"
                    >
                      {org.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
