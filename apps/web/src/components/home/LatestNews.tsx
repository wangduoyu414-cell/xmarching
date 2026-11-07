import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { businessDate } from '@/lib/format';
import type { ArticleCard } from '@/lib/types';
import { categoryTone } from '../brand/category-tone';
import { FlagTag } from '../brand/FlagTag';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

/**
 * 最新资讯：像节目单——第一条配大图，其余按“黄铜日期 · 三角旗分类 · 标题”排成列表，
 * 移入时左侧码线上的小点向前踏一步（docs/04 §5.1 ⑥）。
 */
export function LatestNews({ articles }: { articles: ArticleCard[] }) {
  const t = useTranslations('home');
  if (articles.length === 0) return null;
  const [lead, ...rest] = articles.slice(0, 6);

  return (
    <section className="py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          yard={30}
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
        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
          {lead && (
            <Link href={`/learning/${lead.slug}`} className="group block">
              <div className="relative aspect-[16/10] overflow-hidden bg-navy/10">
                {lead.cover && (
                  // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
                  <img
                    src={lead.cover.url}
                    alt={lead.cover.alt}
                    className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
                    loading="lazy"
                  />
                )}
              </div>
              <p className="mt-4 flex items-center gap-3">
                <FlagTag tone={categoryTone(lead.category.code)}>{lead.category.name}</FlagTag>
                <time dateTime={lead.publishedAt} className="font-num text-sm text-brass-dark">
                  {businessDate(lead.publishedAt)}
                </time>
              </p>
              <h3 className="mt-3 font-serif text-xl font-bold leading-snug text-navy group-hover:underline group-hover:decoration-brass group-hover:underline-offset-4">
                {lead.title}
              </h3>
              {lead.summary && (
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">
                  {lead.summary}
                </p>
              )}
            </Link>
          )}
          <ol className="border-l border-navy/25">
            {rest.map((article) => (
              <li key={article.id}>
                <Link
                  href={`/learning/${article.slug}`}
                  className="group relative grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 border-b border-line py-4 pl-6 sm:grid-cols-[6.5rem_auto_minmax(0,1fr)_auto]"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[5px] top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-brass transition-transform duration-200 ease-march group-hover:translate-x-2 group-hover:bg-accent"
                  />
                  <time
                    dateTime={article.publishedAt}
                    className="font-num text-[15px] tracking-wide text-brass-dark"
                  >
                    {businessDate(article.publishedAt)}
                  </time>
                  <span className="justify-self-start">
                    <FlagTag tone={categoryTone(article.category.code)}>
                      {article.category.name}
                    </FlagTag>
                  </span>
                  <span className="col-span-2 font-serif font-bold leading-snug text-ink group-hover:text-navy sm:col-span-1">
                    {article.title}
                  </span>
                  <ArrowRight
                    className="hidden size-4 text-muted transition-transform group-hover:translate-x-1 group-hover:text-accent sm:block"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </Reveal>
    </section>
  );
}
