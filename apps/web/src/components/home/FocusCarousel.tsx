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
      className="btn btn-flag btn-flag-light mt-6 self-start"
    >
      {content}
    </a>
  ) : (
    <Link
      href={target.href}
      target={link.openInNewTab ? '_blank' : undefined}
      className="btn btn-flag btn-flag-light mt-6 self-start"
    >
      {content}
    </Link>
  );
}

/**
 * 焦点轮播（后台“轮播图”：赛事、新闻、公告、商品、培训宣传等）。PC 和手机各一套图；
 * 按 8 拍（4 秒）自动切换，指示器是一排点阵（docs/04 §5.1 ②）。
 */
export function FocusCarousel({ banners }: { banners: BannerItem[] }) {
  const t = useTranslations('home');
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: banners.length > 1 }, [
    Autoplay({
      delay: 4000,
      stopOnInteraction: false,
      stopOnMouseEnter: true,
      breakpoints: { '(prefers-reduced-motion: reduce)': { active: false } },
    }),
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
    <section className="container-content py-6" aria-roledescription="carousel">
      <div className="relative overflow-hidden rounded-card bg-navy-deep [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]">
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
                    loading="lazy"
                  />
                </picture>
                <div className="absolute inset-0 bg-gradient-to-r from-navy-deep/90 via-navy-deep/55 to-navy-deep/10" />
                <div className="relative flex min-h-[18rem] flex-col justify-center px-6 py-12 text-white md:min-h-[22rem] md:px-12">
                  <p className="font-num text-xs tracking-[0.35em] text-brass-light">
                    {String(index + 1).padStart(2, '0')} / {String(banners.length).padStart(2, '0')}
                  </p>
                  <p className="mt-3 max-w-2xl font-serif text-2xl font-bold leading-tight md:text-4xl">
                    {banner.title}
                  </p>
                  {banner.subtitle && (
                    <p className="mt-3 max-w-xl text-sm tracking-wider text-white/80 md:text-base">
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
            <div className="absolute bottom-5 right-6 hidden gap-1.5 md:flex">
              <button
                type="button"
                onClick={() => emblaApi?.scrollPrev()}
                className="grid size-9 place-items-center border border-white/40 text-white hover:bg-white hover:text-navy-deep"
                aria-label={t('heroPrev')}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => emblaApi?.scrollNext()}
                className="grid size-9 place-items-center border border-white/40 text-white hover:bg-white hover:text-navy-deep"
                aria-label={t('heroNext')}
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="absolute bottom-6 left-6 flex gap-2 md:left-12">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => scrollTo(index)}
                  aria-label={t('heroGoTo', { index: index + 1 })}
                  aria-current={selected === index}
                  className={clsx(
                    'size-2.5 rounded-full transition-all duration-300',
                    selected === index ? 'scale-125 bg-accent' : 'bg-white/50 hover:bg-white',
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
