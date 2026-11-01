import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArticleTile } from '@/components/learning/ArticleTile';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getArticleCategories, getArticles } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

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
export default async function LearningPage({ params, searchParams }: Props) {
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
  const chip = (active: boolean) =>
    clsx(
      'inline-flex rounded-full border px-4 py-1.5 text-sm transition-colors',
      active
        ? 'border-navy bg-navy text-white'
        : 'border-line bg-white text-muted hover:border-navy hover:text-navy',
    );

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
                className={chip(item.code === category)}
                aria-current={item.code === category ? 'page' : undefined}
              >
                {item.name}
              </Link>
            ))}
          </nav>
          {list.items.length === 0 ? (
            <div className="flex flex-col items-center rounded-md bg-white py-20 text-center text-muted">
              <FileText className="size-10 text-navy/30" aria-hidden="true" />
              <p className="mt-4">{t('empty')}</p>
            </div>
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
                  className="inline-flex items-center gap-1 rounded border border-line bg-white px-3 py-2 text-navy hover:border-navy"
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
              <span className="tabular-nums text-muted">
                {t('pageOf', { page: Math.min(page, pages), total: pages })}
              </span>
              {page < pages ? (
                <Link
                  href={hrefFor(category, page + 1)}
                  className="inline-flex items-center gap-1 rounded border border-line bg-white px-3 py-2 text-navy hover:border-navy"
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
