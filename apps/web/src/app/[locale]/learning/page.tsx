import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { clsx } from 'clsx';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { categoryTone } from '@/components/brand/category-tone';
import { EmptyState } from '@/components/brand/EmptyState';
import { flagTone } from '@/components/brand/FlagTag';
import { AcademyShowcase } from '@/components/learning/AcademyShowcase';
import { ActivitiesSection } from '@/components/learning/ActivitiesSection';
import { ArticleTile } from '@/components/learning/ArticleTile';
import { CourseTable } from '@/components/learning/CourseTable';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { academyTrialHref } from '@/lib/academy-catalog';
import { getArticleCategories, getArticles, getCourseCatalog, getHome } from '@/lib/api';
import { activityListHref, activityListQuery } from '@/lib/learning-navigation';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ category?: string; page?: string }>;
};

const PAGE_SIZE = 12;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  const tl = await getTranslations({ locale, namespace: 'learning' });
  return {
    title: t('academy'),
    ...shareCard(t('academy'), tl('academySub')),
    description: tl('academySub'),
    alternates: { languages: alternateLanguages('/learning') },
  };
}

function hrefFor(category: string | undefined, page = 1) {
  return activityListHref(activityListQuery(category, String(page)));
}

/**
 * 学堂展示与转化页（C1）：首屏价值主张 + 三张体验卡 + 进入学堂免费试练（AcademyShowcase），
 * 其后是只展示已上架课程的课程目录、培训与研学（文章，可在线报名）、建团指南入口。
 * 新闻、公告只放在赛季页的“本届报道”。页面标题与 SEO 元数据仍沿用 nav.academy / academySub。
 */
export default function LearningPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const [t, categories, catalog, home] = await Promise.all([
    getTranslations('learning'),
    getArticleCategories(locale),
    getCourseCatalog(locale).catch(() => null),
    getHome(locale).catch(() => null),
  ]);
  const learning = categories.filter((item) => item.channel === 'LEARNING');
  const category = learning.some((item) => item.code === query.category)
    ? query.category
    : undefined;
  const listQuery = activityListQuery(category, query.page);
  const page = Number(listQuery.page ?? 1);
  const list = await getArticles(locale, {
    category,
    channel: category ? undefined : 'LEARNING',
    page,
    pageSize: PAGE_SIZE,
  });
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  const tabs = [{ code: undefined, name: t('all') }, ...learning];
  // 分类做成三角旗：选中的升起旗色，其余只留旗杆
  const chip = (active: boolean, code?: string) =>
    clsx('flag-tag', flagTone(active, code ? categoryTone(code) : 'navy'));
  const pager =
    'inline-flex min-h-11 items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy';

  return (
    <>
      <AcademyShowcase
        trialHref={academyTrialHref(catalog?.courses, home?.contentDoors?.recommendedLesson)}
      />
      <CourseTable catalog={catalog} />
      <ActivitiesSection>
        <div className="container-content">
          <SectionTitle title={t('activitiesTitle')} en="Training and study tours" />
          {learning.length > 1 && (
            <nav aria-label={t('categories')} className="-mt-4 mb-5 flex flex-wrap gap-x-3 gap-y-1">
              {tabs.map((item) => (
                <Link
                  key={item.code ?? 'all'}
                  href={hrefFor(item.code)}
                  className="inline-flex min-h-11 max-w-full items-center rounded-btn"
                  aria-current={item.code === category ? 'page' : undefined}
                >
                  <span
                    className={clsx(
                      chip(item.code === category, item.code),
                      'h-auto min-h-8 whitespace-normal py-1 text-sm [overflow-wrap:anywhere]',
                    )}
                  >
                    {item.name}
                  </span>
                </Link>
              ))}
            </nav>
          )}
          {list.items.length === 0 ? (
            <EmptyState
              text={t('empty')}
              action={
                category || page > 1 ? (
                  <Link href={hrefFor(undefined)} className="btn btn-ghost">
                    {t('all')} · {t('activitiesTitle')}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {list.items.map((article) => (
                <li key={article.id}>
                  <ArticleTile article={article} listQuery={listQuery} />
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <nav
              aria-label={t('pagination')}
              className="mt-10 flex items-center justify-center gap-4 text-sm"
            >
              {page > 1 ? (
                <Link href={hrefFor(category, page - 1)} className={pager}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {t('prev')}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-2 text-muted/50">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {t('prev')}
                </span>
              )}
              <span className="font-num text-base tracking-wide text-navy">
                {t('pageOf', { page: Math.min(page, pages), total: pages })}
              </span>
              {page < pages ? (
                <Link href={hrefFor(category, page + 1)} className={pager}>
                  {t('next')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-2 text-muted/50">
                  {t('next')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              )}
            </nav>
          )}
        </div>
      </ActivitiesSection>
      <section className="container-content py-12 md:py-16">
        <Link
          href="/education"
          className="card group flex flex-wrap items-center justify-between gap-4 p-6 transition-shadow hover:shadow-lift md:p-8"
        >
          <span>
            <span className="block font-serif text-xl font-bold text-navy">{t('guideTitle')}</span>
            <span className="mt-1 block text-sm text-muted">{t('guideText')}</span>
          </span>
          <span className="link-yard">
            {t('guideCta')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </span>
        </Link>
      </section>
    </>
  );
}
