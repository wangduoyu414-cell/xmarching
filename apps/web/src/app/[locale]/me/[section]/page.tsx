import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { MePanel } from '@/components/account/MeShell';
import type { AppLocale } from '@/i18n/routing';

/** 还没开放的记录页：会员登记（P1 会员模块）、报名、订单、留言（P2）、收藏（P3） */
const SECTIONS = ['membership', 'registrations', 'orders', 'favorites', 'messages'] as const;
type Section = (typeof SECTIONS)[number];
type Props = { params: Promise<{ locale: AppLocale; section: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return SECTIONS.map((section) => ({ section }));
}

function isSection(value: string): value is Section {
  return (SECTIONS as readonly string[]).includes(value);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, section } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: isSection(section) ? t(section) : t('title') };
}

export default async function MeSectionPage({ params }: Props) {
  const { locale, section } = await params;
  if (!isSection(section)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('me');
  return (
    <MePanel title={t(section)}>
      <p className="flex items-center gap-2 py-8 text-muted">
        <Clock className="size-5 text-navy/50" aria-hidden="true" />
        {t('sectionComingSoon')}
      </p>
    </MePanel>
  );
}
