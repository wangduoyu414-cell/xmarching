import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { categoryTone } from '@/components/brand/category-tone';
import { EmptyState } from '@/components/brand/EmptyState';
import { flagTone } from '@/components/brand/FlagTag';
import { ArticleTile } from '@/components/learning/ArticleTile';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getArticleCategories, getArticles } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ category?: string; page?: string }>;
};

const PAGE_SIZE = 12;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('learning'),
    ...shareCard(t('learning'), t('learningSub')),
    description: t('learningSub'),
    alternates: { languages: alternateLanguages('/learning') },
  };
}

function hrefFor(category: string | undefined, page = 1) {
  const query: Record<string, string> = {};
  if (category) query.category = category;
  if (page > 1) query.page = String(page);
  return { pathname: '/learning' as const, query };
}

/** 学习交流：新闻、公告、培训、研学都在这里，按分类筛选（03 文档 D8，项目规划 §4.6） */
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
  const [t, tp, categories] = await Promise.all([
    getTranslations('learning'),
    getTranslations('pages'),
    getArticleCategories(locale),
  ]);
  const category = categories.some((item) => item.code === query.category)
    ? query.category
    : undefined;
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const list = await getArticles(locale, { category, page, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  const tabs = [{ code: undefined, name: t('all') }, ...categories];
  // 分类做成三角旗：选中的升起旗色，其余只留旗杆
  const chip = (active: boolean, code?: string) =>
    clsx('flag-tag', flagTone(active, code ? categoryTone(code) : 'navy'));

  return (
    <>
      <PageHeader title={tp('learning')} en="Learning" subtitle={tp('learningSub')} />
      <section className="bg-surface py-10 md:py-14">
        <div className="container-content">
          <nav aria-label={t('categories')} className="mb-8 flex flex-wrap gap-2">
            {tabs.map((item) => (
              <Link
                key={item.code ?? 'all'}
                href={hrefFor(item.code)}
                className={chip(item.code === category, item.code)}
                aria-current={item.code === category ? 'page' : undefined}
              >
                {item.name}
              </Link>
            ))}
          </nav>
          {list.items.length === 0 ? (
            <EmptyState text={t('empty')} />
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {list.items.map((article) => (
                <li key={article.id}>
                  <ArticleTile article={article} />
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
                <Link
                  href={hrefFor(category, page - 1)}
                  className="inline-flex items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {t('prev')}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-2 text-muted/50">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {t('prev')}
                </span>
              )}
              <span className="font-num text-base tracking-wide text-brass-dark">
                {t('pageOf', { page: Math.min(page, pages), total: pages })}
              </span>
              {page < pages ? (
                <Link
                  href={hrefFor(category, page + 1)}
                  className="inline-flex items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy"
                >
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
      </section>
    </>
  );
}
