/**
 * 按拍点评的标注（WP2.11“老师逐拍点评：标注”）。后端把每个标注当一段不超过 200 字的文字存（anchor.shapes），
 * 格式由学堂自己定：坐标按画面宽高的千分比，和视频实际大小无关，学生端换任何屏幕都能对位。
 *
 *   circle x y r          圈出一个人或一个部位
 *   arrow x1 y1 x2 y2     指方向（该往哪走、手臂该到哪）
 *   line x1 y1 x2 y2      对齐线（队列、肩线）
 *   path x1 y1 x2 y2 …    随手画，最多 24 个点
 */
export type Shape =
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'arrow' | 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'path'; points: [number, number][] };

const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)));

export function parseShape(text: string): Shape | null {
  const [kind, ...rest] = text.trim().split(/\s+/);
  const n = rest.map(Number);
  if (n.some((v) => !Number.isFinite(v))) return null;
  if (kind === 'circle' && n.length === 3) return { kind, x: n[0], y: n[1], r: n[2] };
  if ((kind === 'arrow' || kind === 'line') && n.length === 4)
    return { kind, x1: n[0], y1: n[1], x2: n[2], y2: n[3] };
  if (kind === 'path' && n.length >= 4 && n.length % 2 === 0)
    return {
      kind,
      points: Array.from(
        { length: n.length / 2 },
        (_, i) => [n[i * 2], n[i * 2 + 1]] as [number, number],
      ),
    };
  return null;
}

export function formatShape(shape: Shape): string {
  switch (shape.kind) {
    case 'circle':
      return `circle ${clamp(shape.x)} ${clamp(shape.y)} ${clamp(shape.r)}`;
    case 'arrow':
    case 'line':
      return `${shape.kind} ${clamp(shape.x1)} ${clamp(shape.y1)} ${clamp(shape.x2)} ${clamp(shape.y2)}`;
    case 'path':
      return formatPath(shape.points);
  }
}

const MAX_PATH_POINTS = 24;
const MAX_SHAPE_CHARS = 200;

/** 点太多或数字太长时均匀抽稀（首尾两点必留），保证不超过 24 个点、200 字（后端按 200 字校验） */
function formatPath(points: [number, number][]): string {
  const text = (kept: [number, number][]) =>
    `path ${kept.map(([x, y]) => `${clamp(x)} ${clamp(y)}`).join(' ')}`;
  for (let count = Math.min(points.length, MAX_PATH_POINTS); ; count--) {
    const kept =
      count >= points.length
        ? points
        : Array.from(
            { length: count },
            (_, i) => points[Math.round((i * (points.length - 1)) / (count - 1))],
          );
    const out = text(kept);
    if (out.length <= MAX_SHAPE_CHARS || count <= 2) return out;
  }
}

/** 点评在什么时间段显示标注：有结束时间按结束时间，没有就停留 2 秒 */
export function anchorActive(anchor: { startMs: number; endMs?: number }, ms: number): boolean {
  return ms >= anchor.startMs && ms <= (anchor.endMs ?? anchor.startMs + 2000);
}
