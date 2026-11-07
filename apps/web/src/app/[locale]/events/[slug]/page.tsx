import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EventView } from '@/components/season/EventView';
import type { AppLocale } from '@/i18n/routing';
import { getEvent } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const event = await getEvent(locale, slug);
  if (!event) return {};
  // 只声明真正有译文的语言版本
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/events/${slug}`)).filter(([code]) =>
      event.availableLocales.includes(code),
    ),
  );
  const title = event.seo.title || event.name;
  const description = event.seo.description || event.summary || undefined;
  return {
    title,
    description,
    alternates: { languages },
    openGraph: { title, description, images: event.cover ? [event.cover.url] : undefined },
    robots: event.isFallback ? { index: false } : undefined,
  };
}

/** 赛事详情（思维导图 #3–#5；在线报名入口按赛事的报名方式显示） */
export default async function EventPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const event = await getEvent(locale, slug);
  if (!event) notFound();
  return <EventView event={event} />;
}
