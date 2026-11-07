import { clsx } from 'clsx';
import { Link } from '@/i18n/navigation';
import type { ExpertDistribution } from '@/lib/types';
import { WORLD_COLS, WORLD_ROWS, WORLD_STEP, WORLD_TOP } from './world-land';

const CELL = 10;
const WIDTH = WORLD_COLS * CELL;
const HEIGHT = WORLD_ROWS.length * CELL;

/** 陆地点（等距圆柱投影）：每个十六进制位是一个 3°×3° 的格子 */
const LAND: [number, number][] = WORLD_ROWS.flatMap((hex, row) =>
  [...hex].flatMap((digit, index) => {
    const value = parseInt(digit, 16);
    return [8, 4, 2, 1].flatMap((bit, offset): [number, number][] =>
      value & bit ? [[(index * 4 + offset) * CELL + CELL / 2, row * CELL + CELL / 2]] : [],
    );
  }),
);

/** 经纬度换算成地图上的百分比位置（与陆地点同一投影） */
function position(lat: number, lng: number) {
  const x = ((lng + 180) / WORLD_STEP) * CELL;
  const y = ((WORLD_TOP - lat) / WORLD_STEP) * CELL + CELL / 2;
  return {
    left: `${(Math.min(Math.max(x, 0), WIDTH) / WIDTH) * 100}%`,
    top: `${(Math.min(Math.max(y, 0), HEIGHT) / HEIGHT) * 100}%`,
  };
}

/**
 * 名人堂世界分布：点阵世界地图（不画国界），名人所在城市或国家的点亮起并轻轻跳动；
 * 移入或用键盘聚焦一个点时列出这里的名人（思维导图 #6“最下方世界地图”，docs/04 §5.5）。
 */
export function WorldMap({ points }: { points: ExpertDistribution['points'] }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className="block w-full">
        {LAND.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={2.7} className="fill-navy/25" />
        ))}
      </svg>
      <ul>
        {points.map((point) => {
          const place = [point.country.name, point.city].filter(Boolean).join(' · ');
          const at = position(point.lat, point.lng);
          // 名单浮层：靠左的点向右展开，靠右的点向左展开，免得在窄屏上撑出页面
          const x = parseFloat(at.left);
          return (
            <li
              key={`${point.country.code}-${point.city}-${point.lat}`}
              className="group absolute z-0 -translate-x-1/2 -translate-y-1/2 hover:z-10 focus-within:z-10"
              style={at}
            >
              <button
                type="button"
                aria-label={`${place}：${point.experts.map((expert) => expert.name).join('、')}`}
                className="relative grid size-7 place-items-center"
              >
                <span className="absolute inset-1 animate-ping rounded-full bg-accent/35" />
                <span className="relative size-3 rounded-full bg-accent ring-2 ring-paper" />
                {point.count > 1 && (
                  <span className="absolute -right-2 -top-1.5 font-num text-[11px] text-accent">
                    {point.count}
                  </span>
                )}
              </button>
              {/* 外层留出透明的下边距，鼠标从点移到名单上时不会断开 */}
              <div
                className={clsx(
                  'invisible absolute bottom-full w-max max-w-56 pb-1.5 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100',
                  x < 30 ? 'left-0' : x > 70 ? 'right-0' : 'left-1/2 -translate-x-1/2',
                )}
              >
                <div className="border border-line bg-card p-3 text-left text-sm shadow-card">
                  <p className="font-semibold text-navy">{place}</p>
                  <ul className="mt-1 space-y-0.5">
                    {point.experts.map((expert) => (
                      <li key={expert.id}>
                        <Link href={`/experts/${expert.id}`} className="text-ink hover:text-accent">
                          {expert.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
