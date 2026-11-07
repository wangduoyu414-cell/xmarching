import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ComingSoon } from '@/components/ComingSoon';
import type { AppLocale } from '@/i18n/routing';
import { getEvent } from '@/lib/api';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

/** 在线报名（SET 1–4 步骤条，docs/04 §5.3）：表单在后续阶段实现，先占位 */
export default async function EventRegisterPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, event] = await Promise.all([getTranslations('event'), getEvent(locale, slug)]);
  if (!event) notFound();
  return <ComingSoon title={t('registerOnline')} en="Online entry" subtitle={event.name} />;
}
