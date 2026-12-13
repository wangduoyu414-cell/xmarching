import { websiteReader } from '@/i18n/website-reader';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getSeasonInquirySummary } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; year: string }> };

function parseYear(raw: string): number | null {
  const y = Number(raw);
  return Number.isInteger(y) && y >= 1900 && y <= 2999 ? y : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, year: raw } = await params;
  const year = parseYear(raw);
  if (!year) return {};
  const t = await getTranslations({ locale, namespace: 'inquirySummary' });
  return {
    title: t('title', { year }),
    description: t('sub'),
    alternates: { languages: alternateLanguages(`/seasons/${year}/inquiry-summary`) },
  };
}

/**
 * 赛季成绩问询公开汇总页（WP3.6 / FR-57）：
 * 调 GET /api/v1/seasons/{year}/inquiry-summary?lang=，按赛事分组展示经人工审核的匿名摘要。
 */
export default async function SeasonInquirySummaryPage({ params }: Props) {
  const { locale, year: raw } = await params;
  const year = parseYear(raw);
  if (!year) notFound();
  setRequestLocale(locale);
  const [t, summary] = await Promise.all([
    getTranslations('inquirySummary'),
    getSeasonInquirySummary(locale, year),
  ]);

  return (
    <>
      <PageHeader
        title={t('title', { year })}
        en={websiteReader(await getTranslations({ locale })).text(
          'captions.inquirySummary.title',
          `Season ${year}`,
          { year: String(year) },
        )}
        subtitle={t('sub')}
      />
      <div className="container-content py-10 md:py-14">
        <Link
          href={{ pathname: '/season', query: { year } }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('viewSeason', { year })}
        </Link>

        {!summary || !summary.published || summary.events.length === 0 ? (
          <div className="card mt-8 max-w-2xl p-6">
            <h2 className="font-serif text-lg font-bold text-navy">{t('notPublishedTitle')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t('notPublishedBody')}</p>
          </div>
        ) : (
          <div className="mt-8 max-w-3xl space-y-6">
            {summary.events.map((ev) => (
              <section key={ev.eventId} className="card p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
                  <h2 className="font-serif text-xl font-bold text-navy">{ev.eventName}</h2>
                  <span className="font-num text-xs text-muted">
                    {t('totalAnswered', { total: ev.total, answered: ev.answered })}
                  </span>
                </div>
                {ev.items.length > 0 ? (
                  <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-ink">
                    {ev.items.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 size-4 shrink-0 text-navy"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted">{t('noItems')}</p>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
