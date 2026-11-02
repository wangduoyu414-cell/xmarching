import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArticleView } from '@/components/learning/ArticleView';
import { ViewCounter } from '@/components/learning/ViewCounter';
import type { AppLocale } from '@/i18n/routing';
import { getArticle, getSite } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const article = await getArticle(locale, slug);
  if (!article) return {};
  // 只声明真正有译文的语言版本，没有译文的语言显示的是回落内容
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/learning/${slug}`)).filter(([code]) =>
      article.availableLocales.includes(code),
    ),
  );
  return {
    title: article.seo.title || article.title,
    description: article.seo.description || article.summary || undefined,
    alternates: { languages },
    openGraph: {
      type: 'article',
      title: article.seo.title || article.title,
      description: article.seo.description || article.summary || undefined,
      images: article.cover ? [article.cover.url] : undefined,
    },
    // 回落到其他语言的内容不让搜索引擎重复收录
    robots: article.isFallback ? { index: false } : undefined,
  };
}

/** 文章详情：新闻、公告、培训、研学（项目规划 §4.6） */
export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [article, site] = await Promise.all([getArticle(locale, slug), getSite(locale)]);
  if (!article) notFound();
  return (
    <>
      <ArticleView article={article} site={site} />
      <ViewCounter slug={slug} />
    </>
  );
}
