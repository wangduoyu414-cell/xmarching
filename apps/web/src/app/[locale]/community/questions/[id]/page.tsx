import { BookOpen, CheckCircle2, ShieldCheck, ThumbsUp } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { IdentityLine } from '@/components/community/IdentityLine';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getPostCards, getQuestion, getSpaces } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const q = await getQuestion(locale, id);
  if (!q || q.type !== 'QUESTION') return {};
  return {
    title: q.title,
    ...shareCard(q.title ?? '', q.body.slice(0, 120)),
    alternates: { languages: alternateLanguages(`/community/questions/${id}`) },
  };
}

/**
 * 问题页（09 §3.11）：结构化背景（声部、水平、场景），回答按“采纳在前、有用数在后”排列，每个回答带身份条。
 * 写回答在学堂完成；未公开、已隐藏的内容接口不返回，这里 404。
 */
export default async function QuestionPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, format, q, spaces, relatedCards] = await Promise.all([
    getTranslations('qa'),
    getFormatter(),
    getQuestion(locale, id),
    getSpaces(locale),
    getPostCards(locale, id),
  ]);
  if (!q || q.type !== 'QUESTION') notFound();
  const answers = [...q.answers].sort(
    (a, b) =>
      Number(b.id === q.acceptedAnswerId) - Number(a.id === q.acceptedAnswerId) ||
      b.usefulCount - a.usefulCount,
  );
  const background = [
    [
      t('section'),
      q.structured?.sectionCode &&
        (spaces.find((s) => s.code === q.structured?.sectionCode)?.name ??
          q.structured.sectionCode),
    ],
    [t('level'), q.structured?.level],
    [t('scene'), q.structured?.scene],
  ].filter((pair): pair is [string, string] => Boolean(pair[1]));

  return (
    <div className="container-content py-10 md:py-14">
      <nav className="text-sm text-muted">
        <Link href="/community/questions" className="hover:text-navy hover:underline">
          {t('title')}
        </Link>
      </nav>
      <article className="mt-4 max-w-3xl">
        <h1 className="font-serif text-2xl font-black leading-snug text-navy md:text-3xl">
          {q.title}
        </h1>
        <p className="mt-3">
          <IdentityLine snapshot={q.personaSnapshot} />
          <span className="ml-2 text-xs text-faint">
            {format.dateTime(new Date(q.createdAt), { dateStyle: 'medium' })}
          </span>
        </p>
        {background.length > 0 && (
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {background.map(([label, value]) => (
              <div key={label} className="flex gap-1.5">
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-5 whitespace-pre-line leading-relaxed text-ink">{q.body}</p>
        {q.expertCheckedAt && (
          <p className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-navy">
            <ShieldCheck aria-hidden="true" className="size-4" />
            {t('expertChecked')} ·{' '}
            {format.dateTime(new Date(q.expertCheckedAt), { dateStyle: 'medium' })}
          </p>
        )}
      </article>

      <section className="mt-10 max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <h2 className="font-serif text-xl font-bold text-navy">
            {t('answersTitle')}{' '}
            <span className="font-num text-base text-muted">{q.answerCount}</span>
          </h2>
          {/* 学堂是同一域名下的另一个应用，跨应用要整页跳转 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
          <a href={`/learn/community/q/${q.id}`} className="btn btn-ghost btn-sm">
            {t('answer')}
          </a>
        </div>
        {answers.length ? (
          <ol className="divide-y divide-line">
            {answers.map((a) => (
              <li key={a.id} className="py-5">
                <p>
                  <IdentityLine snapshot={a.personaSnapshot} />
                  {a.id === q.acceptedAnswerId && (
                    <span className="ml-2 inline-flex items-center gap-1 text-sm font-semibold text-lv-deep">
                      <CheckCircle2 aria-hidden="true" className="size-4" />
                      {t('accepted')}
                    </span>
                  )}
                </p>
                <p className="mt-2 whitespace-pre-line leading-relaxed text-ink">{a.body}</p>
                <p className="mt-2 flex items-center gap-3 text-xs text-faint">
                  <span>{format.dateTime(new Date(a.createdAt), { dateStyle: 'medium' })}</span>
                  {a.usefulCount > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp aria-hidden="true" className="size-3.5" />
                      {t('useful', { count: a.usefulCount })}
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-muted">{t('noAnswers')}</p>
        )}
      </section>

      {relatedCards.length > 0 && (
        <section className="mt-10 max-w-3xl">
          <h2 className="flex items-center gap-2 font-serif text-xl font-bold text-navy">
            <BookOpen aria-hidden="true" className="size-5" />
            {t('relatedCards')}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {relatedCards.map((card) => (
              <li key={card.id}>
                <Link
                  href={`/community/cards/${card.slug}`}
                  className="card block h-full px-4 py-3.5 transition-colors hover:border-navy"
                >
                  <p className="font-serif font-bold text-navy">{card.title}</p>
                  {card.summary && (
                    <p className="mt-1 line-clamp-2 text-sm text-muted">{card.summary}</p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
