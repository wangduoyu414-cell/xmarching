import { AskLink } from '@/components/account/AskLink';
import { EditorialLinks } from '@/components/content/EditorialLinks';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { activityListQuery } from '@/lib/learning-navigation';
import { ArticleView } from '@/components/learning/ArticleView';
import { ViewCounter } from '@/components/learning/ViewCounter';
import { SceneCsButton } from '@/components/SceneCsButton';
import type { AppLocale } from '@/i18n/routing';
import { getArticle, getCustomerServices, getSite } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale; slug: string }>;
  searchParams: Promise<{ category?: string | string[]; page?: string | string[] }>;
};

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
    ...(await shareCard(
      locale,
      article.seo.title || article.title,
      article.seo.description || article.summary || undefined,
      article.cover?.url,
      'article',
    )),
    // 回落到其他语言的内容不让搜索引擎重复收录
    robots: article.isFallback ? { index: false } : undefined,
  };
}

/** 文章详情：新闻、公告、培训、研学（项目规划 §4.6） */
export default async function ArticlePage({ params, searchParams }: Props) {
  const query = await searchParams;
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [article, site] = await Promise.all([getArticle(locale, slug), getSite(locale)]);
  if (!article) notFound();
  const sceneCs = article.activity ? await getCustomerServices(locale, 'TRAINING', article.id) : [];
  return (
    <>
      <ArticleView
        article={article}
        site={site}
        listQuery={activityListQuery(query.category, query.page, article.category.channel)}
      />
      {sceneCs.some((c) => Boolean(c.contactUrl)) && (
        <div className="container-content mt-6">
          <SceneCsButton items={sceneCs} />
        </div>
      )}
      <ViewCounter slug={slug} />
      <AskLink type="ARTICLE" id={article.id} name={article.title} />
      <EditorialLinks type="ARTICLE" id={article.id} locale={locale} />
    </>
  );
}
