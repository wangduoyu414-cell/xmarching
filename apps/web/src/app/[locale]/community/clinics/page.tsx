import { SponsorBadge, type SponsorInfo } from '@xmarching/community-ui';
import { Calendar, Clapperboard, Radio } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/brand/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getClinics } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'clinics' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community/clinics') },
  };
}

/**
 * 看片会列表（WP2.4 / FR-57）：公开看片会场次列表，含模式（异步/实时）、状态与赞助署名。
 */
export default async function ClinicsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, ts, format, list] = await Promise.all([
    getTranslations('clinics'),
    getTranslations('sponsor'),
    getFormatter(),
    getClinics(locale, 1),
  ]);
  const items = list?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('title')}
        captionSlot="community_clinics.clinics"
        en="Clinics"
        subtitle={t('sub')}
      />
      <div className="container-content py-10 md:py-14">
        {items.length ? (
          <ul className="grid gap-5 md:grid-cols-2">
            {items.map((clinic) => (
              <li key={clinic.id} className="card flex flex-col justify-between p-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-btn bg-surface px-2 py-0.5 font-semibold text-navy">
                      {clinic.mode === 'LIVE' ? (
                        <Radio className="size-3.5 text-zhu" aria-hidden="true" />
                      ) : (
                        <Clapperboard className="size-3.5" aria-hidden="true" />
                      )}
                      {t(`mode.${clinic.mode}`)}
                    </span>
                    <span className="rounded-btn border border-line px-2 py-0.5 text-muted">
                      {t(`status.${clinic.status}`)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-num text-muted">
                      <Calendar className="size-3.5" aria-hidden="true" />
                      {format.dateTime(new Date(clinic.date), {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Shanghai',
                      })}
                    </span>
                  </div>
                  <h2 className="mt-3 font-serif text-xl font-bold text-navy">
                    <Link href={`/community/clinics/${clinic.id}`} className="hover:underline">
                      {clinic.title}
                    </Link>
                  </h2>
                  {clinic.sponsor &&
                    typeof clinic.sponsor === 'object' &&
                    'orgName' in clinic.sponsor && (
                      <SponsorBadge
                        variant="compact"
                        interactive={false}
                        sponsor={clinic.sponsor as SponsorInfo}
                        labelText={ts('label')}
                        className="mt-3"
                      />
                    )}
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <Link
                    href={`/community/clinics/${clinic.id}`}
                    className="link-yard text-sm font-semibold"
                  >
                    {t('submissions')} →
                  </Link>
                  {clinic.liveSessionId && (
                    <a
                      href={`/learn/live/${clinic.liveSessionId}`}
                      className="text-xs font-semibold text-navy hover:underline"
                    >
                      {t('watchLive')}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState text={t('empty')} />
        )}
      </div>
    </>
  );
}
