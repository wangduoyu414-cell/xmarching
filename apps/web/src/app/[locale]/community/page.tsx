import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Clapperboard,
  Drum,
  Megaphone,
  MessagesSquare,
  Trophy,
  UsersRound,
} from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SeasonClock } from '@/components/community/SeasonClock';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getCommunityOverview } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'community' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community') },
  };
}

/** 北京时间的今天 */
function beijingToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * 社区首页（09 §3.5）：社区的前门。赛季时钟、本季真实计数、档案馆入口；
 * 问答、看片会、机会、装备榜随社区和装备模块开放后加入。提问、回答等参与在学堂完成。
 */
export default async function CommunityPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tq, to, tg, format, overview] = await Promise.all([
    getTranslations('community'),
    getTranslations('qa'),
    getTranslations('opportunity'),
    getTranslations('gear'),
    getFormatter(),
    getCommunityOverview(locale),
  ]);
  if (!overview) notFound();

  const counts = [
    { key: 'activeTeams', value: overview.counts.activeTeams },
    { key: 'shows', value: overview.counts.shows },
    { key: 'answeredQuestions', value: overview.counts.answeredQuestions },
    { key: 'newOrgs', value: overview.counts.newOrgs },
  ] as const;
  const entries = [
    { href: '/teams', icon: UsersRound, title: t('teams'), sub: t('teamsSub') },
    { href: '/orgs', icon: Building2, title: t('orgs'), sub: t('orgsSub') },
    ...(overview.yearbookPublished
      ? [
          {
            href: `/community/yearbook/${overview.year}`,
            icon: BookOpen,
            title: t('yearbook', { year: overview.year }),
            sub: t('yearbookSub'),
          },
        ]
      : []),
    { href: '/community/questions', icon: MessagesSquare, title: tq('title'), sub: tq('sub') },
    { href: '/community/opportunities', icon: Megaphone, title: to('title'), sub: to('sub') },
    { href: '/gear', icon: Drum, title: tg('title'), sub: tg('sub') },
    { href: '/experts', icon: Trophy, title: t('experts'), sub: t('expertsSub') },
    { href: '/review', icon: Clapperboard, title: t('review'), sub: t('reviewSub') },
  ];

  return (
    <>
      <PageHeader title={t('title')} en="Community" subtitle={t('sub')} />
      <div className="container-content space-y-12 py-10 md:py-14">
        <SeasonClock overview={overview} today={beijingToday()} />

        <section>
          <SectionTitle title={t('counts')} en="This season" />
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {counts.map((c) => (
              <div key={c.key} className="card px-5 py-4">
                <dt className="text-sm text-muted">{t(c.key)}</dt>
                <dd className="mt-1 font-num text-3xl font-semibold text-navy">
                  {c.value == null ? (
                    <span className="text-xl text-faint" title={t('noData')}>
                      —
                    </span>
                  ) : (
                    format.number(c.value)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <SectionTitle title={t('explore')} en="Archive" />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map((e) => (
              <li key={e.href}>
                <Link
                  href={e.href}
                  className="card flex h-full items-start gap-4 px-5 py-5 transition-shadow hover:shadow-lift"
                >
                  <e.icon aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-navy" />
                  <span className="min-w-0">
                    <span className="block font-serif text-lg font-bold text-ink">{e.title}</span>
                    <span className="mt-1 block text-sm text-muted">{e.sub}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-8">
          <p className="text-sm text-muted">{t('joinSub')}</p>
          {/* 学堂是同一域名下的另一个应用，跨应用要整页跳转 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
          <a href="/learn/community" className="btn btn-navy">
            {t('join')}
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </section>
      </div>
    </>
  );
}
