import { clsx } from 'clsx';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { flagTone } from '@/components/brand/FlagTag';
import { RankingBoard } from '@/components/review/RankingBoard';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getRankings } from '@/lib/api';
import type { RankingType } from '@/lib/types';
import { zonedTime } from '@/lib/format';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ type?: string }>;
};

const TYPES: RankingType[] = ['POPULAR', 'LIKES', 'OFFICIAL'];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'review' });
  return {
    title: t('rankingsTitle'),
    ...(await shareCard(locale, t('rankingsTitle'), t('rankingsSub'))),
    alternates: { languages: alternateLanguages('/review/rankings') },
  };
}

/**
 * 榜单（需求 R26）：人气榜（投票）、点赞榜、官方成绩分开；数字按计分牌样式。
 */
export default async function RankingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requested = (await searchParams).type as RankingType | undefined;
  const type = requested && TYPES.includes(requested) ? requested : 'POPULAR';
  const [t, view] = await Promise.all([
    getTranslations('review'),
    getRankings(locale, { type, pageSize: 50 }),
  ]);
  const scope = view.campaign?.title ?? view.season?.name ?? null;

  return (
    <>
      <PageHeader
        title={t('rankingsTitle')}
        captionSlot="review_rankings.rankings"
        en="Rankings"
        subtitle={t('rankingsSub')}
      />
      <div className="container-content py-10 md:py-14">
        <Link
          href="/review"
          className="inline-flex items-center gap-1.5 text-sm text-navy underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')}
        </Link>
        <nav aria-label={t('rankingsTitle')} className="mt-6 flex flex-wrap gap-2">
          {TYPES.map((item) => (
            <Link
              key={item}
              href={{ pathname: '/review/rankings', query: { type: item } }}
              aria-current={item === type ? 'page' : undefined}
              className={clsx('flag-tag', flagTone(item === type))}
            >
              {t(`type.${item}`)}
            </Link>
          ))}
        </nav>
        <div className="card mt-8 p-5 md:p-8">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-xl font-bold text-navy">
              {t(`type.${type}`)}
              {scope && <span className="ml-3 text-sm font-normal text-muted">{scope}</span>}
            </h2>
            <p className="text-xs text-muted">
              {t('updatedAt', {
                time: zonedTime(view.updatedAt, locale),
              })}
            </p>
          </div>
          <RankingBoard view={view} />
        </div>
      </div>
    </>
  );
}
