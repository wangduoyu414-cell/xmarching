import { Eye } from 'lucide-react';
import { DraftProfile, type ProfileDraft } from '@/components/content/DraftProfile';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArticleView } from '@/components/learning/ArticleView';
import { LegalView } from '@/components/legal/LegalView';
import type { AppLocale } from '@/i18n/routing';
import { getPreview, getSite } from '@/lib/api';
import { LEGAL_ENGLISH, type LegalKey } from '@/lib/legal';
import type { ArticlePreview, PagePreview } from '@/lib/types';

type Props = {
  params: Promise<{ locale: AppLocale; type: string; id: string }>;
  searchParams: Promise<{ token?: string }>;
};

const TYPES = new Set(['article', 'page', 'base', 'expert', 'event', 'product', 'team', 'work']);

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * 后台“预览”打开的页面：用一次性 token 读取草稿（04 文档 §6 预览）。
 * 不缓存、不收录，页面顶部标明是预览。
 */
export default async function PreviewPage({ params, searchParams }: Props) {
  const { locale, type, id } = await params;
  const { token } = await searchParams;
  if (!TYPES.has(type) || !token) notFound();
  setRequestLocale(locale);
  const [t, site, data] = await Promise.all([
    getTranslations('learning'),
    getSite(locale),
    getPreview<ArticlePreview | PagePreview | ProfileDraft>(type, id, token, locale),
  ]);

  return (
    <>
      <div className="border-b border-amber-300 bg-amber-50">
        <p className="container-content flex items-center gap-2 py-3 text-sm text-amber-900">
          <Eye className="size-4 shrink-0" aria-hidden="true" />
          {data ? t('previewBanner') : t('previewExpired')}
        </p>
      </div>
      {data &&
        (type === 'article' ? (
          <ArticleView article={data as ArticlePreview} site={site} enroll={false} />
        ) : type === 'page' ? (
          <LegalView
            page={data as PagePreview}
            site={site}
            english={LEGAL_ENGLISH[id as LegalKey]}
          />
        ) : (
          <DraftProfile type={type} data={data as ProfileDraft} />
        ))}
    </>
  );
}
