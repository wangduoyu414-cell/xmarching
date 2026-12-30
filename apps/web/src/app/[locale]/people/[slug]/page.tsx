import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { ArchiveFace, ClaimNote, Fact } from '@/components/archive/ArchiveBits';
import { publicCredits } from '@/components/archive/ShowCredits';
import { Reveal } from '@/components/brand/Reveal';
import { ResultTeamLink } from '@/components/review/ResultTeamLink';
import { ShowLink } from '@/components/review/ShowLink';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getPerson, getShow } from '@/lib/api';
import { CREDIT_ROLES, MEMBER_ROLES, MENTOR_ROLES, oneOf, publicResumeLink } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { ResumeItem } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const person = await getPerson(locale, slug);
  if (!person) return {};
  return {
    title: person.displayName,
    ...(await shareCard(locale, person.displayName, person.bio || undefined, person.avatar?.url)),
    alternates: { languages: alternateLanguages(`/people/${slug}`) },
  };
}

/** 参演和成绩也必须由本人逐项公开。不能从节目成绩倒推出个人获奖。 */
const GROUPS = ['CREDIT', 'PARTICIPATION_CARD', 'RESULT', 'TEAM_MEMBER', 'MENTORSHIP'] as const;

/**
 * 人物页（09 §3.8）：一个人的行进人生跟着人走。成年人默认公开主要条目；
 * 未成年人和没公开的人物没有公开页，接口返回 404，这里也显示 404。
 */
export default async function PersonPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, person] = await Promise.all([getTranslations('archive'), getPerson(locale, slug)]);
  if (!person) notFound();
  const place = [person.city, person.country].filter(Boolean).join(' · ');

  const records = person.items.flatMap((item) => {
    const href = publicResumeLink(item);
    return href ? [{ item, href, group: item.kind === 'ALUMNI' ? 'TEAM_MEMBER' : item.kind }] : [];
  });
  const role = (item: ResumeItem) => {
    if (item.kind === 'CREDIT' || item.kind === 'PARTICIPATION_CARD')
      return oneOf(CREDIT_ROLES, item.role) ? t(`role.${item.role}`) : null;
    if (item.kind === 'MENTORSHIP')
      return oneOf(MENTOR_ROLES, item.role) ? t(`mentorRole.${item.role}`) : null;
    return oneOf(MEMBER_ROLES, item.role) ? t(`memberRole.${item.role}`) : null;
  };
  const years = (item: ResumeItem) => {
    if (['CREDIT', 'PARTICIPATION_CARD', 'RESULT'].includes(item.kind))
      return t('seasonYear', { year: item.year });
    return item.toYear && item.toYear !== item.year
      ? t('years', { from: item.year, to: item.toYear })
      : item.kind === 'TEAM_MEMBER'
        ? t('since', { from: item.year })
        : String(item.year);
  };

  return (
    <>
      <PageHeader
        title={person.displayName}
        en=""
        kicker={
          <span className="tracking-normal [overflow-wrap:anywhere]">{place || t('person')}</span>
        }
      />
      <div className="container-content grid gap-6 py-8 [overflow-wrap:anywhere] md:grid-cols-[12rem_minmax(0,1fr)] lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10 lg:py-16">
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ArchiveFace name={person.displayName} image={person.avatar} />
          <ArchiveActions targetType="PERSON" targetId={person.id} title={person.displayName} />
          {place && (
            <dl className="space-y-2 text-sm">
              <Fact label={t('region')}>{place}</Fact>
            </dl>
          )}
        </aside>
        <div className="min-w-0 space-y-7 lg:space-y-14">
          {!person.claimed && (
            <ClaimNote
              text={t('unclaimedPerson')}
              link={t('claimLink')}
              type="PERSON"
              id={person.id}
              name={person.displayName}
            />
          )}
          {person.bio && (
            <p className="whitespace-pre-line leading-relaxed text-ink">{person.bio}</p>
          )}
          {records.length === 0 ? (
            <section>
              <SectionTitle title={t('resume')} captionSlot="people_slug.record" en="Record" />
              <p className="text-muted">{t('resumeEmpty')}</p>
            </section>
          ) : (
            GROUPS.map((group) => {
              const items = records.filter((record) => record.group === group);
              if (!items.length) return null;
              return (
                <Reveal as="section" key={group}>
                  <SectionTitle title={t(`resumeKind.${group}`)} en="" />
                  <ol className="divide-y divide-line border-y border-line">
                    {items.map(({ item, href }, index) => {
                      const title = (
                        <Link
                          href={href}
                          className="inline-flex min-h-11 items-center font-serif font-bold text-navy hover:underline"
                        >
                          {item.title}
                        </Link>
                      );
                      return (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
                        >
                          <span className="w-full text-sm text-muted sm:w-28">{years(item)}</span>
                          <div className="min-w-0 flex-[1_1_12rem]">
                            {group === 'CREDIT' && index === 0 ? (
                              <Suspense fallback={title}>
                                <CreditedShow
                                  item={item}
                                  locale={locale}
                                  personId={person.id}
                                  fallback={title}
                                />
                              </Suspense>
                            ) : (
                              title
                            )}
                            {role(item) && (
                              <span className="block text-sm text-muted">{role(item)}</span>
                            )}
                          </div>
                          {item.verifyCode && (
                            <Link
                              href={`/verify/${encodeURIComponent(item.verifyCode)}`}
                              className="inline-flex min-h-11 items-center gap-1 text-sm text-navy hover:underline"
                            >
                              <ShieldCheck className="size-4" aria-hidden="true" />
                              {t('verify')}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </Reveal>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}

/** 只为首条公开署名补一张节目图和演出乐团，其余记录直接使用履历。 */
async function CreditedShow({
  item,
  locale,
  personId,
  fallback,
}: {
  item: ResumeItem;
  locale: AppLocale;
  personId: string;
  fallback: ReactNode;
}) {
  const show = await getShow(locale, item.subjectId).catch(() => undefined);
  if (show === undefined) return fallback;
  if (
    !show ||
    show.id !== item.subjectId ||
    !publicCredits(show).some(
      (credit) =>
        credit.id === item.id && credit.subject.type === 'PERSON' && credit.subject.id === personId,
    )
  )
    return <span>{item.title}</span>;
  return (
    <>
      <ShowLink show={show} />
      <ResultTeamLink
        team={show.team}
        className="inline-flex min-h-11 items-center text-sm font-medium text-navy hover:underline"
      >
        {show.team.name}
      </ResultTeamLink>
    </>
  );
}
