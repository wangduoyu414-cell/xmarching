import { clsx } from 'clsx';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { RankingBoard } from '@/components/review/RankingBoard';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getRankings } from '@/lib/api';
import type { RankingType } from '@/lib/types';
import { alternateLanguages } from '@/lib/seo';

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
    alternates: { languages: alternateLanguages('/review/rankings') },
  };
}

/**
 * 榜单（思维导图 #26）：人气榜（投票）、点赞榜、官方成绩分开；数字按计分牌样式（docs/04 §5.4）。
 */
export default async function RankingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requested = (await searchParams).type as RankingType | undefined;
  const type = requested && TYPES.includes(requested) ? requested : 'POPULAR';
  const [t, format, view] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    getRankings(locale, { type, pageSize: 50 }),
  ]);
  const scope = view.campaign?.title ?? view.season?.name ?? null;

  return (
    <div className="bg-navy-deep bg-yard text-white">
      <PageHeader title={t('rankingsTitle')} en="Rankings" subtitle={t('rankingsSub')} />
      <div className="container-content py-10 md:py-14">
        <Link
          href="/review"
          className="inline-flex items-center gap-1.5 text-sm text-brass-light hover:text-white"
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
              className={clsx(
                'flag-tag',
                item === type
                  ? '[--flag-bg:var(--color-accent)]'
                  : '[--flag-bg:rgb(255_255_255/8%)] [--flag-pole:rgb(255_255_255/25%)] hover:[--flag-pole:var(--color-brass-light)]',
              )}
            >
              {t(`type.${item}`)}
            </Link>
          ))}
        </nav>
        <div className="mt-8 border border-white/15 p-5 md:p-8">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-xl font-bold">
              {t(`type.${type}`)}
              {scope && <span className="ml-3 text-sm font-normal text-white/60">{scope}</span>}
            </h2>
            <p className="text-xs text-white/50">
              {t('updatedAt', {
                time: format.dateTime(new Date(view.updatedAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}
            </p>
          </div>
          <RankingBoard view={view} />
        </div>
      </div>
    </div>
  );
}
