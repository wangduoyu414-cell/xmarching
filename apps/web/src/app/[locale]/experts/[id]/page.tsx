import { EditorialLinks } from '@/components/content/EditorialLinks';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Reveal } from '@/components/brand/Reveal';
import { ExpertProfile } from '@/components/experts/ExpertProfile';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getExpert } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const expert = await getExpert(locale, id);
  if (!expert) return {};
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/experts/${id}`)).filter(([code]) =>
      expert.availableLocales.includes(code),
    ),
  );
  return {
    title: expert.name,
    description: expert.title,
    alternates: { languages },
    ...shareCard(expert.name, expert.title, expert.photo.url),
    robots: expert.isFallback ? { index: false } : undefined,
  };
}

/** 名人详情：大幅肖像、铭牌、地区、专长、头衔与简介 */
export default async function ExpertPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, expert] = await Promise.all([getTranslations('experts'), getExpert(locale, id)]);
  if (!expert) notFound();
  return (
    <div className="bg-drill-paper">
      <div className="container-content py-10 md:py-14">
        <Link
          href="/experts"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')}
        </Link>
        <Reveal className="mt-8 md:mt-12">
          <ExpertProfile expert={expert} headingLevel="h1" />
        </Reveal>
      </div>
      <EditorialLinks type="EXPERT" id={expert.id} locale={locale} />
    </div>
  );
}
