'use client';

import { clsx } from 'clsx';
import Autoplay from 'embla-carousel-autoplay';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { pagePath } from '@/lib/legal';
import type { BannerItem } from '@/lib/types';

/** 轮播图点击后跳到的地址（03 文档 BannerItem.link） */
export function bannerHref(link: BannerItem['link']): { href: string; external: boolean } | null {
  const target = link.target;
  if (link.type === 'NONE' || !target) return null;
  switch (link.type) {
    case 'URL':
      return { href: target, external: !target.startsWith('/') };
    case 'EVENT':
      return { href: `/events/${target}`, external: false };
    case 'ARTICLE':
      return { href: `/learning/${target}`, external: false };
    case 'PRODUCT':
      return { href: `/shop/${target}`, external: false };
    case 'WORK':
      return { href: `/works/${target}`, external: false };
    case 'PAGE': {
      // target 是单页 key（如 PRIVACY_POLICY），换成官网地址
      const path = pagePath(target);
      return path ? { href: path, external: false } : null;
    }
  }
}

function Cta({ link, label }: { link: BannerItem['link']; label: string }) {
  const target = bannerHref(link);
  if (!target) return null;
  const className =
    'mt-8 inline-flex items-center gap-2 rounded bg-accent px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-dark md:text-base';
  const content = (
    <>
      {label}
      <ArrowRight className="size-4" aria-hidden="true" />
    </>
  );
  return target.external ? (
    <a
      href={target.href}
      target={link.openInNewTab ? '_blank' : undefined}
      rel="noreferrer"
      className={className}
    >
      {content}
    </a>
  ) : (
    <Link
      href={target.href}
      target={link.openInNewTab ? '_blank' : undefined}
      className={className}
    >
      {content}
    </Link>
  );
}

/** 首页主轮播：PC 和手机各一套图（项目规划 §3.3 第 2 项） */
export function Hero({ banners }: { banners: BannerItem[] }) {
  const t = useTranslations('home');
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: banners.length > 1 }, [
    Autoplay({ delay: 6000, stopOnInteraction: false, stopOnMouseEnter: true }),
  ]);
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
    };
  }, [emblaApi]);

  const scrollTo = useCallback((index: number) => emblaApi?.scrollTo(index), [emblaApi]);
  if (banners.length === 0) return null;

  return (
    <section className="relative bg-navy-deep" aria-roledescription="carousel">
      <div className="overflow-hidden" ref={emblaRef}>
        <div className="flex">
          {banners.map((banner, index) => (
            <div
              key={banner.id}
              className="relative min-w-0 flex-[0_0_100%]"
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} / ${banners.length}`}
            >
              <picture>
                <source media="(max-width: 767px)" srcSet={banner.imageMobile.url} />
                <img
                  src={banner.imagePc.url}
                  alt={banner.imagePc.alt}
                  className="absolute inset-0 size-full object-cover"
                  fetchPriority={index === 0 ? 'high' : 'auto'}
                  loading={index === 0 ? 'eager' : 'lazy'}
                />
              </picture>
              <div className="absolute inset-0 bg-gradient-to-b from-navy-deep/75 via-navy-deep/60 to-navy-deep/85" />
              <div className="container-content relative flex min-h-[26rem] flex-col items-center justify-center py-20 text-center text-white md:min-h-[34rem]">
                <p className="max-w-4xl text-3xl font-bold leading-tight tracking-wide md:text-5xl">
                  {banner.title}
                </p>
                {banner.subtitle && (
                  <p className="mt-5 max-w-3xl text-base tracking-[0.12em] text-white/85 md:text-xl">
                    {banner.subtitle}
                  </p>
                )}
                <Cta link={banner.link} label={t('learnMore')} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {banners.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => emblaApi?.scrollPrev()}
            className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30 md:block"
            aria-label={t('heroPrev')}
          >
            <ChevronLeft className="size-6" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => emblaApi?.scrollNext()}
            className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30 md:block"
            aria-label={t('heroNext')}
          >
            <ChevronRight className="size-6" aria-hidden="true" />
          </button>
          <div className="absolute inset-x-0 bottom-5 flex justify-center gap-2">
            {banners.map((banner, index) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => scrollTo(index)}
                aria-label={t('heroGoTo', { index: index + 1 })}
                aria-current={selected === index}
                className={clsx(
                  'h-1.5 rounded-full transition-all',
                  selected === index ? 'w-8 bg-accent' : 'w-4 bg-white/50',
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
