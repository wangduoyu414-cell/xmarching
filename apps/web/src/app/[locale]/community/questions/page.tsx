import { clsx } from 'clsx';
import { CheckCircle2, MessageSquare, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { IdentityLine } from '@/components/community/IdentityLine';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getQuestions, getSpaces } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ space?: string; page?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'qa' });
  return {
    title: t('title'),
    description: t('sub'),
    alternates: { languages: alternateLanguages('/community/questions') },
  };
}

/**
 * 问答列表（09 §3.11）：按广场分区筛，带“已采纳”“专家已核对”标识和提问人的身份条。
 * 提问要在学堂完成（要填声部、水平、场景）。社区开关关着时 404。
 */
export default async function QuestionsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { space: picked, page: rawPage } = await searchParams;
  const page = Math.max(1, Number(rawPage) || 1);
  const [t, format, spaces] = await Promise.all([
    getTranslations('qa'),
    getFormatter(),
    getSpaces(locale),
  ]);
  if (!spaces.length) notFound();
  const space = spaces.find((s) => s.code === picked) ?? spaces[0]!;
  /** 问题背景里的声部用分区代码记，显示时换成分区名 */
  const sectionName = new Map(spaces.map((s) => [s.code, s.name]));
  const list = await getQuestions(locale, space.code, page);
  const items = list?.items ?? [];
  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  const href = (code: string, p = 1) =>
    `/community/questions?space=${encodeURIComponent(code)}${p > 1 ? `&page=${p}` : ''}`;

  return (
    <>
      <PageHeader
        title={t('title')}
        captionSlot="community_questions.q_a"
        en="Q&A"
        subtitle={t('sub')}
      />
      <div className="container-content py-10 md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <nav aria-label={t('section')} className="-mx-1 flex flex-wrap gap-2">
            {spaces.map((s) => (
              <Link
                key={s.code}
                href={href(s.code)}
                aria-current={s.code === space.code ? 'page' : undefined}
                className={clsx(
                  'inline-flex h-9 items-center rounded-btn px-3 text-sm font-semibold',
                  s.code === space.code
                    ? 'bg-navy text-white'
                    : 'border border-line text-muted hover:text-navy',
                )}
              >
                {s.name}
              </Link>
            ))}
          </nav>
          {/* 学堂是同一域名下的另一个应用，跨应用要整页跳转 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 同上 */}
          <a href="/learn/community" className="btn btn-navy btn-sm" title={t('askHint')}>
            {t('ask')}
          </a>
        </div>

        {items.length ? (
          <ul className="mt-8 divide-y divide-line border-y border-line">
            {items.map((q) => (
              <li key={q.id}>
                <Link
                  href={`/community/questions/${q.id}`}
                  className="group block py-5 md:flex md:items-start md:gap-6"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-lg font-bold leading-snug text-navy group-hover:underline">
                      {q.title}
                    </span>
                    {q.structured && (
                      <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-muted">
                        {[
                          q.structured.sectionCode &&
                            (sectionName.get(q.structured.sectionCode) ?? q.structured.sectionCode),
                          q.structured.level,
                          q.structured.scene,
                        ]
                          .filter(Boolean)
                          .map((v) => (
                            <span key={v} className="rounded-btn bg-surface px-1.5 py-0.5">
                              {v}
                            </span>
                          ))}
                      </span>
                    )}
                    <span className="mt-2 block">
                      <IdentityLine snapshot={q.personaSnapshot} />
                      <span className="ml-2 text-xs text-faint">
                        {format.dateTime(new Date(q.createdAt), { dateStyle: 'medium' })}
                      </span>
                    </span>
                  </span>
                  <span className="mt-3 flex shrink-0 flex-wrap items-center gap-3 text-sm md:mt-0 md:flex-col md:items-end">
                    <span className="inline-flex items-center gap-1 text-muted">
                      <MessageSquare aria-hidden="true" className="size-4" />
                      {t('answers', { count: q.answerCount })}
                    </span>
                    {q.acceptedAnswerId && (
                      <span className="inline-flex items-center gap-1 font-semibold text-lv-deep">
                        <CheckCircle2 aria-hidden="true" className="size-4" />
                        {t('accepted')}
                      </span>
                    )}
                    {q.expertCheckedAt && (
                      <span className="inline-flex items-center gap-1 font-semibold text-navy">
                        <ShieldCheck aria-hidden="true" className="size-4" />
                        {t('expertChecked')}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-10 text-muted">{t('empty')}</p>
        )}

        {pages > 1 && (
          <nav className="mt-8 flex items-center justify-between text-sm" aria-label="pagination">
            {page > 1 ? (
              <Link href={href(space.code, page - 1)} className="text-navy hover:underline">
                {t('prev')}
              </Link>
            ) : (
              <span />
            )}
            <span className="font-num text-muted">
              {page} / {pages}
            </span>
            {page < pages ? (
              <Link href={href(space.code, page + 1)} className="text-navy hover:underline">
                {t('next')}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
    </>
  );
}
