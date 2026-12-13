import { Info } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/brand/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getAllDisclosures } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';
import type { Disclosure } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'archive' });
  return {
    title: t('disclosuresPage'),
    description: t('disclosuresSub'),
    alternates: { languages: alternateLanguages('/about/disclosure') },
  };
}

function targetHref(target: Disclosure['targets'][number]): string | null {
  if (!target.slug) return null;
  switch (target.targetType) {
    case 'ORG':
      return `/orgs/${target.slug}`;
    case 'GEAR':
      return `/gear/${target.slug}`;
    case 'EVENT':
      return `/events/${target.slug}`;
    case 'PRODUCT':
      return `/shop/${target.slug}`;
    default:
      return null;
  }
}

/**
 * 利益关系与赞助公开汇总页（WP1.14 / FR-38 / FR-57）：
 * 调 GET /api/v1/disclosures?lang=，列出全部公开声明并链接至对应公开档案页。
 */
export default async function DisclosurePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, format, items] = await Promise.all([
    getTranslations('archive'),
    getFormatter(),
    getAllDisclosures(locale),
  ]);

  return (
    <>
      <PageHeader
        title={t('disclosuresPage')}
        captionSlot="about_disclosure.disclosures"
        en="Disclosures"
        subtitle={t('disclosuresSub')}
      />
      <div className="container-content py-10 md:py-14">
        {items.length ? (
          <ul className="max-w-3xl space-y-4">
            {items.map((item) => (
              <li key={item.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-serif text-base font-bold text-navy">
                    <Info className="size-4 shrink-0" aria-hidden="true" />
                    {t.has(`relation.${item.relationType}`)
                      ? t(`relation.${item.relationType}`)
                      : item.relationType}
                  </span>
                  {(item.startsAt || item.endsAt) && (
                    <span className="font-num text-xs text-muted">
                      {[
                        item.startsAt
                          ? format.dateTime(new Date(item.startsAt), { dateStyle: 'medium' })
                          : null,
                        item.endsAt
                          ? format.dateTime(new Date(item.endsAt), { dateStyle: 'medium' })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' – ')}
                    </span>
                  )}
                </div>
                {item.statement && (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {item.statement}
                  </p>
                )}
                {item.targets.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
                    <span className="text-muted">{t('disclosureTargets')}</span>
                    {item.targets.map((target) => {
                      const href = targetHref(target);
                      const label = target.name || target.slug || target.targetId;
                      return href ? (
                        <Link
                          key={`${target.targetType}-${target.targetId}`}
                          href={href}
                          className="rounded-btn border border-line bg-surface px-2.5 py-1 font-semibold text-navy hover:border-navy"
                        >
                          {label}
                        </Link>
                      ) : (
                        <span
                          key={`${target.targetType}-${target.targetId}`}
                          className="rounded-btn bg-surface px-2.5 py-1 text-ink"
                        >
                          {label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState text={t('disclosuresEmpty')} />
        )}
      </div>
    </>
  );
}
