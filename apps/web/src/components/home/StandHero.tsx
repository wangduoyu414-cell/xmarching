'use client';

import { clsx } from 'clsx';
import { websiteReader } from '@/i18n/website-reader';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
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

const DOT: Record<Section, string> = { d: 'fill-accent-dark', b: 'fill-teng', g: 'fill-qing' };
const SECTIONS = { d: 'drums', b: 'brass', g: 'guard' } as const;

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
function lensTransform(scene: Scene, { at, scale }: LensSpot): string {
  const floor = (1 - scale) * 100;
  const x = `clamp(${floor}%, calc(50% - ${(scale * at[0]) / scene.w} * 100%), 0%)`;
  const y = `clamp(${floor}%, calc(50% - ${(scale * at[1]) / scene.h} * 100%), 0%)`;
  return `translate(${x}, ${y}) scale(${scale})`;
}

const segmented = 'flex flex-wrap max-sm:grow';
const badge = 'stand-label absolute px-2.5 py-1 text-[13px] font-semibold';

/** 与示意图一致的 X、一笔圆、三排横队，始终保留可读的队形名。 */
function SetIcon({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 20 20" width={18} height={18} aria-hidden="true" className="stand-set">
      <path
        d={['M3 3l14 14M3 17L17 3', 'M15 4a7.5 7.5 0 1 0 2 8', 'M2 5h16M2 10h16M2 15h16'][index]}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeDasharray="0.1 3.9"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/**
 * 首屏：左侧题名和队旗主按钮，右侧日场插画里的 X 队形，下面一条说明栏。镜头可切换（全队、鼓线、铜管、旗队，
 * X 准星跟过去，准星不自转）；打开“标出队员”后插画蒙一层白，圆点按声部着色，再走到一笔圆、三排横队；
 * “模拟音效”默认关闭。切换用方形分段控件，选中项底部一道字标蓝粗线。
 */
export function StandHero({
  year,
  hero,
  children,
}: {
  year: number;
  hero?: HomeHero | null;
  children?: ReactNode;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // 后台主图失效时一起换回内置图片和标定坐标，避免准星和队形错位。
  const scene = useMemo(
    () => sceneOf(hero?.image.url === failedImage ? null : hero),
    [hero, failedImage],
  );
  const { raw, text } = websiteReader(useTranslations());
  const [failedBackground, setFailedBackground] = useState<string>();
  const background = raw('image.home.defaultScene.src');
  const customDefault = scene === BUILT_IN && background && background !== failedBackground;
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
  const [camera, setCamera] = useState<{ lens: Lens; point?: number }>({ lens: 'all' });
  const [drill, setDrill] = useState(false);
  const [set, setSet] = useState(0);
  const [section, setSection] = useState<Lens>('all');
  const plate = useRef<HTMLElement>(null);
  // 示意图始终使用全场坐标，声部与变阵互不重置，离开时恢复上次实景取景点。
  const selected = drill ? section : camera.lens;
  const spot = scene.lenses[drill ? 'all' : camera.lens];
  const at = !drill && camera.point !== undefined ? scene.performers[camera.point]?.at : undefined;
  const view = at ? { ...spot, at, mark: at } : spot;
  const { scale, mark } = view;
  const points = sets[drill ? set : 0]!;

  function keepStageVisible() {
    const figure = plate.current;
    if (!figure || !window.matchMedia('(orientation: landscape) and (max-height: 35rem)').matches)
      return;
    const top = figure.getBoundingClientRect().top;
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    if (top < header) figure.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  function select(key: Lens, point?: number) {
    keepStageVisible();
    if (drill) setSection(key);
    else setCamera({ lens: key, point });
    play(LENS_CUES[key]);
  }

  // 按渲染中的实际画幅找最近队员。空场地不触发，缩放过程中仍按当前坐标命中。
  function closeUp(event: MouseEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    let best = 22;
    let hit = -1;
    scene.performers.forEach(({ at: [x, y] }, index) => {
      const distance = Math.hypot(
        event.clientX - bounds.left - (x / scene.w) * bounds.width,
        event.clientY - bounds.top - (y / scene.h) * bounds.height,
      );
      if (distance < best) {
        best = distance;
        hit = index;
      }
    });
    if (hit >= 0) select(SECTIONS[scene.performers[hit]!.section], hit);
  }

  function stepCamera(key: Lens, direction: number) {
    const indices = scene.performers.flatMap((performer, index) =>
      SECTIONS[performer.section] === key ? [index] : [],
    );
    if (!indices.length) return;
    const current = indices.indexOf(camera.point ?? -1);
    const start = current < 0 && direction < 0 ? 0 : current;
    select(key, indices[(start + direction + indices.length) % indices.length]);
  }

  return (
    <section className="match-stand">
      <div className="container-content stand-spread grid items-center gap-8 lg:grid-cols-[minmax(0,3.3fr)_minmax(0,6.7fr)] lg:gap-10">
        <div className="stand-copy min-w-0 [overflow-wrap:anywhere]">
          <div className="stand-mast">
            <span className="march-flags" aria-hidden="true" />
            {locale.startsWith('zh') && (
              <p lang="en" className="font-num font-semibold uppercase">
                {text('home.brandLine', 'XMarching Arts International')}
              </p>
            )}
          </div>
          <h1 className="font-display font-bold">
            <span lang="en" className="block">
              {text('home.brandName', 'XMarching')}
            </span>
            {t('heroName')}
          </h1>
          {/* 分隔点跟在前一项后面，换行时行首不会出现孤立的“·” */}
          <p className="stand-tagline flex flex-wrap gap-x-2 text-[15px] tracking-wider max-[360px]:gap-x-1 max-[360px]:text-[13px] max-[360px]:tracking-normal">
            {t('tagline')
              .split(' · ')
              .map((part, index, parts) => (
                <span key={index} className="max-w-full">
                  {part}
                  {index < parts.length - 1 && (
                    <span aria-hidden="true" className="ml-2 text-teng">
                      ·
                    </span>
                  )}
                </span>
              ))}
          </p>
          <div className="stand-actions flex flex-wrap gap-3">
            <Link href="/season" className="btn btn-flag">
              {t('heroSeason', { year })}
              <span className="count-off max-[360px]:hidden" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </Link>
            <Link href="/about" className="btn btn-light">
              {t('heroAbout')}
            </Link>
          </div>
          {children}
        </div>

        <figure ref={plate} className="stand-plate m-0 min-w-0">
          <div
            className={clsx(styles.frame, 'stand-photo relative overflow-hidden bg-cream')}
            style={{ aspectRatio: `${scene.imageWidth} / ${scene.imageHeight}` }}
          >
            <div
              className="absolute inset-0 origin-top-left transition-transform duration-700 ease-march"
              style={{ transform: lensTransform(scene, view) }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 静态插画，镜头靠 CSS 变换缩放，不走图片优化 */}
              <img
                src={customDefault ? background : scene.src}
                srcSet={customDefault ? undefined : scene.srcSet}
                sizes="(min-width: 75rem) 46.6rem, (min-width: 64rem) calc(67vw - 3.7rem), (min-width: 44rem) and (max-height: 35rem) and (orientation: landscape) calc(63vw - 2rem), (min-width: 48rem) calc(100vw - 3rem), calc(100vw - 2rem)"
                onError={
                  scene === BUILT_IN
                    ? customDefault
                      ? () => setFailedBackground(background)
                      : undefined
                    : () => {
                        setCamera({ lens: 'all' });
                        setFailedImage(scene.src);
                      }
                }
                alt={
                  (customDefault && raw('image.home.defaultScene.alt')) ||
                  (scene.alt ?? t('heroAlt'))
                }
                width={scene.imageWidth}
                height={scene.imageHeight}
                fetchPriority="high"
                className="size-full object-cover"
              />
              <div
                aria-hidden="true"
                className={clsx(
                  'absolute inset-0 bg-white transition-opacity duration-500',
                  !drill ? 'opacity-0' : set === 0 ? 'opacity-50' : 'opacity-65',
                )}
              />
              <svg
                viewBox={`0 0 ${scene.w} ${scene.h}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                onClick={drill ? undefined : closeUp}
                className="absolute inset-0 size-full overflow-visible"
              >
                <g
                  className={clsx(
                    'pointer-events-none transition-opacity duration-300',
                    !drill && 'opacity-0',
                  )}
                >
                  {points.map(([x, y], index) => {
                    const part = scene.performers[index]!.section;
                    const highlighted = SECTIONS[part] === section;
                    const dim = section !== 'all' && !highlighted;
                    return (
                      <circle
                        key={index}
                        r={(highlighted ? 8.5 : dim ? 5.5 : 7.2) * k}
                        className={clsx(
                          DOT[part],
                          'stroke-white transition-transform duration-700 ease-march',
                          dim ? 'opacity-55' : styles.marker,
                        )}
                        strokeWidth={(highlighted ? 2.5 : 1.6) * k}
                        style={{
                          transform: `translate(${x}px, ${y}px)`,
                          transitionDelay: drill ? `${(index % 8) * 32}ms` : '0ms',
                        }}
                      />
                    );
                  })}
                </g>
                {!drill && (
                  <path
                    d={points.map(([x, y]) => `M${x} ${y}h0.01`).join('')}
                    stroke="transparent"
                    strokeWidth={44}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="cursor-zoom-in"
                  />
                )}
                {!drill && (
                  <g
                    className="pointer-events-none transition-transform duration-700 ease-march"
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
              {t(LENS_KEYS[selected])}
            </span>
          </div>
          {/* 小屏给右下方 44px 的悬浮客服留出触控间距。 */}
          <div className="stand-meta flex items-center justify-between gap-3 border-b py-2 text-xs max-sm:mr-12">
            <span aria-live="polite" aria-atomic="true" className="sr-only">
              {[t(LENS_KEYS[selected]), drill && t(SET_KEYS[set]!)].filter(Boolean).join(' · ')}
            </span>
            {drill ? (
              <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
                {(['drums', 'brass', 'guard'] as const).map((key) => (
                  <span key={key} className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={clsx(
                        'size-2 shrink-0 rounded-full',
                        {
                          drums: 'bg-accent-dark',
                          brass: 'bg-teng ring-1 ring-brass-dark/60',
                          guard: 'bg-qing',
                        }[key],
                      )}
                    />
                    {t(LENS_KEYS[key])}
                  </span>
                ))}
              </span>
            ) : (
              <span className="min-w-0 text-balance break-keep font-num tracking-wide [overflow-wrap:anywhere]">
                {scene.caption ?? t('heroPlate', { year })}
              </span>
            )}
            {audioSupported && (
              <button
                type="button"
                aria-pressed={sound}
                onClick={() => setSoundEnabled(!sound)}
                className="stand-sound -my-2 inline-flex min-h-11 shrink-0 items-center gap-2"
              >
                <span aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                {t('sound')}
              </button>
            )}
          </div>
          <div className="stand-controls mt-3 flex flex-wrap justify-between gap-3 max-sm:mr-12">
            <div role="group" aria-label={t(drill ? 'section' : 'lens')} className={segmented}>
              {(Object.keys(scene.lenses) as Lens[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected === key}
                  aria-keyshortcuts={!drill && key !== 'all' ? 'ArrowLeft ArrowRight' : undefined}
                  onClick={() => select(key)}
                  onKeyDown={(event) => {
                    if (drill || key === 'all' || !['ArrowLeft', 'ArrowRight'].includes(event.key))
                      return;
                    event.preventDefault();
                    stepCamera(key, event.key === 'ArrowLeft' ? -1 : 1);
                  }}
                  className="stand-lens"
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
                  keepStageVisible();
                  if (!drill) setSection(camera.lens);
                  setDrill(!drill);
                }}
                className="stand-drill"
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
                      keepStageVisible();
                      if (!drill) setSection(camera.lens);
                      setDrill(true);
                      setSet(index);
                      play('step');
                    }}
                  >
                    <SetIcon index={index} />
                    {t(SET_KEYS[index]!)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <figcaption className="mt-2 text-xs max-sm:mr-12">
            {drill ? t('drillCaption') : t('heroCaption')}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
