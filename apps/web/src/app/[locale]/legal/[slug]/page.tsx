import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ComingSoon } from '@/components/ComingSoon';
import type { AppLocale } from '@/i18n/routing';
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
  const t = await getTranslations({ locale, namespace: 'legal' });
  return { title: t(key), alternates: { languages: alternateLanguages(`/legal/${slug}`) } };
}

/** 单页与协议。正文接口（GET /pages/{key}）完成前先显示标题和说明 */
export default async function LegalPage({ params }: Props) {
  const { locale, slug } = await params;
  const key = legalKeyOf(slug);
  if (!key) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('legal');
  return <ComingSoon title={t(key)} en={LEGAL_ENGLISH[key]} subtitle={t('pending')} />;
}
