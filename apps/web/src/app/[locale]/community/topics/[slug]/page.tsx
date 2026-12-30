import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getKnowledgeTopic } from '@/lib/api';
import { oneOf } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { KnowledgeTopic } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };
/** 条目的标题和链接标识（FR-36 已返回，契约待补，见 FR-37） */
type Item = KnowledgeTopic['items'][number] & { slug?: string | null; title?: string | null };

const TYPES = ['CARD', 'COURSE', 'SHOW', 'POST', 'WORK', 'OPPORTUNITY', 'LIVE', 'CAMP'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const topic = await getKnowledgeTopic(locale, slug);
  if (!topic) return {};
  return {
    title: topic.title,
    ...(await shareCard(locale, topic.title, topic.intro.slice(0, 120))),
    alternates: { languages: alternateLanguages(`/community/topics/${slug}`) },
  };
}

/** 条目去哪：官网的档案和社区页站内跳转，学堂的课程、直播、学习营整页跳转 */
function target(item: Item): { href: string; learn: boolean } | null {
  const key = item.slug || item.targetId;
  switch (item.targetType) {
    case 'CARD':
      return { href: `/community/cards/${key}`, learn: false };
    case 'SHOW':
      return { href: `/shows/${item.targetId}`, learn: false };
    case 'POST':
      return { href: `/community/questions/${item.targetId}`, learn: false };
    case 'WORK':
      return { href: `/works/${item.targetId}`, learn: false };
    case 'OPPORTUNITY':
      return { href: `/community/opportunities/${item.targetId}`, learn: false };
    case 'COURSE':
      return { href: `/learn/courses/${key}`, learn: true };
    case 'LIVE':
      return { href: `/learn/live/${item.targetId}`, learn: true };
    case 'CAMP':
      return { href: '/learn/camps', learn: true };
    default:
      return null;
  }
}

/** 专题（09 §3.11）：编辑整理的合集，组合知识卡、课程、节目、问答、直播和学习营 */
export default async function TopicPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, topic] = await Promise.all([
    getTranslations('knowledge'),
    getKnowledgeTopic(locale, slug),
  ]);
  if (!topic) notFound();
  const items = [...(topic.items as Item[])].sort((a, b) => a.sort - b.sort);

  return (
    <div className="container-content py-10 md:py-14">
      <p className="font-num text-sm font-semibold uppercase tracking-[0.18em] text-faint">
        {t('topic')}
      </p>
      <article className="mt-2 max-w-3xl">
        <h1 className="font-display text-2xl font-bold leading-snug text-navy md:text-3xl">
          {topic.title}
        </h1>
        {topic.intro && (
          <p className="mt-4 whitespace-pre-line leading-relaxed text-ink">{topic.intro}</p>
        )}
        <section className="mt-8">
          <h2 className="font-serif text-lg font-bold text-navy">{t('items')}</h2>
          {items.length ? (
            <ol className="mt-3 divide-y divide-line border-y border-line">
              {items.map((item) => {
                const to = target(item);
                const label = (
                  <>
                    {oneOf(TYPES, item.targetType) && (
                      <span className="w-14 shrink-0 text-xs font-semibold leading-5 text-muted [overflow-wrap:anywhere] sm:w-20">
                        {t(`itemType.${item.targetType}`)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 font-semibold leading-relaxed text-ink [overflow-wrap:anywhere] group-hover:text-accent">
                      {item.title || item.targetId}
                    </span>
                    {to && (
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-faint" />
                    )}
                  </>
                );
                const className = 'group flex min-h-14 items-center gap-3 py-3';
                return (
                  <li key={`${item.targetType}-${item.targetId}`}>
                    {!to ? (
                      <span className={className}>{label}</span>
                    ) : to.learn ? (
                      // 学堂是同一域名下的另一个应用，跨应用要整页跳转
                      <a href={to.href} className={className}>
                        {label}
                      </a>
                    ) : (
                      <Link href={to.href} className={className}>
                        {label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-3 text-muted">{t('itemsEmpty')}</p>
          )}
        </section>
      </article>
    </div>
  );
}
