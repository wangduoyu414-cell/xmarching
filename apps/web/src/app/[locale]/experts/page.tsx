import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { clsx } from 'clsx';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { flagTone } from '@/components/brand/FlagTag';
import { Reveal } from '@/components/brand/Reveal';
import { ExpertProfile } from '@/components/experts/ExpertProfile';
import { ExpertTile } from '@/components/experts/ExpertTile';
import { WorldMap } from '@/components/experts/WorldMap';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getExpert, getExpertDistribution, getExperts, getExpertSpecialties } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ specialty?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('experts'),
    ...shareCard(t('experts'), t('expertsSub')),
    description: t('expertsSub'),
    alternates: { languages: alternateLanguages('/experts') },
  };
}

/**
 * 名人堂（基础文案“专家团队改为名人堂”，思维导图 #6）：排在第一位的名人做成首席大版面，
 * 其余排成方阵照片墙，可按专长筛选；最下方是点阵世界分布图（docs/04 §5.5）。
 */
export default function ExpertsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params, searchParams }: Props) {
  const { locale } = await params;
  const { specialty: requested } = await searchParams;
  setRequestLocale(locale);
  const [t, tp, specialties, distribution] = await Promise.all([
    getTranslations('experts'),
    getTranslations('pages'),
    getExpertSpecialties(locale),
    getExpertDistribution(locale),
  ]);
  const specialty = specialties.some((item) => item.code === requested) ? requested : undefined;
  const list = await getExperts(locale, { specialty });
  // 不筛选时，排在第一位的名人做首席大版面，照片墙从第二位开始
  const lead = !specialty && list.items[0] ? await getExpert(locale, list.items[0].id) : null;
  const wall = lead ? list.items.slice(1) : list.items;
  const chip = (active: boolean) => clsx('flag-tag', flagTone(active));

  return (
    <>
      <PageHeader title={tp('experts')} en="Hall of Fame" subtitle={tp('expertsSub')} />

      {lead && (
        <Reveal as="section" className="container-content py-12 md:py-16">
          <ExpertProfile
            expert={lead}
            action={
              <Link
                href={`/experts/${lead.id}`}
                className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-accent"
              >
                {t('viewProfile')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            }
          />
        </Reveal>
      )}

      <section className="bg-surface py-12 md:py-16">
        <div className="container-content">
          <SectionTitle title={t('wallTitle')} en="The wall" />
          {specialties.length > 0 && (
            <nav aria-label={t('specialties')} className="mb-10 flex flex-wrap gap-2">
              <Link
                href="/experts"
                aria-current={!specialty ? 'page' : undefined}
                className={chip(!specialty)}
              >
                {t('all')}
              </Link>
              {specialties.map((item) => (
                <Link
                  key={item.code}
                  href={{ pathname: '/experts', query: { specialty: item.code } }}
                  aria-current={specialty === item.code ? 'page' : undefined}
                  className={chip(specialty === item.code)}
                >
                  {item.name}
                </Link>
              ))}
            </nav>
          )}
          {wall.length === 0 ? (
            <p className="py-10 text-center text-muted">{t('empty')}</p>
          ) : (
            <Reveal
              as="ul"
              className="grid grid-cols-2 gap-x-6 gap-y-12 md:grid-cols-3 lg:grid-cols-4"
            >
              {wall.map((expert) => (
                <li key={expert.id}>
                  <ExpertTile expert={expert} />
                </li>
              ))}
            </Reveal>
          )}
        </div>
      </section>

      {distribution.points.length > 0 && (
        <section className="container-content py-12 md:py-16">
          <SectionTitle title={t('mapTitle')} en="Around the world" />
          <WorldMap points={distribution.points} />
          <p className="mt-4 text-sm text-muted">
            {t('mapStats', {
              experts: distribution.totalExperts,
              countries: distribution.totalCountries,
            })}
          </p>
        </section>
      )}
    </>
  );
}
