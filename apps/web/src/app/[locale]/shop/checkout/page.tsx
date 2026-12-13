import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { Loading } from '@/components/membership/JoinFlow';
import { Checkout } from '@/components/shop/Checkout';
import { PageHeader } from '@/components/ui/PageHeader';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'shop' });
  return { title: t('checkoutTitle'), robots: { index: false } };
}

/** 下单确认：商品和数量来自地址参数 ?sku=&qty=，需要登录 */
export default async function CheckoutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('shop');
  return (
    <>
      <PageHeader title={t('checkoutTitle')} captionSlot="shop_checkout.checkout" en="Checkout" />
      <div className="container-content py-10 md:py-14">
        <Suspense fallback={<Loading />}>
          <Checkout />
        </Suspense>
      </div>
    </>
  );
}
