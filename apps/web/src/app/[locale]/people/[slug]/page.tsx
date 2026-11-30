import { ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { ArchiveFace, ClaimNote, Fact } from '@/components/archive/ArchiveBits';
import { Reveal } from '@/components/brand/Reveal';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getPerson } from '@/lib/api';
import { CREDIT_ROLES, MEMBER_ROLES, MENTOR_ROLES, oneOf } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { ResumeItem } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const person = await getPerson(locale, slug);
  if (!person) return {};
  return {
    title: person.displayName,
    ...shareCard(person.displayName, person.bio || undefined, person.avatar?.url),
    alternates: { languages: alternateLanguages(`/people/${slug}`) },
  };
}

/** 履历按身份分区（09 §3.8）：署名作品、乐团经历、师承；署名有核验码的可以直接核验 */
const GROUPS: { kinds: ResumeItem['kind'][]; key: 'CREDIT' | 'TEAM_MEMBER' | 'MENTORSHIP' }[] = [
  { kinds: ['CREDIT'], key: 'CREDIT' },
  { kinds: ['TEAM_MEMBER', 'ALUMNI'], key: 'TEAM_MEMBER' },
  { kinds: ['MENTORSHIP'], key: 'MENTORSHIP' },
];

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

  const href = (item: ResumeItem) =>
    item.kind === 'CREDIT'
      ? `/shows/${item.slug}`
      : item.kind === 'MENTORSHIP'
        ? `/people/${item.slug}`
        : `/teams/${item.slug}`;
  const role = (item: ResumeItem) => {
    if (item.kind === 'CREDIT')
      return oneOf(CREDIT_ROLES, item.role) ? t(`role.${item.role}`) : null;
    if (item.kind === 'MENTORSHIP')
      return oneOf(MENTOR_ROLES, item.role) ? t(`mentorRole.${item.role}`) : null;
    return oneOf(MEMBER_ROLES, item.role) ? t(`memberRole.${item.role}`) : null;
  };
  const years = (item: ResumeItem) =>
    item.toYear && item.toYear !== item.year
      ? t('years', { from: item.year, to: item.toYear })
      : item.kind === 'TEAM_MEMBER'
        ? t('since', { from: item.year })
        : String(item.year);

  return (
    <>
      <PageHeader title={person.displayName} en="" kicker={place || t('person')} />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ArchiveFace name={person.displayName} image={person.avatar} />
          <ArchiveActions targetType="PERSON" targetId={person.id} title={person.displayName} />
          {place && (
            <dl className="space-y-2 text-sm">
              <Fact label={t('region')}>{place}</Fact>
            </dl>
          )}
        </aside>
        <div className="min-w-0 space-y-14">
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
          {person.items.length === 0 ? (
            <section>
              <SectionTitle title={t('resume')} en="Record" />
              <p className="text-muted">{t('resumeEmpty')}</p>
            </section>
          ) : (
            GROUPS.map((group) => {
              const items = person.items.filter((item) => group.kinds.includes(item.kind));
              if (!items.length) return null;
              return (
                <Reveal as="section" key={group.key}>
                  <SectionTitle title={t(`resumeKind.${group.key}`)} en="" />
                  <ol className="divide-y divide-line border-y border-line">
                    {items.map((item) => (
                      <li key={item.id} className="flex items-center gap-4 py-3">
                        <span className="w-24 shrink-0 font-num text-sm text-muted">
                          {years(item)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <Link
                            href={href(item)}
                            className="block truncate font-serif font-bold text-navy hover:underline"
                          >
                            {item.title}
                          </Link>
                          {role(item) && (
                            <span className="block text-sm text-muted">{role(item)}</span>
                          )}
                        </span>
                        {item.verifyCode && (
                          <Link
                            href={`/verify/${item.verifyCode}`}
                            className="inline-flex shrink-0 items-center gap-1 text-sm text-navy hover:underline"
                          >
                            <ShieldCheck className="size-4" aria-hidden="true" />
                            {t('verify')}
                          </Link>
                        )}
                      </li>
                    ))}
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
