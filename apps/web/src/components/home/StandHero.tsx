'use client';

import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { play, setSoundEnabled, useSoundEnabled, useSoundSupported } from '@/lib/stadium-sound';
import styles from './StandHero.module.css';

type Point = [x: number, y: number];

/** Verified centres of visible heads in the source photo, projected to 900 × 505. */
const PERFORMERS: Point[] = [
  [230, 121],
  [259, 131],
  [283, 139],
  [346, 171],
  [358, 178],
  [374, 182],
  [390, 190],
  [409, 198],
  [374, 141],
  [397, 140],
  [422, 139],
  [470, 138],
  [497, 138],
  [511, 145],
  [392, 150],
  [408, 158],
  [424, 166],
  [446, 173],
  [467, 167],
  [483, 160],
  [494, 152],
  [480, 198],
  [493, 191],
  [516, 183],
  [548, 169],
  [562, 163],
  [574, 159],
  [585, 155],
  [597, 150],
  [608, 148],
  [618, 142],
  [630, 137],
  [652, 128],
  [665, 152],
  [687, 166],
  [713, 175],
  [446, 198],
  [425, 223],
  [476, 223],
  [409, 264],
  [486, 264],
  [405, 226],
  [383, 235],
  [357, 244],
  [331, 256],
  [304, 264],
  [273, 276],
  [239, 291],
  [205, 305],
  [165, 322],
  [123, 340],
  [74, 359],
  [498, 231],
  [546, 247],
  [574, 259],
  [603, 273],
  [634, 287],
  [673, 300],
  [714, 319],
  [762, 340],
  [823, 364],
  [324, 302],
  [360, 325],
  [394, 340],
  [499, 340],
  [535, 322],
  [565, 305],
];

/** SET 1 照片原位；SET 2 一笔圆（按透视压扁，右上留缺口）；SET 3 三排横队。后两个是示意 */
const SETS: Point[][] = (() => {
  const count = PERFORMERS.length;
  const s1 = PERFORMERS;
  const [cx, cy, rx, ry, from, to] = [450, 262, 215, 110, -50, 280];
  const angle = ([x, y]: Point) => {
    const a = (Math.atan2((y - cy) / ry, (x - cx) / rx) * 180) / Math.PI;
    return (((a - from) % 360) + 360) % 360;
  };
  const s2: Point[] = new Array(count);
  s1.map((point, index) => [angle(point), index] as const)
    .sort((a, b) => a[0] - b[0])
    .forEach(([, index], k) => {
      const a = ((from + ((to - from) * k) / (count - 1)) * Math.PI) / 180;
      s2[index] = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    });
  const rows: [y: number, left: number, right: number][] = [
    [200, 250, 650],
    [272, 205, 695],
    [348, 150, 750],
  ];
  const byDepth = s1.map(([x, y], index) => [y, x, index] as const).sort((a, b) => a[0] - b[0]);
  const s3: Point[] = new Array(count);
  rows.forEach(([y, left, right], row) => {
    const group = byDepth
      .slice(Math.ceil((row * count) / rows.length), Math.ceil(((row + 1) * count) / rows.length))
      .sort((a, b) => a[1] - b[1]);
    group.forEach(([, , index], k) => {
      s3[index] = [left + ((right - left) * k) / Math.max(1, group.length - 1), y];
    });
  });
  return [s1, s2, s3];
})();

const LENSES = {
  all: { at: [450, 252], scale: 1, mark: [447, 213] },
  drums: { at: [446, 237], scale: 2.3, mark: [446, 237] },
  brass: { at: [300, 160], scale: 2.2, mark: [300, 152] },
  guard: { at: [720, 320], scale: 2.1, mark: [735, 326] },
} as const satisfies Record<string, { at: Point; scale: number; mark: Point }>;
type Lens = keyof typeof LENSES;
const LENS_KEYS = {
  all: 'lensAll',
  drums: 'lensDrums',
  brass: 'lensBrass',
  guard: 'lensGuard',
} as const;
const LENS_CUES = { all: 'full', drums: 'drums', brass: 'brass', guard: 'guard' } as const;
const SET_KEYS = ['set1', 'set2', 'set3'] as const;

