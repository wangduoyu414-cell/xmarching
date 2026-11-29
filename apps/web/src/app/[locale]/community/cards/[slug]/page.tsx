import { ShieldCheck, Sparkles, X } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getKnowledgeCard } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const card = await getKnowledgeCard(locale, slug);
  if (!card) return {};
  return {
    title: card.title,
    ...shareCard(card.title, card.summary),
    alternates: { languages: alternateLanguages(`/community/cards/${slug}`) },
  };
}

/**
 * 知识卡（09 §3.11）：一个问题，三到五条要点，一两个常见错误；原作者署名，“专家已核对”和最后核对日期；
 * 相关课程（去学堂）和装备。AI 起草的卡片写明“AI 起草，人工审定”。
 */
export default async function KnowledgeCardPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, format, card] = await Promise.all([
    getTranslations('knowledge'),
    getFormatter(),
    getKnowledgeCard(locale, slug),
  ]);
  if (!card) notFound();
  const authors = card.authors ?? [];
  const courses = card.courses ?? [];
  const gear = card.gear ?? [];
  /** 中文、日文用全角冒号和顿号，其他语言用半角 */
  const cjk = locale.startsWith('zh') || locale === 'ja';

  return (
    <div className="container-content py-10 md:py-14">
      <p className="font-num text-sm font-semibold uppercase tracking-[0.18em] text-faint">
        {t('card')}
      </p>
      <article className="mt-2 max-w-3xl">
        <h1 className="font-serif text-2xl font-black leading-snug text-navy md:text-3xl">
          {card.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {authors.length > 0 && (
            <span className="text-muted">
              {t('authors')}
              {cjk ? '：' : ': '}
              {authors.map((a, i) => (
                <span key={a.slug}>
                  {i > 0 && (cjk ? '、' : ', ')}
                  <Link
                    href={`/people/${a.slug}`}
                    className="font-semibold text-navy hover:underline"
                  >
                    {a.name}
                  </Link>
                </span>
              ))}
            </span>
          )}
          {card.lastCheckedAt && (
            <span className="inline-flex items-center gap-1 font-semibold text-navy">
              <ShieldCheck aria-hidden="true" className="size-4" />
              {t('expertChecked')} ·{' '}
              {t('checkedAt', {
                date: format.dateTime(new Date(card.lastCheckedAt), { dateStyle: 'medium' }),
              })}
              {card.reviewer ? ` · ${card.reviewer.name}` : ''}
            </span>
          )}
          {card.aiProvider && (
            <span className="inline-flex items-center gap-1 text-muted">
              <Sparkles aria-hidden="true" className="size-4" />
              {t('aiDraft')}
            </span>
          )}
        </div>
        {card.summary && <p className="mt-5 leading-relaxed text-ink">{card.summary}</p>}

        {card.keyPoints.length > 0 && (
          <section className="card mt-6 px-5 py-4">
            <h2 className="font-serif text-lg font-bold text-navy">{t('keyPoints')}</h2>
            <ol className="mt-3 space-y-2.5">
              {card.keyPoints.map((point, i) => (
                <li key={i} className="flex gap-3 leading-relaxed">
                  <span className="w-5 shrink-0 font-num text-lg font-semibold text-navy">
                    {i + 1}
                  </span>
                  <span>{String(point)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {card.mistakes.length > 0 && (
          <section className="mt-4 rounded-card bg-surface px-5 py-4">
            <h2 className="font-serif text-lg font-bold text-navy">{t('mistakes')}</h2>
            <ul className="mt-3 space-y-2">
              {card.mistakes.map((m, i) => (
                <li key={i} className="flex gap-2.5 leading-relaxed">
                  <X aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted" />
                  <span>{String(m)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {card.skillTags.length > 0 && (
          <p className="mt-6 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">{t('skills')}</span>
            {card.skillTags.map((tag) => (
              <span key={String(tag)} className="rounded-btn border border-line px-2 py-0.5">
                {String(tag)}
              </span>
            ))}
          </p>
        )}
        {courses.length > 0 && (
          <section className="mt-8">
            <h2 className="font-serif text-lg font-bold text-navy">{t('courses')}</h2>
            <ul className="mt-2 space-y-1.5">
              {courses.map((c) => (
                <li key={c.slug}>
                  {/* 学堂是同一域名下的另一个应用，跨应用要整页跳转 */}
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
                  <a
                    href={`/learn/courses/${c.slug}`}
                    className="font-semibold text-navy hover:underline"
                  >
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {gear.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold text-navy">{t('gear')}</h2>
            <ul className="mt-2 space-y-1.5">
              {gear.map((g) => (
                <li key={g.slug}>
                  <Link
                    href={`/gear/${g.slug}`}
                    className="font-semibold text-navy hover:underline"
                  >
                    {g.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
