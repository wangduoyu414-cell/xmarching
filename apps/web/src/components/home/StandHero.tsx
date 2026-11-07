'use client';

import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { play, setSoundEnabled, useSoundEnabled } from '@/lib/stadium-sound';
import { Logo } from '../ui/Logo';

type Point = [x: number, y: number];

/**
 * 首页队形图（素材库“首页/背景图”）里识别出的 63 名队员位置，坐标按 900×505。
 * 由 docs/04 演示时的脚本从照片中找出白色羽饰和胸前绶带得到，用来叠“队形示意”。
 */
const PERFORMERS: Point[] = [
  [618, 136],
  [236, 137],
  [511, 139],
  [246, 141],
  [607, 142],
  [391, 144],
  [670, 145],
  [494, 148],
  [585, 149],
  [268, 151],
  [408, 152],
  [562, 158],
  [596, 159],
  [423, 160],
  [468, 161],
  [548, 163],
  [346, 164],
  [447, 167],
  [375, 172],
  [728, 174],
  [515, 177],
  [391, 184],
  [493, 184],
  [408, 190],
  [479, 191],
  [408, 220],
  [428, 225],
  [522, 230],
  [383, 240],
  [331, 247],
  [358, 249],
  [545, 253],
  [602, 264],
  [570, 266],
  [304, 272],
  [272, 283],
  [323, 291],
  [538, 292],
  [634, 296],
  [241, 298],
  [487, 307],
  [411, 308],
  [206, 313],
  [303, 313],
  [716, 326],
  [273, 328],
  [165, 329],
  [358, 330],
  [395, 330],
  [630, 337],
  [243, 344],
  [500, 346],
  [527, 347],
  [762, 347],
  [123, 348],
  [664, 349],
  [558, 350],
  [326, 352],
  [75, 368],
  [362, 373],
  [396, 391],
  [497, 393],
  [753, 393],
];

/** SET 1 照片原位；SET 2 一笔圆（按透视压扁，右上留缺口）；SET 3 三排横队。后两个是示意 */
const SETS: Point[][] = (() => {
  const count = PERFORMERS.length;
  const s1 = PERFORMERS.map(([x, y]): Point => [x, y + 3]);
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
  const perRow = Math.ceil(count / rows.length);
  const byDepth = s1.map(([x, y], index) => [y, x, index] as const).sort((a, b) => a[0] - b[0]);
  const s3: Point[] = new Array(count);
  rows.forEach(([y, left, right], row) => {
    const group = byDepth.slice(row * perRow, (row + 1) * perRow).sort((a, b) => a[1] - b[1]);
    group.forEach(([, , index], k) => {
      s3[index] = [left + ((right - left) * k) / Math.max(1, group.length - 1), y];
    });
  });
  return [s1, s2, s3];
})();

const LENSES = {
  all: { at: [450, 252], scale: 1, mark: [447, 213] },
  drums: { at: [445, 255], scale: 2.3, mark: [446, 214] },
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
  const clamp = (value: number) => Math.min(0, Math.max((1 - scale) * 100, value));
  const x = clamp((0.5 - (scale * at[0]) / 900) * 100);
  const y = clamp((0.5 - (scale * at[1]) / 505) * 100);
  return `translate(${x}%, ${y}%) scale(${scale})`;
}

const chip = (active: boolean, red = false) =>
  clsx(
    'border px-3 py-1 text-[13px] transition-colors',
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
  const [lens, setLens] = useState<Lens>('all');
  const [drill, setDrill] = useState(false);
  const [set, setSet] = useState(0);
  const { scale, mark } = LENSES[lens];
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
        <p className="mt-9 hidden items-center gap-3 font-serif text-sm font-bold text-brass-dark lg:flex">
          <Logo className="h-8" />
          <svg viewBox="0 0 46 22" aria-hidden="true" className="h-[22px] w-[46px] shrink-0">
            <path d="M2 14 C14 2 30 2 42 11" fill="none" stroke="currentColor" strokeWidth={1.6} />
            <path d="M36 6 L43 11 L35 14" fill="none" stroke="currentColor" strokeWidth={1.6} />
          </svg>
          {t('xNote')}
        </p>
      </div>

      <figure className="m-0">
        <div className="relative aspect-[900/505] overflow-hidden bg-navy-deep [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]">
          <div
            className="absolute inset-0 origin-top-left transition-transform duration-1000 ease-march"
            style={{ transform: lensTransform(lens) }}
          >
            <picture>
              <source media="(max-width: 767px)" srcSet="/brand/hero-formation-960.jpg" />
              <img
                src="/brand/hero-formation.jpg"
                alt={t('heroAlt')}
                width={1800}
                height={1011}
                fetchPriority="high"
                className={clsx(
                  'size-full object-cover transition-[filter] duration-500',
                  drill && 'brightness-50 saturate-[.7]',
                )}
              />
            </picture>
            <svg
              viewBox="0 0 900 505"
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
              <g
                className="transition-transform duration-1000 ease-march"
                style={{ transform: `translate(${mark[0]}px, ${mark[1]}px) scale(${1 / scale})` }}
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
            </svg>
          </div>
          {drill && (
            <span className="absolute left-3 top-3 bg-navy-deep/75 px-2.5 py-0.5 font-hand text-lg text-white">
              SET {set + 1} · {t(SET_KEYS[set]!)}
            </span>
          )}
          <span className="absolute bottom-3 left-3 bg-navy-deep/75 px-2.5 py-0.5 text-[13px] tracking-widest text-white">
            {t(LENS_KEYS[lens])}
          </span>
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
                aria-label={`SET ${index + 1} · ${t(SET_KEYS[index]!)}`}
                onClick={() => {
                  setDrill(true);
                  setSet(index);
                  play('step');
                }}
                className={chip(drill && set === index, true)}
              >
                SET {index + 1}
              </button>
            ))}
          </div>
        </div>
        {drill && <figcaption className="mt-2 text-xs text-muted">{t('drillCaption')}</figcaption>}
      </figure>
    </section>
  );
}
