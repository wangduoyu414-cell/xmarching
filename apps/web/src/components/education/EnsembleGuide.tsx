import { useTranslations } from 'next-intl';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

type Kind =
  | 'wind'
  | 'percussion'
  | 'guard'
  | 'fife'
  | 'bugle'
  | 'parade'
  | 'snare'
  | 'tenor'
  | 'flag'
  | 'mace';

const BRASS = '#b48a45';
const NAVY = '#1a3a5c';
const FLAGS = ['#d6402e', '#f2b437', '#2457a6', '#2e8b5a'];

const circle = (x: number, y: number, key: string, r = 4.2) => (
  <circle key={key} cx={x} cy={y} r={r} fill={BRASS} stroke="#8c6a2f" strokeWidth={1} />
);
const square = (x: number, y: number, key: string, s = 7.5) => (
  <rect key={key} x={x - s / 2} y={y - s / 2} width={s} height={s} fill={NAVY} />
);
const pennant = (x: number, y: number, key: string, color: string) => (
  <path key={key} d={`M${x - 4} ${y - 5} L${x + 6} ${y} L${x - 4} ${y + 5} Z`} fill={color} />
);
const grid = (cols: number, rows: number, x0: number, y0: number, gap: number) =>
  Array.from({ length: cols * rows }, (_, i) => [
    x0 + (i % cols) * gap,
    y0 + Math.floor(i / cols) * gap,
  ]);

/**
 * 用行进图谱的符号画出每个项目的小队形：圆是管乐、方块是打击、三角旗是旗队（同首页“队形点阵”的图例）。
 * 可使用已授权的声部插画替换示意图。
 */
function Pictogram({ kind }: { kind: Kind }) {
  const shapes = (() => {
    switch (kind) {
      case 'wind':
        return grid(4, 3, 14, 18, 12).map(([x, y], i) => circle(x!, y!, `c${i}`));
      case 'percussion':
        return [
          ...grid(5, 1, 10, 20, 11).map(([x, y], i) => square(x!, y!, `a${i}`)),
          ...grid(4, 1, 15, 36, 11).map(([x, y], i) => square(x!, y!, `b${i}`)),
        ];
      case 'guard':
        return [0, 1, 2, 3, 4].map((i) => {
          const a = Math.PI * (0.15 + (i * 0.7) / 4);
          return pennant(32 - Math.cos(a) * 20, 40 - Math.sin(a) * 20, `p${i}`, FLAGS[i % 4]!);
        });
      case 'fife':
        return [
          ...grid(4, 1, 14, 16, 12).map(([x, y], i) => circle(x!, y!, `c${i}`, 3.4)),
          ...grid(4, 1, 14, 34, 12).map(([x, y], i) => square(x!, y!, `s${i}`)),
        ];
      case 'bugle':
        return [
          ...grid(4, 2, 14, 14, 12).map(([x, y], i) => circle(x!, y!, `c${i}`)),
          ...grid(4, 1, 14, 42, 12).map(([x, y], i) => square(x!, y!, `s${i}`)),
        ];
      case 'parade':
        return [
          pennant(32, 8, 'lead', FLAGS[0]!),
          ...grid(2, 4, 26, 20, 12).map(([x, y], i) =>
            i < 4 ? circle(x!, y!, `c${i}`) : square(x!, y!, `s${i}`),
          ),
        ];
      case 'snare':
        return [
          square(32, 34, 's', 14),
          <path
            key="sticks"
            d="M20 14 L30 26 M44 14 L34 26"
            stroke={NAVY}
            strokeWidth={2.4}
            strokeLinecap="round"
          />,
        ];
      case 'tenor':
        return [
          <circle key="a" cx={22} cy={30} r={8} fill="none" stroke={NAVY} strokeWidth={3} />,
          <circle key="b" cx={38} cy={26} r={7} fill="none" stroke={NAVY} strokeWidth={3} />,
          <circle key="c" cx={50} cy={34} r={5.5} fill="none" stroke={NAVY} strokeWidth={3} />,
          <circle key="d" cx={34} cy={44} r={5} fill="none" stroke={NAVY} strokeWidth={3} />,
        ];
      case 'flag':
        return [
          <path
            key="pole"
            d="M22 8 L22 56"
            stroke={NAVY}
            strokeWidth={2.4}
            strokeLinecap="round"
          />,
          <path
            key="silk"
            d="M23 9 C34 4 40 16 52 10 L52 32 C40 38 34 26 23 31 Z"
            fill={FLAGS[0]}
          />,
        ];
      case 'mace':
        return [
          <path
            key="staff"
            d="M18 52 L44 14"
            stroke={NAVY}
            strokeWidth={3}
            strokeLinecap="round"
          />,
          circle(46, 11, 'head', 6),
          circle(17, 54, 'tip', 2.6),
        ];
    }
  })();
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="size-16 shrink-0">
      {shapes}
    </svg>
  );
}

const BANDS: Kind[] = ['wind', 'percussion', 'guard', 'fife', 'bugle', 'parade'];
const SOLOS: Kind[] = ['snare', 'tenor', 'flag', 'mace'];

/**
 * 声部图鉴：章程设的团体项目（6 类）和个人项目（4 项），名称按章程原文。
 */
export function EnsembleGuide() {
  const t = useTranslations('education');
  const group = (title: string, kinds: Kind[]) => (
    <div>
      <h3 className="mb-4 font-serif text-lg font-bold text-navy">{title}</h3>
      <Reveal as="ul" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kinds.map((kind) => (
          <li
            key={kind}
            className="group flex flex-col items-center gap-3 card px-3 py-5 text-center transition-shadow hover:shadow-lift"
          >
            <span className="transition-transform duration-300 ease-march group-hover:-translate-y-1">
              <Pictogram kind={kind} />
            </span>
            <span className="font-serif font-bold leading-snug text-navy">
              {t(`ensembles.${kind}`)}
            </span>
          </li>
        ))}
      </Reveal>
    </div>
  );
  return (
    <section className="container-content py-12 md:py-16">
      <SectionTitle
        title={t('guideTitle')}
        captionSlot="education.ensembles_and_events"
        en="Ensembles and events"
      />
      <p className="-mt-4 mb-8 text-sm text-muted">{t('guideSource')}</p>
      <div className="space-y-10">
        {group(t('bandGroup'), BANDS)}
        {group(t('soloGroup'), SOLOS)}
      </div>
      <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
        <span className="flex items-center gap-2">
          <svg viewBox="-6 -6 12 12" aria-hidden="true" className="size-3.5">
            <circle r={4.5} fill={BRASS} />
          </svg>
          {t('legendBrass')}
        </span>
        <span className="flex items-center gap-2">
          <svg viewBox="-6 -6 12 12" aria-hidden="true" className="size-3.5">
            <rect x={-4} y={-4} width={8} height={8} fill={NAVY} />
          </svg>
          {t('legendBattery')}
        </span>
        <span className="flex items-center gap-2">
          <svg viewBox="-6 -6 12 12" aria-hidden="true" className="size-3.5">
            <path d="M-4 -5 L6 0 L-4 5 Z" fill={FLAGS[0]} />
          </svg>
          {t('legendGuard')}
        </span>
      </p>
    </section>
  );
}