/** 把镜头对准的点放到画面中央，且不露出照片以外的空白 */
function lensTransform(lens: Lens): string {
  const { at, scale } = LENSES[lens];
  const floor = (1 - scale) * 100;
  const x = `clamp(${floor}%, calc(50% - ${scale} * var(--field-left) - ${(scale * at[0]) / 900} * var(--field-width)), 0%)`;
  const y = `clamp(${floor}%, calc(50% - ${scale} * var(--field-top) - ${(scale * at[1]) / 505} * var(--field-height)), 0%)`;
  return `translate(${x}, ${y}) scale(${scale})`;
}

const chip = (active: boolean, red = false) =>
  clsx(
    'min-h-10 border px-3 py-1 text-sm transition-colors',
    active
      ? red
        ? 'border-accent bg-accent text-white'
        : 'border-navy bg-navy text-white'
      : 'border-line bg-card text-ink hover:border-navy',
  );

/**
 * 首屏“看台视角”：左侧题名，右侧队形照片。可以切换镜头（全队、鼓线、铜管、旗队，X 准星跟过去），
 * 打开“队形示意”在照片上叠出点阵并走到下一个队形；“现场声”默认关闭（docs/04 §5.1 ①）。
 */
export function StandHero({ year }: { year: number }) {
  const t = useTranslations('home');
  const locale = useLocale();
  const sound = useSoundEnabled();
  const audioSupported = useSoundSupported();
  const [lens, setLens] = useState<Lens>('all');
  const [drill, setDrill] = useState(false);
  const [set, setSet] = useState(0);
  const [plateLoaded, setPlateLoaded] = useState(false);
  const { scale, mark } = LENSES[lens];
  const onEmptyPlate = drill && set !== 0;
  const points = SETS[drill ? set : 0]!;

  return (
    <section className="container-content grid items-center gap-8 pb-6 pt-8 md:pt-12 lg:grid-cols-[minmax(0,3.3fr)_minmax(0,6.7fr)] lg:gap-10">
      <div>
        {locale.startsWith('zh') && (
          <p lang="en" className="font-display text-lg italic text-brass-dark">
            Xmarching Arts International
          </p>
        )}
        <h1 className="mt-1 font-serif text-[2rem] font-bold leading-tight text-navy md:text-[2.5rem] lg:text-[2.1rem] xl:text-[2.5rem]">
          <span lang="en" className="block font-display font-medium">
            Xmarching
          </span>
          {t('heroName')}
        </h1>
        {/* 分隔点跟在前一项后面，换行时行首不会出现孤立的“·” */}
        <p className="mt-4 flex flex-wrap gap-x-2 text-[15px] tracking-wider text-ink">
          {t('tagline')
            .split(' · ')
            .map((part, index, parts) => (
              <span key={part} className="whitespace-nowrap">
                {part}
                {index < parts.length - 1 && (
                  <span aria-hidden="true" className="ml-2 text-brass">
                    ·
                  </span>
                )}
              </span>
            ))}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/season" className="btn btn-red">
            {t('heroSeason', { year })}
          </Link>
          <Link href="/about" className="btn btn-ghost">
            {t('heroAbout')}
          </Link>
        </div>
      </div>

      <figure className="m-0">
        <div
          className={clsx(
            styles.frame,
            'relative overflow-hidden bg-navy-deep [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]',
          )}
        >
          <div
            className="absolute inset-0 origin-top-left transition-transform duration-1000 ease-march"
            style={{ transform: lensTransform(lens) }}
          >
            <picture>
              <source
                media="(max-width: 479px) and (max-aspect-ratio: 9/16)"
                srcSet="/brand/formation-tall-900.webp 900w, /brand/formation-tall.webp 2304w"
                sizes="100vw"
              />
              <source
                media="(max-width: 767px) and (orientation: portrait)"
                srcSet="/brand/formation-portrait-1200.webp 1200w, /brand/formation-portrait.webp 3200w"
                sizes="100vw"
              />
              <img
                src="/brand/formation-wide-1792.webp"
                srcSet="/brand/formation-wide-1792.webp 1792w, /brand/formation-wide.webp 4032w"
                sizes="(min-width: 1024px) 67vw, 100vw"
                alt={onEmptyPlate && plateLoaded ? '' : t('heroAlt')}
                width={4032}
                height={1728}
                fetchPriority="high"
                className={clsx(
                  'size-full object-cover transition-[filter] duration-500',
                  drill && 'brightness-50 saturate-[.7]',
                )}
              />
            </picture>
            <div className={styles.field}>
              {(drill || plateLoaded) && (
                // eslint-disable-next-line @next/next/no-img-element -- 两种 WebP 已按空场坐标导出，首次打开示意时加载。
                <img
                  src="/brand/formation-empty-1424.webp"
                  srcSet="/brand/formation-empty-1424.webp 1424w, /brand/formation-empty.webp 4005w"
                  sizes="(min-width: 1024px) 54vw, 100vw"
                  alt=""
                  onLoad={() => setPlateLoaded(true)}
                  width={4005}
                  height={2250}
                  className={clsx(
                    'pointer-events-none absolute inset-0 size-full brightness-50 saturate-[.7] transition-opacity duration-500',
                    onEmptyPlate && plateLoaded ? 'opacity-100' : 'opacity-0',
                  )}
                />
              )}
              <svg
                viewBox="0 0 900 505"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="absolute inset-0 size-full overflow-visible"
              >
                <g className={clsx('transition-opacity duration-500', !drill && 'opacity-0')}>
                  {points.map(([x, y], index) => (
                    <circle
                      key={index}
                      r={5}
                      className="fill-flag-yellow stroke-white transition-transform duration-[1200ms] ease-march [stroke-width:1.4]"
                      style={{
                        transform: `translate(${x}px, ${y}px)`,
                        transitionDelay: `${(index % 8) * 70}ms`,
                      }}
                    />
                  ))}
                </g>
                {!onEmptyPlate && (
                  <g
                    className="transition-transform duration-1000 ease-march"
                    style={{
                      transform: `translate(${mark[0]}px, ${mark[1]}px) scale(${1 / scale})`,
                    }}
                  >
                    <g className="animate-[xmark-spin_8s_linear_infinite] [filter:drop-shadow(0_0_2px_rgb(0_0_0/70%))]">
                      <circle
                        r={22}
                        className="fill-navy-deep/30 stroke-white [stroke-dasharray:5_4] [stroke-width:2]"
                      />
                      <path
                        d="M-12 -12 L12 12 M12 -12 L-12 12"
                        className="stroke-flag-red [stroke-linecap:round] [stroke-width:4]"
                      />
                    </g>
                  </g>
                )}
              </svg>
            </div>
          </div>
          {drill && (
            <span className="absolute left-3 top-3 bg-navy-deep/75 px-2.5 py-0.5 font-hand text-lg text-white">
              {t(SET_KEYS[set]!)}
            </span>
          )}
          <span className="absolute bottom-3 left-3 bg-navy-deep/75 px-2.5 py-0.5 text-[13px] tracking-widest text-white">
            {t(LENS_KEYS[lens])}
          </span>
          {audioSupported && (
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => setSoundEnabled(!sound)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-2 bg-navy-deep/75 px-2.5 py-1 text-[13px] text-white hover:bg-navy-deep"
            >
              <span
                aria-hidden="true"
                className={clsx(
                  'size-2 rounded-full',
                  sound ? 'animate-pulse bg-flag-red' : 'bg-white/45',
                )}
              />
              {t('sound')}
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-3">
          <div role="group" aria-label={t('lens')} className="flex flex-wrap gap-1.5">
            {(Object.keys(LENSES) as Lens[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={lens === key}
                onClick={() => {
                  setLens(key);
                  if (set !== 0) setSet(0);
                  play(LENS_CUES[key]);
                }}
                className={chip(lens === key)}
              >
                {t(LENS_KEYS[key])}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t('drill')} className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={drill}
              onClick={() => {
                setDrill(!drill);
                if (drill) setSet(0);
              }}
              className={chip(drill)}
            >
              {t('drill')}
            </button>
            {SETS.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-pressed={drill && set === index}
                aria-label={t(SET_KEYS[index]!)}
                onClick={() => {
                  setDrill(true);
                  if (index !== 0) setLens('all');
                  setSet(index);
                  play('step');
                }}
                className={chip(drill && set === index, true)}
              >
                {t(SET_KEYS[index]!)}
              </button>
            ))}
          </div>
        </div>
        <figcaption className="mt-2 text-xs text-muted">
          {drill ? t('drillCaption') : t('heroCaption')}
        </figcaption>
      </figure>
    </section>
  );
}
