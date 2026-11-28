import { parseShape, type Shape } from '@/lib/shapes';

/**
 * 把标注叠在视频上：画布是 1000×1000 的千分比坐标，拉伸到视频画面的实际大小。
 * 藤黄描边加一道深色外描，在草场绿、白衣服上都看得清。
 * 画布横竖拉伸的比例不同，所以每个图形都用不随缩放变粗变细的线（non-scaling-stroke 不会继承，要逐个写），
 * 箭头也自己画，不用会跟着拉伸变形的 marker。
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
      {[true, false].map((outline) => (
        <g
          key={String(outline)}
          fill="none"
          stroke={outline ? 'rgb(18 43 69 / 70%)' : 'var(--color-teng)'}
          strokeWidth={outline ? 7 : 3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {parsed.map((shape, i) => (
            <ShapePath key={i} shape={shape} aspect={aspect} />
          ))}
        </g>
      ))}
    </svg>
  );
}

const crisp = { vectorEffect: 'non-scaling-stroke' } as const;

function ShapePath({ shape, aspect }: { shape: Shape; aspect: number }) {
  switch (shape.kind) {
    case 'circle':
      return <ellipse {...crisp} cx={shape.x} cy={shape.y} rx={shape.r} ry={shape.r * aspect} />;
    case 'line':
      return <line {...crisp} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />;
    case 'arrow':
      return (
        <>
          <line {...crisp} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />
          <polyline {...crisp} points={arrowHead(shape, aspect)} />
        </>
      );
    case 'path':
      return <polyline {...crisp} points={shape.points.map(([x, y]) => `${x},${y}`).join(' ')} />;
  }
}

/** 箭头的两翼：先换到横竖等比的坐标里算角度，再换回千分比坐标 */
function arrowHead(
  shape: { x1: number; y1: number; x2: number; y2: number },
  aspect: number,
): string {
  const length = 32;
  const spread = 0.5;
  const angle = Math.atan2((shape.y2 - shape.y1) / aspect, shape.x2 - shape.x1);
  const wing = (side: number) => {
    const a = angle + Math.PI - side * spread;
    return `${shape.x2 + Math.cos(a) * length},${shape.y2 + Math.sin(a) * length * aspect}`;
  };
  return `${wing(1)} ${shape.x2},${shape.y2} ${wing(-1)}`;
}
