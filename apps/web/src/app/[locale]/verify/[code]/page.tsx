import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { VerifyCard } from '@/components/verify/VerifyCard';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale; code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'verify' });
  // 核验页只给扫码的人看，不进搜索引擎
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * 核验页（09 §3.19）：扫履历、证书、参演卡、署名海报上的二维码落到这里。
 * 核验请求由浏览器发出：后端按访客限频并记“扫码”行为，服务端渲染会把所有人算成官网服务器。
 */
export default async function VerifyPage({ params }: Props) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <section className="container-content flex justify-center py-12 md:py-20">
      <VerifyCard code={decodeURIComponent(code)} />
    </section>
  );
}
