import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { LevelBenefits } from '@/components/membership/LevelBenefits';
import { JoinFlow, Loading } from '@/components/membership/JoinFlow';
import { PageHeader } from '@/components/ui/PageHeader';
import type { AppLocale } from '@/i18n/routing';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'membership' });
  return {
    title: t('joinTitle'),
    ...(await shareCard(locale, t('joinTitle'), t('joinSubtitle'))),
    description: t('joinSubtitle'),
    alternates: { languages: alternateLanguages('/about/join') },
  };
}

/** 加入我们：普通会员登记（脑图“关于我们 → 加入我们”，04 文档 §6） */
export default async function JoinPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('membership');
  return (
    <>
      <PageHeader
        title={t('joinTitle')}
        captionSlot="about_join.join_us"
        en="Join Us"
        subtitle={t('joinSubtitle')}
      />
      <section className="bg-surface py-10 md:py-14">
        <div className="container-content grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <LevelBenefits />
          {/* JoinFlow 读取地址参数，静态页面里要放在 Suspense 中 */}
          <Suspense fallback={<Loading />}>
            <JoinFlow />
          </Suspense>
        </div>
      </section>
    </>
  );
}
