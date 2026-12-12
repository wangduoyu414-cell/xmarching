'use client';

import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { play, setSoundEnabled, useSoundEnabled, useSoundSupported } from '@/lib/stadium-sound';
import type { HomeHero } from '@/lib/types';
import styles from './StandHero.module.css';

type Point = [x: number, y: number];
/** d 打击乐（朱红）、b 铜管（藤黄）、g 旗舞（石青）：圆点按声部着色 */
type Section = 'd' | 'b' | 'g';

/** 实景主图坐标系：public/art/scenes/x-field.webp（1600 × 893）缩到 900 × 502 */
const W = 900;
const H = 502;

const line = (from: Point, to: Point, count: number): Point[] =>
  Array.from({ length: count }, (_, i) => [
    Math.round(from[0] + ((to[0] - from[0]) * i) / (count - 1)),
    Math.round(from[1] + ((to[1] - from[1]) * i) / (count - 1)),
  ]);

/** 日场实景 X 队形的队员：交点是行进打击乐组，四条斜臂是铜管队列，四角外端是双色旗舞队员 */
const PERFORMERS: { at: Point; section: Section }[] = [
  ...[
    ...line([252, 184], [376, 232], 10),
    ...line([524, 232], [650, 184], 10),
    ...line([160, 360], [378, 282], 8),
    ...line([520, 282], [746, 368], 8),
  ].map((at) => ({ at, section: 'b' as const })),
  ...(
    [
      [450, 224],
      [412, 250],
      [451, 258],
      [486, 250],
    ] as Point[]
  ).map((at) => ({ at, section: 'd' as const })),
  ...(
    [
      [232, 188],
      [250, 178],
      [652, 178],
      [668, 188],
      [102, 385],
      [142, 352],
      [765, 352],
      [800, 392],
    ] as Point[]
  ).map((at) => ({ at, section: 'g' as const })),
];

/** SET 1 实景原位；SET 2 一笔圆（按透视压扁，右上留缺口）；SET 3 三排横队（远排窄、近排宽）。
 * 几何常数按内置实景主图的 900×502 参照系写，换图后按新图的宽高等比换算 */
