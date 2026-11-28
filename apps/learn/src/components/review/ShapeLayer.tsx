import { parseShape, type Shape } from '@/lib/shapes';

/**
 * 把标注叠在视频上：画布是 1000×1000 的千分比坐标，拉伸到视频画面的实际大小。
 * 藤黄描边加一道深色外描，在草场绿、白衣服上都看得清。
 */
export function ShapeLayer({
  shapes,
  aspect = 16 / 9,
}: {
  shapes: (string | Shape)[];
  /** 画面宽高比：半径按宽度的千分比记，竖向要乘回来，圆才是圆的 */
  aspect?: number;
}) {
  const parsed = shapes
    .map((s) => (typeof s === 'string' ? parseShape(s) : s))
    .filter((s): s is Shape => s !== null);
  if (!parsed.length) return null;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <marker
          id="review-arrow"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="4"
          markerHeight="4"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill="var(--color-teng)" />
        </marker>
      </defs>
      {[true, false].map((outline) => (
        <g
          key={String(outline)}
          fill="none"
          stroke={outline ? 'rgb(18 43 69 / 70%)' : 'var(--color-teng)'}
          strokeWidth={outline ? 9 : 5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        >
          {parsed.map((shape, i) => (
            <ShapePath key={i} shape={shape} arrow={!outline} aspect={aspect} />
          ))}
        </g>
      ))}
    </svg>
  );
}

function ShapePath({ shape, arrow, aspect }: { shape: Shape; arrow: boolean; aspect: number }) {
  switch (shape.kind) {
    case 'circle':
      return <ellipse cx={shape.x} cy={shape.y} rx={shape.r} ry={shape.r * aspect} />;
    case 'arrow':
    case 'line':
      return (
        <line
          x1={shape.x1}
          y1={shape.y1}
          x2={shape.x2}
          y2={shape.y2}
          markerEnd={shape.kind === 'arrow' && arrow ? 'url(#review-arrow)' : undefined}
        />
      );
    case 'path':
      return <polyline points={shape.points.map(([x, y]) => `${x},${y}`).join(' ')} />;
  }
}
