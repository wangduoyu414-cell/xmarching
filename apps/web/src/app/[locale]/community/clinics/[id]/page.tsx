import { clinicSkillLabel, SponsorBadge, type SponsorInfo } from '@xmarching/community-ui';
import { ArrowLeft, Calendar, Clapperboard, Radio } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/brand/EmptyState';
import { ClinicSubmissionViewer } from '@/components/community/ClinicSubmissionViewer';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getClinic, getClinicSubmissions, getWorkClinicComments } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale; id: string }>;
  searchParams: Promise<{ skillTag?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const clinic = await getClinic(locale, id);
  if (!clinic) return {};
  return {
    title: clinic.title,
    alternates: { languages: alternateLanguages(`/community/clinics/${id}`) },
  };
}

/**
 * 看片会详情（WP2.4 / FR-57）：
 * 展示场次信息、赞助署名、按 skillTag 筛选公开投稿、按时间锚点播放与对位点评，以及学堂投稿/点评入口。
 */
export default async function ClinicDetailPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const { skillTag } = await searchParams;
  setRequestLocale(locale);
  const [t, ts, format, clinic, allSubmissions, messages] = await Promise.all([
    getTranslations('clinics'),
    getTranslations('sponsor'),
    getFormatter(),
    getClinic(locale, id),
    getClinicSubmissions(locale, id),
    getMessages(),
  ]);
  if (!clinic) notFound();

  const filtered = skillTag ? await getClinicSubmissions(locale, id, skillTag) : allSubmissions;

  // 收集全部有效点评中出现过的技能标签供顶部筛选
  const tagCounts = new Map<string, number>();
  for (const sub of allSubmissions) {
    for (const item of sub.skillSummary) {
      tagCounts.set(item.code, (tagCounts.get(item.code) ?? 0) + item.count);
    }
  }
  const skillTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]);

  const commentsBySub = await Promise.all(
    filtered.map(
      async (sub) => [sub.id, await getWorkClinicComments(locale, sub.workId, clinic.id)] as const,
    ),
  );
  const commentMap = new Map(commentsBySub);

  return (
    <>
      <PageHeader
        title={clinic.title}
        captionSlot="community_clinics_id.clinic"
        en="Clinic"
        tone="field"
        kicker={
          <span className="inline-flex flex-wrap items-center gap-2">
            {clinic.mode === 'LIVE' ? (
              <Radio className="size-3.5 text-zhu" aria-hidden="true" />
            ) : (
              <Clapperboard className="size-3.5" aria-hidden="true" />
            )}
            <span>{t(`mode.${clinic.mode}`)}</span>
            <span>·</span>
            <span>{t(`status.${clinic.status}`)}</span>
            <span>·</span>
            <Calendar className="size-3.5" aria-hidden="true" />
            <time dateTime={clinic.date}>
              {format.dateTime(new Date(clinic.date), {
                dateStyle: 'medium',
                timeZone: 'Asia/Shanghai',
              })}
            </time>
          </span>
        }
      />

      <div className="container-content py-10 md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/community/clinics"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('back')}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {clinic.liveSessionId && (
              <a href={`/learn/live/${clinic.liveSessionId}`} className="btn btn-ghost btn-sm">
                {t('watchLive')}
              </a>
            )}
            <a href={`/learn/clinics/${clinic.id}`} className="btn btn-flag btn-sm">
              {t('submitInAcademy')}
            </a>
          </div>
        </div>

        {clinic.sponsor && typeof clinic.sponsor === 'object' && 'orgName' in clinic.sponsor && (
          <SponsorBadge
            variant="bar"
            sponsor={clinic.sponsor as SponsorInfo}
            labelText={ts('label')}
            noteText={ts('note')}
            orgBaseHref={`/${locale.toLowerCase()}/orgs`}
            className="mt-5 max-w-xl"
          />
        )}

        {skillTags.length > 0 && (
          <nav aria-label={t('allSkills')} className="mt-6 flex flex-wrap gap-2">
            <Link
              href={`/community/clinics/${clinic.id}`}
              scroll={false}
              aria-current={!skillTag ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1 text-sm font-semibold ${
                !skillTag
                  ? 'border-navy bg-navy text-white'
                  : 'border-line bg-card text-muted hover:border-navy'
              }`}
            >
              {t('allSkills')}
            </Link>
            {skillTags.map(([code, count]) => (
              <Link
                key={code}
                href={{
                  pathname: `/community/clinics/${clinic.id}`,
                  query: { skillTag: code },
                }}
                scroll={false}
                aria-current={skillTag === code ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1 text-sm font-semibold tabular-nums ${
                  skillTag === code
                    ? 'border-navy bg-navy text-white'
                    : 'border-line bg-card text-muted hover:border-navy'
                }`}
              >
                {clinicSkillLabel(code, messages.clinics.skills)} ({count})
              </Link>
            ))}
          </nav>
        )}

        <section className="mt-8 space-y-6">
          <h2 className="font-serif text-xl font-bold text-navy">{t('submissions')}</h2>
          {filtered.length ? (
            filtered.map((sub) => (
              <ClinicSubmissionViewer
                key={sub.id}
                submission={sub}
                skills={messages.clinics.skills}
                comments={commentMap.get(sub.id) ?? []}
              />
            ))
          ) : (
            <EmptyState text={t('submissionsEmpty')} />
          )}
        </section>
      </div>
    </>
  );
}
