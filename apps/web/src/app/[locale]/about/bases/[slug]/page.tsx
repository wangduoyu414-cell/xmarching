import { EditorialLinks } from '@/components/content/EditorialLinks';
import { ArrowLeft, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Reveal } from '@/components/brand/Reveal';
import { RichContent } from '@/components/RichContent';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getBase } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const base = await getBase(locale, slug);
  if (!base) return {};
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/about/bases/${slug}`)).filter(([code]) =>
      base.availableLocales.includes(code),
    ),
  );
  return {
    title: base.name,
    description: base.summary,
    alternates: { languages },
    ...shareCard(base.name, base.summary, base.cover.url),
    robots: base.isFallback ? { index: false } : undefined,
  };
}

/** 基地详情（思维导图 #12“行进艺术基地 → 详情页面”）：封面、地区、简介、正文、照片、地址 */
export default async function BasePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, base] = await Promise.all([getTranslations('about'), getBase(locale, slug)]);
  if (!base) notFound();
  return (
    <>
      <section className="relative overflow-hidden bg-navy-deep text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN */}
        <img
          src={base.cover.url}
          alt={base.cover.alt}
          className="absolute inset-0 size-full object-cover opacity-45"
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-deep via-navy-deep/70 to-navy-deep/20" />
        <div className="container-content relative pb-10 pt-20 md:pb-14 md:pt-32">
          <Link
            href="/about"
            className="inline-flex items-center gap-1.5 text-sm text-brass-light hover:text-white"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('back')}
          </Link>
          <p className="mt-6 font-num text-sm tracking-[0.3em] text-brass-light">{base.region}</p>
          <h1 className="mt-2 max-w-3xl font-serif text-3xl font-bold leading-tight md:text-[2.6rem]">
            {base.name}
          </h1>
          {base.summary && <p className="mt-4 max-w-2xl text-white/80">{base.summary}</p>}
        </div>
        <div aria-hidden="true" className="yard-ruler-light relative h-2.5" />
      </section>
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-12">
          {base.content && <RichContent html={base.content} />}
          {base.gallery.length > 0 && (
            <Reveal as="section">
              <SectionTitle title={t('gallery')} en="Gallery" />
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {base.gallery.map((photo) => (
                  <li key={photo.id}>
                    <a href={photo.url} target="_blank" rel="noreferrer" className="group block">
                      <span className="block aspect-[4/3] overflow-hidden bg-navy/10">
                        {/* eslint-disable-next-line @next/next/no-img-element -- 照片来自 CDN */}
                        <img
                          src={photo.url}
                          alt={photo.alt}
                          loading="lazy"
                          className="size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
                        />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </Reveal>
          )}
        </div>
        {base.address && (
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <section className="border border-line bg-card p-5">
              <h2 className="font-serif text-lg font-bold text-navy">{t('address')}</h2>
              <p className="mt-3 flex gap-2 text-sm leading-relaxed">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brass" aria-hidden="true" />
                {base.address}
              </p>
            </section>
          </aside>
        )}
      </div>
      <EditorialLinks type="BASE" id={base.id} locale={locale} />
    </>
  );
}
