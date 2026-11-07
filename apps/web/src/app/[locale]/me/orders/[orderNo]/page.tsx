import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { OrderDetailView } from '@/components/orders/OrderDetailView';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale; orderNo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('orders') };
}

export default async function OrderDetailPage({ params }: Props) {
  const { locale, orderNo } = await params;
  setRequestLocale(locale);
  return <OrderDetailView orderNo={orderNo} />;
}
