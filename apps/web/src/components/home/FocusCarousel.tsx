'use client';

import { clsx } from 'clsx';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { localPath } from '@/i18n/href';
import { isLearnPath, safeRedirect } from '@/lib/account-rules';
import { pagePath } from '@/lib/legal';
import type { BannerItem } from '@/lib/types';
import { FlagTag } from '../brand/FlagTag';
import { EventName } from '../season/EventName';
import type { eventStatus } from '../season/EventTicket';

const StandBusy = createContext(false);

/** 看台上的键盘阅读、悬停和触摸变阵期间暂缓自动切图，不改变用户的暂停设置。 */
export function HomeOpening({ stand, children }: { stand: ReactNode; children: ReactNode }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [interaction, setInteraction] = useState(0);

  useEffect(() => {
    if (!interaction) return;
    const timer = window.setTimeout(() => setInteraction(0), 1800);
    return () => window.clearTimeout(timer);
  }, [interaction]);

  return (
    <>
      <div
        onPointerEnter={(event) => setHover(event.pointerType === 'mouse')}
        onPointerLeave={() => setHover(false)}
        onFocus={(event) => setFocus(event.target.matches(':focus-visible'))}
        onBlur={() => setFocus(false)}
        onClickCapture={() => setInteraction((n) => n + 1)}
      >
        {stand}
      </div>
      <StandBusy.Provider value={hover || focus || !!interaction}>{children}</StandBusy.Provider>
    </>
  );
}

type Slide = BannerItem & { status?: ReturnType<typeof eventStatus> };

/** 轮播图点击后跳到的地址（03 文档 BannerItem.link） */
export function bannerHref(link: BannerItem['link']): { href: string; external: boolean } | null {
  const target = link.target;
  if (link.type === 'NONE' || !target) return null;
  switch (link.type) {
    case 'URL': {
      if (!target.startsWith('/')) return { href: target, external: true };
      // 轮播配置也可直达学堂。学堂用整页跳转，官网的语言前缀由 Link 添加。
      const href = safeRedirect(localPath(target), '');
      return href ? { href, external: isLearnPath(href) } : null;
    }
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
 * 按 8 拍（4 秒）自动切换，指示器是一排点阵。
 */
export function FocusCarousel({ banners }: { banners: Slide[] }) {
  const t = useTranslations('home');
  const labels = useTranslations();
  const standBusy = useContext(StandBusy);
  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: banners.length > 1,
    breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
  });
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!emblaApi || banners.length < 2 || typeof IntersectionObserver === 'undefined') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    const update = () => setInView(visible && !document.hidden && !media.matches);
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.5);
        update();
      },
      { threshold: 0.5 },
    );
    observer.observe(emblaApi.rootNode());
    document.addEventListener('visibilitychange', update);
    media.addEventListener('change', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      media.removeEventListener('change', update);
    };
  }, [emblaApi, banners.length]);

  // 看台以外、后台标签页和键盘阅读时不轮转，也不提前加载远处的轮播图。
  useEffect(() => {
    if (!emblaApi || !inView || standBusy || paused || hovered || focused || banners.length < 2)
      return;
    const timer = window.setTimeout(() => emblaApi.scrollNext(), 4000);
    return () => window.clearTimeout(timer);
  }, [emblaApi, inView, standBusy, paused, hovered, focused, selected, banners.length]);

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
    };
  }, [emblaApi]);

  if (banners.length === 0) return null;

  return (
    <section
      className="edition-focus container-content py-6"
      aria-label={t('focusTitle')}
      onPointerEnter={(event) => setHovered(event.pointerType === 'mouse')}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <div className="relative overflow-hidden rounded-card bg-navy-deep [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]">
        <div className="overflow-hidden" ref={emblaRef}>
          <div className="flex">
            {banners.map((banner, index) => (
              <div
                key={banner.id}
                className="focus-slide relative min-w-0 flex-[0_0_100%]"
                role="group"
                inert={index !== selected}
                aria-label={`${index + 1} / ${banners.length}`}
              >
                {(index === selected ||
                  (inView &&
                    (Math.abs(index - selected) === 1 ||
                      Math.abs(index - selected) === banners.length - 1))) && (
                  <picture>
                    <source media="(max-width: 767px)" srcSet={banner.imageMobile.url} />
                    <img
                      src={banner.imagePc.url}
                      alt={banner.imagePc.alt}
                      className="absolute inset-0 size-full object-cover"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                    />
                  </picture>
                )}
                <div className="focus-copy relative flex min-h-[18rem] flex-col justify-center px-6 pb-16 pt-12 text-white [overflow-wrap:anywhere] md:min-h-[22rem] md:px-12">
                  <p className="flex flex-wrap items-center gap-3">
                    <span className="font-num text-xs tracking-[0.35em] tabular-nums text-brass-light">
                      {String(index + 1).padStart(2, '0')} /{' '}
                      {String(banners.length).padStart(2, '0')}
                    </span>
                    {banner.status && (
                      <FlagTag tone={banner.status.tone}>{labels(banner.status.key)}</FlagTag>
                    )}
                  </p>
                  <p className="mt-3 max-w-2xl text-balance font-serif text-2xl font-bold leading-tight md:text-4xl">
                    {banner.link.type === 'EVENT' ? (
                      <EventName name={banner.title} />
                    ) : (
                      banner.title
                    )}
                  </p>
                  {banner.subtitle && (
                    <p className="mt-3 max-w-xl text-sm tracking-wider text-white/80 md:text-base">
                      {banner.subtitle}
                    </p>
                  )}
                  <Cta
                    link={banner.link}
                    label={t(
                      !banner.status
                        ? 'learnMore'
                        : banner.status.key === 'status.ENDED'
                          ? 'eventReview'
                          : 'details',
                    )}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        {banners.length > 1 && (
          <>
            <div className="focus-controls absolute bottom-2 right-3 flex gap-1.5 md:bottom-4 md:right-6">
              {inView && (
                <button
                  type="button"
                  onClick={() => setPaused((value) => !value)}
                  className="grid size-11 place-items-center text-white hover:bg-white hover:text-navy-deep"
                  aria-label={t(paused ? 'heroPlay' : 'heroPause')}
                >
                  {paused ? (
                    <Play className="size-5" aria-hidden="true" />
                  ) : (
                    <Pause className="size-5" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => emblaApi?.scrollPrev()}
                className="hidden size-11 place-items-center md:grid border border-white/40 text-white hover:bg-white hover:text-navy-deep"
                aria-label={t('heroPrev')}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => emblaApi?.scrollNext()}
                className="hidden size-11 place-items-center md:grid border border-white/40 text-white hover:bg-white hover:text-navy-deep"
                aria-label={t('heroNext')}
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="absolute bottom-2 left-3 right-16 flex w-fit max-w-[calc(100%-5rem)] overflow-x-auto md:bottom-4 md:left-9 md:right-48 md:max-w-[calc(100%-15rem)]">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => emblaApi?.scrollTo(index)}
                  aria-label={t('heroGoTo', { index: index + 1 })}
                  aria-current={selected === index}
                  className="group grid h-11 w-11 shrink-0 place-items-center focus-visible:outline-offset-[-3px]"
                >
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'size-2.5 rounded-full transition-all duration-300',
                      selected === index
                        ? 'scale-125 bg-accent'
                        : 'bg-white/50 group-hover:bg-white',
                    )}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
