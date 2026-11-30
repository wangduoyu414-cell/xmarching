import { ExternalLink, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Reveal } from '@/components/brand/Reveal';
import { CountryFlag } from '@/components/brand/CountryFlag';
import { RichContent } from '@/components/RichContent';
import { AwardBadge } from '@/components/review/AwardBadge';
import { TeamVotes } from '@/components/review/TeamVotes';
import { WorkTile } from '@/components/review/WorkTile';
import { ClaimNote } from '@/components/archive/ArchiveBits';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getTeam, getTeamGear, getTeamShows } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const team = await getTeam(locale, slug);
  if (!team) return {};
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/teams/${slug}`)).filter(([code]) =>
      team.availableLocales.includes(code),
    ),
  );
  return {
    title: team.name,
    ...shareCard(team.name, undefined, team.logo?.url),
    alternates: { languages },
  };
}

const TYPES = ['SCHOOL', 'COMMUNITY', 'PROFESSIONAL', 'OTHER'] as const;

/**
 * 队伍档案（docs/04 §5.4）：队徽、地区、类型、简介；当前赛季的人气投票可以直接投（11 月调整）；
 * 成绩带奖项；历届节目。
 */
export default async function TeamPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, format, team] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    getTeam(locale, slug),
  ]);
  if (!team) notFound();
  const [shows, teamGear, ta, tg] = await Promise.all([
    getTeamShows(locale, team.id),
    getTeamGear(locale, team.id),
    getTranslations('archive'),
    getTranslations('gear'),
  ]);
  const activeGear = teamGear.filter((g) => g.status === 'IN_USE');
  const type = TYPES.find((item) => item === team.type);

  return (
    <>
      <PageHeader
        title={team.name}
        en=""
        kicker={
          <span className="inline-flex items-center gap-2">
            <CountryFlag code={team.countryCode} title={team.country.name} />
            {[team.country.name, team.city].filter(Boolean).join(' · ')}
          </span>
        }
      />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="grid aspect-square place-items-center overflow-hidden card">
            {team.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- 队徽来自 CDN
              <img src={team.logo.url} alt="" className="size-3/4 object-contain" />
            ) : (
              <span aria-hidden="true" className="font-serif text-7xl font-bold text-navy/25">
                {[...team.name][0]}
              </span>
            )}
          </div>
          <ArchiveActions targetType="TEAM" targetId={team.id} title={team.name} />
          <dl className="space-y-2 text-sm">
            {type && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('teamTypeLabel')}</dt>
                <dd>{t(`teamType.${type}`)}</dd>
              </div>
            )}
            {team.foundedYear && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('founded')}</dt>
                <dd className="font-num">{team.foundedYear}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-muted">{t('region')}</dt>
              <dd className="flex items-center gap-1">
                <MapPin className="size-3.5 text-faint" aria-hidden="true" />
                {[team.country.name, team.city].filter(Boolean).join(' · ')}
              </dd>
            </div>
          </dl>
          {(team.website || team.socials.length > 0) && (
            <ul className="space-y-1.5 border-t border-line pt-4 text-sm">
              {team.website && (
                <li>
                  <a
                    href={team.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-navy underline-offset-4 hover:underline"
                  >
                    {t('website')}
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </li>
              )}
              {team.socials.map((social) => (
                <li key={social.url}>
                  <a
                    href={social.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-navy underline-offset-4 hover:underline"
                  >
                    {social.platform}
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <div className="min-w-0 space-y-14">
          {team.claimStatus === 'UNCLAIMED' && (
            <ClaimNote
              text={ta('unclaimedTeam')}
              link={ta('claimLink')}
              type="TEAM"
              id={team.id}
              name={team.name}
            />
          )}
          {team.intro && <RichContent html={team.intro} />}
          {team.votes.length > 0 && (
            <section>
              <SectionTitle title={t('teamVoteTitle')} en="Popular vote" />
              <TeamVotes votes={team.votes} teamName={team.name} />
            </section>
          )}
          {team.results.length > 0 && (
            <Reveal as="section">
              <SectionTitle title={t('resultsTitle')} en="Results" />
              <ol className="divide-y divide-line border-y border-line">
                {team.results.map((result) => (
                  <li
                    key={`${result.event.id}-${result.division}`}
                    className="flex items-center gap-4 py-3"
                  >
                    <span className="grid h-10 w-9 shrink-0 place-items-center rounded-btn bg-surface font-num text-lg text-navy">
                      {result.place}
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/events/${result.event.slug}/results`}
                        className="block truncate font-serif font-bold text-navy hover:underline"
                      >
                        {result.event.name}
                      </Link>
                      <span className="block text-xs text-muted">
                        {format.dateTime(new Date(result.event.startAt), { dateStyle: 'medium' })}
                        {result.division ? ` · ${result.division}` : ''}
                      </span>
                    </span>
                    <AwardBadge award={result.award} label={result.awardLabel} />
                    <span className="font-num text-xl text-navy">
                      {format.number(result.totalScore, { maximumFractionDigits: 2 })}
                    </span>
                  </li>
                ))}
              </ol>
            </Reveal>
          )}
          {shows.length > 0 && (
            <Reveal as="section">
              <SectionTitle title={ta('teamShows')} en="Archive" />
              <ol className="divide-y divide-line border-y border-line">
                {shows.map((show) => (
                  <li key={show.id} className="flex items-center gap-4 py-3">
                    <span className="w-14 shrink-0 font-num text-sm text-muted">
                      {show.season.year}
                    </span>
                    <Link
                      href={`/shows/${show.id}`}
                      className="min-w-0 flex-1 truncate font-serif font-bold text-navy hover:underline"
                    >
                      {show.title}
                    </Link>
                    {show.theme && (
                      <span className="hidden truncate text-sm text-muted sm:block">
                        {show.theme}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </Reveal>
          )}
          {activeGear.length > 0 && (
            <Reveal as="section">
              <SectionTitle
                title={ta('teamGear')}
                en="Gear Wall"
                action={
                  // eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用跳转
                  <a
                    href="/learn/manage"
                    className="text-sm font-semibold text-navy underline-offset-4 hover:underline"
                  >
                    {ta('teamGearManage')} →
                  </a>
                }
              />
              <ul className="grid gap-3 sm:grid-cols-2">
                {activeGear.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/gear/${item.gearSlug}`}
                      className="card flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:border-navy"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">
                          {item.gearName}
                        </span>
                        <span className="block text-xs text-muted">
                          {[
                            item.sectionCode,
                            item.sinceYear ? tg('since', { year: item.sinceYear }) : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      {item.verified && (
                        <span className="shrink-0 rounded-btn bg-surface px-2 py-0.5 text-xs font-semibold text-navy">
                          {ta('confirmed')}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </Reveal>
          )}
          {team.works.length > 0 && (
            <section>
              <SectionTitle title={t('teamWorks')} en="Shows" />
              <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {team.works.map((work) => (
                  <li key={work.id}>
                    <WorkTile work={work} />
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
