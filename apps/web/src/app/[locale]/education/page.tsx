import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ComingSoon } from '@/components/ComingSoon';
import type { AppLocale } from '@/i18n/routing';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('education'),
    description: t('educationSub'),
    alternates: { languages: alternateLanguages('/education') },
  };
}

/** 教育（基础文案新增的服务入口）：实训基地、声部图鉴、师资培训，按 docs/04 §5.7 后续实现 */
export default async function EducationPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('pages');
  return <ComingSoon title={t('education')} en="Education" subtitle={t('educationSub')} />;
}
