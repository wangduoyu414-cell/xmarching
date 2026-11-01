import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ArticleCard } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

/** 设计稿的日期样式：2026-06-15（按业务时区） */
function isoDate(value: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(value));
}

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
              <Link
                href={`/learning/${article.slug}`}
                className="group flex h-full flex-col overflow-hidden rounded-md bg-white shadow-card"
              >
                <div className="relative aspect-[2/1] overflow-hidden bg-navy/10">
                  {article.cover && (
                    // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
                    <img
                      src={article.cover.url}
                      alt={article.cover.alt}
                      className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <p className="flex items-center gap-3 text-xs font-semibold">
                    <time dateTime={article.publishedAt} className="text-accent">
                      {isoDate(article.publishedAt)}
                    </time>
                    <span className="rounded bg-surface px-2 py-0.5 font-medium text-muted">
                      {article.category.name}
                    </span>
                  </p>
                  <h3 className="mt-3 line-clamp-2 font-bold leading-snug text-ink group-hover:text-navy">
                    {article.title}
                  </h3>
                  <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted">
                    {article.summary}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