function formations(s1: Point[], w: number, h: number): Point[][] {
  const kx = w / W;
  const ky = h / H;
  const count = s1.length;
  const [cx, cy, rx, ry, from, to] = [450 * kx, 278 * ky, 250 * kx, 105 * ky, -50, 280];
  const angle = ([x, y]: Point) => {
    const a = (Math.atan2((y - cy) / ry, (x - cx) / rx) * 180) / Math.PI;
    return (((a - from) % 360) + 360) % 360;
  };
  const s2: Point[] = new Array(count);
  s1.map((point, index) => [angle(point), index] as const)
    .sort((a, b) => a[0] - b[0])
    .forEach(([, index], k) => {
      const a = ((from + ((to - from) * k) / Math.max(1, count - 1)) * Math.PI) / 180;
      s2[index] = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    });
  const rows: [y: number, left: number, right: number][] = [
    [210 * ky, 250 * kx, 650 * kx],
    [280 * ky, 190 * kx, 710 * kx],
    [360 * ky, 130 * kx, 770 * kx],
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
}

const DOT: Record<Section, string> = { d: 'fill-zhu', b: 'fill-teng-deep', g: 'fill-qing' };

type LensSpot = { at: Point; scale: number; mark: Point };
type Lens = 'all' | 'drums' | 'brass' | 'guard';
const LENSES: Record<Lens, LensSpot> = {
  all: { at: [450, 251], scale: 1, mark: [451, 254] },
  drums: { at: [450, 252], scale: 2.35, mark: [451, 254] },
  brass: { at: [275, 320], scale: 2.15, mark: [270, 320] },
  guard: { at: [790, 365], scale: 2.15, mark: [800, 382] },
};

/** 一幅主画面：图、坐标系、队员、镜头。后台配置了就用后台的（FR-24），否则用内置的 X 队形插画 */
type Scene = {
  src: string;
  srcSet?: string;
  imageWidth: number;
  imageHeight: number;
  alt?: string;
  w: number;
  h: number;
  performers: { at: Point; section: Section }[];
  lenses: Record<Lens, LensSpot>;
  caption?: string;
};

const BUILT_IN: Scene = {
  src: '/art/scenes/x-field.webp',
  srcSet: '/art/scenes/x-field-800.webp 800w, /art/scenes/x-field.webp 1600w',
  imageWidth: 1600,
  imageHeight: 893,
  w: W,
  h: H,
  performers: PERFORMERS,
  lenses: LENSES,
};

function sceneOf(hero: HomeHero | null | undefined): Scene {
  if (!hero || !hero.performers.length) return BUILT_IN;
  const spot = (l: HomeHero['lenses']['all']): LensSpot => ({
    at: [l.x, l.y],
    scale: l.scale,
    mark: [l.markX, l.markY],
  });
  return {
    src: hero.image.url,
    imageWidth: hero.image.width ?? hero.width,
    imageHeight: hero.image.height ?? hero.height,
    alt: hero.image.alt || undefined,
    w: hero.width,
    h: hero.height,
    performers: hero.performers.map((p) => ({ at: [p.x, p.y] as Point, section: p.section })),
    lenses: {
      all: spot(hero.lenses.all),
      drums: spot(hero.lenses.drums),
      brass: spot(hero.lenses.brass),
      guard: spot(hero.lenses.guard),
    },
    caption: hero.caption || undefined,
  };
}
const LENS_KEYS = {
  all: 'lensAll',
  drums: 'lensDrums',
  brass: 'lensBrass',
  guard: 'lensGuard',
} as const;
const LENS_CUES = { all: 'full', drums: 'drums', brass: 'brass', guard: 'guard' } as const;
const SET_KEYS = ['set1', 'set2', 'set3'] as const;

/** 把镜头对准的点放到画面中央，且不露出插画以外的空白 */
function lensTransform(scene: Scene, lens: Lens): string {
  const { at, scale } = scene.lenses[lens];
  const floor = (1 - scale) * 100;
  const x = `clamp(${floor}%, calc(50% - ${(scale * at[0]) / scene.w} * 100%), 0%)`;
  const y = `clamp(${floor}%, calc(50% - ${(scale * at[1]) / scene.h} * 100%), 0%)`;
  return `translate(${x}, ${y}) scale(${scale})`;
}

/** 方形分段控件：外面一圈细线，选中项底部一道字标蓝粗线 */
const segmented = 'flex flex-wrap rounded-btn bg-card shadow-card max-sm:grow';
const segment = (active: boolean) =>
  clsx(
    'min-h-11 min-w-11 px-1 text-[13px] min-[360px]:px-2 min-[360px]:text-sm sm:px-3 transition-colors max-sm:grow [&+&]:border-l [&+&]:border-line',
    active
      ? 'bg-surface font-semibold text-navy shadow-[inset_0_-2px_0_var(--color-navy)]'
      : 'text-muted hover:text-navy',
  );

const badge =
  'absolute rounded-btn bg-white/95 px-2.5 py-0.5 text-[13px] font-semibold text-navy shadow-card';

/**
 * 首屏：左侧题名和队旗主按钮，右侧日场插画里的 X 队形，下面一条说明栏。镜头可切换（全队、鼓线、铜管、旗队，
 * X 准星跟过去，准星不自转）；打开“标出队员”后插画蒙一层白，圆点按声部着色，再走到一笔圆、三排横队；
 * “模拟音效”默认关闭。切换用方形分段控件，选中项底部一道字标蓝粗线。
 */
export function StandHero({ year, hero }: { year: number; hero?: HomeHero | null }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // 后台主图失效时一起换回内置图片和标定坐标，避免准星和队形错位。
  const scene = useMemo(
    () => sceneOf(hero?.image.url === failedImage ? null : hero),
    [hero, failedImage],
  );
  const sets = useMemo(
    () =>
      formations(
        scene.performers.map((p) => p.at),
        scene.w,
        scene.h,
      ),
    [scene],
  );
  /** 圆点和准星的大小按内置插画定，换了坐标系要跟着放大缩小 */
  const k = scene.w / W;
  const t = useTranslations('home');
  const locale = useLocale();
  const sound = useSoundEnabled();
  const audioSupported = useSoundSupported();
  const [chosenLens, setLens] = useState<Lens>('all');
  const [drill, setDrill] = useState(false);
  const [set, setSet] = useState(0);
  // 圆形和横排需要全景。保留用户选的实景镜头，退出演示或切回 X 队形时恢复。
  const moved = drill && set !== 0;
  const lens = moved ? 'all' : chosenLens;
  const { scale, mark } = scene.lenses[lens];
  const points = sets[drill ? set : 0]!;

  return (
    <section className="container-content grid items-center gap-8 pb-6 pt-8 md:pt-12 lg:grid-cols-[minmax(0,3.3fr)_minmax(0,6.7fr)] lg:gap-10">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {locale.startsWith('zh') && (
          <p
            lang="en"
            className="font-num text-sm font-semibold uppercase tracking-[0.18em] text-faint"
          >
            XMarching Arts International
          </p>
        )}
        <h1 className="mt-2 font-serif text-[2rem] font-black leading-tight text-navy md:text-[2.5rem] lg:text-[2.1rem] xl:text-[2.5rem]">
          <span lang="en" className="block">
            XMarching
          </span>
          {t('heroName')}
        </h1>
        {/* 分隔点跟在前一项后面，换行时行首不会出现孤立的“·” */}
        <p className="mt-4 flex flex-wrap gap-x-2 text-[15px] tracking-wider text-ink max-[360px]:gap-x-1 max-[360px]:text-[13px] max-[360px]:tracking-normal">
          {t('tagline')
            .split(' · ')
            .map((part, index, parts) => (
              <span key={part} className="max-w-full">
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
          <Link href="/season" className="btn btn-flag">
            {t('heroSeason', { year })}
            <span className="count-off max-[360px]:hidden" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          </Link>
          <Link href="/about" className="btn btn-ghost">
            {t('heroAbout')}
          </Link>
        </div>
      </div>

      <figure className="m-0 min-w-0">
        <div
          className={clsx(
            styles.frame,
            'relative overflow-hidden rounded-card bg-cream shadow-card [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]',
          )}
        >
          <div
            className="absolute inset-0 origin-top-left transition-transform duration-1000 ease-march"
            style={{ transform: lensTransform(scene, lens) }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 静态插画，镜头靠 CSS 变换缩放，不走图片优化 */}
            <img
              src={scene.src}
              srcSet={scene.srcSet}
              sizes="(min-width: 1024px) 67vw, 100vw"
              onError={scene === BUILT_IN ? undefined : () => setFailedImage(scene.src)}
              alt={scene.alt ?? t('heroAlt')}
              width={scene.imageWidth}
              height={scene.imageHeight}
              fetchPriority="high"
              className="size-full object-cover"
            />
            <div
              aria-hidden="true"
              className={clsx(
                'absolute inset-0 bg-white transition-opacity duration-500',
                !drill ? 'opacity-0' : moved ? 'opacity-85' : 'opacity-55',
              )}
            />
            <svg
              viewBox={`0 0 ${scene.w} ${scene.h}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute inset-0 size-full overflow-visible"
            >
              <g className={clsx('transition-opacity duration-500', !drill && 'opacity-0')}>
                {points.map(([x, y], index) => (
                  <circle
                    key={index}
                    r={5.5 * k}
                    className={clsx(
                      DOT[scene.performers[index]!.section],
                      'stroke-white transition-transform duration-[1200ms] ease-march [stroke-width:1.6]',
                    )}
                    style={{
                      transform: `translate(${x}px, ${y}px)`,
                      transitionDelay: `${(index % 8) * 70}ms`,
                    }}
                  />
                ))}
              </g>
              {!moved && (
                <g
                  className="transition-transform duration-1000 ease-march"
                  style={{
                    transform: `translate(${mark[0]}px, ${mark[1]}px) scale(${k / scale})`,
                  }}
                >
                  <g>
                    <circle
                      r={22}
                      className="fill-white/40 stroke-navy [stroke-dasharray:5_4] [stroke-width:2]"
                    />
                    <path
                      d="M-12 -12 L12 12 M12 -12 L-12 12"
                      className="stroke-zhu [stroke-linecap:round] [stroke-width:4]"
                    />
                  </g>
                </g>
              )}
            </svg>
          </div>
          {drill && (
            <span className={clsx(badge, 'left-3 top-3 font-num')}>{t(SET_KEYS[set]!)}</span>
          )}
          <span className={clsx(badge, 'bottom-3 left-3 tracking-widest')}>
            {t(LENS_KEYS[lens])}
          </span>
        </div>
        {/* 小屏给右下方 44px 的悬浮客服留出触控间距。 */}
        <div className="flex items-center justify-between gap-3 border-b border-line py-2 text-xs text-faint max-sm:mr-12">
          <span aria-live="polite" aria-atomic="true" className="sr-only">
            {[t(LENS_KEYS[lens]), drill && t(SET_KEYS[set]!)].filter(Boolean).join(' · ')}
          </span>
          {drill ? (
            <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-muted">
              {(['drums', 'brass', 'guard'] as const).map((key) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'size-2 shrink-0 rounded-full',
                      {
                        drums: 'bg-zhu',
                        brass: 'bg-teng-deep',
                        guard: 'bg-qing',
                      }[key],
                    )}
                  />
                  {t(LENS_KEYS[key])}
                </span>
              ))}
            </span>
          ) : (
            <span className="min-w-0 font-num tracking-wider [overflow-wrap:anywhere]">
              {scene.caption ?? t('heroPlate', { year })}
            </span>
          )}
          {audioSupported && (
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => setSoundEnabled(!sound)}
              className="-my-2 inline-flex min-h-11 shrink-0 items-center gap-2 hover:text-navy"
            >
              <span
                aria-hidden="true"
                className={clsx('size-2 rounded-full', sound ? 'bg-zhu' : 'bg-navy/30')}
              />
              {t('sound')}
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-3 max-sm:mr-12">
          <div role="group" aria-label={t('lens')} className={segmented}>
            {(Object.keys(scene.lenses) as Lens[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={lens === key}
                onClick={() => {
                  setLens(key);
                  if (set !== 0) setSet(0);
                  play(LENS_CUES[key]);
                }}
                className={segment(lens === key)}
              >
                {t(LENS_KEYS[key])}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 max-sm:grow">
            <button
              type="button"
              aria-pressed={drill}
              onClick={() => {
                setDrill(!drill);
                if (drill) setSet(0);
              }}
              className={clsx(
                'min-h-11 rounded-btn px-1 text-[13px] min-[360px]:px-2 min-[360px]:text-sm sm:px-3 shadow-card transition-colors',
                drill ? 'bg-navy font-semibold text-white' : 'bg-card text-ink hover:text-navy',
              )}
            >
              {t('drill')}
            </button>
            <div role="group" aria-label={t('drill')} className={segmented}>
              {sets.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  aria-pressed={drill && set === index}
                  aria-label={t(SET_KEYS[index]!)}
                  onClick={() => {
                    setDrill(true);
                    setSet(index);
                    play('step');
                  }}
                  className={segment(drill && set === index)}
                >
                  {t(SET_KEYS[index]!)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <figcaption className="mt-2 text-xs text-muted max-sm:mr-12">
          {drill ? t('drillCaption') : t('heroCaption')}
        </figcaption>
      </figure>
    </section>
  );
}
