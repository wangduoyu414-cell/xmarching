import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ComingSoon } from '@/components/ComingSoon';
import { LegalView } from '@/components/legal/LegalView';
import type { AppLocale } from '@/i18n/routing';
import { getPage, getSite } from '@/lib/api';
import { LEGAL_ENGLISH, LEGAL_PAGES, legalKeyOf } from '@/lib/legal';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.values(LEGAL_PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const key = legalKeyOf(slug);
  if (!key) return {};
  const [t, page] = await Promise.all([
    getTranslations({ locale, namespace: 'legal' }),
    getPage(locale, key),
  ]);
  return {
    title: page?.title || t(key),
    alternates: { languages: alternateLanguages(`/legal/${slug}`) },
  };
}

/** 协议与须知：用户协议、隐私政策、法律声明、Cookie 政策、会员登记须知等（03 文档 §2.6） */
export default async function LegalPage({ params }: Props) {
  const { locale, slug } = await params;
  const key = legalKeyOf(slug);
  if (!key) notFound();
  setRequestLocale(locale);
  const [t, page, site] = await Promise.all([
    getTranslations('legal'),
    getPage(locale, key),
    getSite(locale),
  ]);
  // 还没发布过的单页（如法律声明）先显示标题和说明
  if (!page)
    return <ComingSoon title={t(key)} en={LEGAL_ENGLISH[key]} subtitle={t('notPublished')} />;
  return <LegalView page={page} site={site} english={LEGAL_ENGLISH[key]} />;
}
