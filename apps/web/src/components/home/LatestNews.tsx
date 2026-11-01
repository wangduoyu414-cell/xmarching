import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ArticleCard } from '@/lib/types';
import { ArticleTile } from '../learning/ArticleTile';
import { SectionTitle } from '../ui/SectionTitle';

/** 最新资讯：新闻、公告（设计稿首页） */
export function LatestNews({ articles }: { articles: ArticleCard[] }) {
  const t = useTranslations('home');
  if (articles.length === 0) return null;
  return (
    <section className="bg-surface py-16 md:py-20">
      <div className="container-content">
        <SectionTitle
          title={t('newsTitle')}
          en="Latest News"
          action={
            <Link
              href="/learning"
              className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-accent"
            >
              {t('newsAll')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <ul className="grid gap-6 md:grid-cols-3">
          {articles.slice(0, 3).map((article) => (
            <li key={article.id}>
              <ArticleTile article={article} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
