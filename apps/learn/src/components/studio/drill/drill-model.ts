/**
 * 队形编辑器的纯函数（B8 第 2 步）：全部作用在原始时间轴 JSON 上，
 * 只动 `sets`、`tracks.performers` 的点位与 `segments` 的总长度，其余字段（动作、旁白等）原样保留。
 * 坐标：米，原点场地中心，x 向右、y 指向看台；2D 俯视图里看台在下方，所以 y 越大屏幕上越靠下。
 */
import type { TimelineField, TimelineV1 } from '@xmarching/timeline';
import type { MarketItem } from '@/lib/market';

export type RawTimeline = Record<string, unknown>;

export interface RawSet {
  id: string;
  count: number;
}

export type Point = [number, number];

/** 只提示不阻止的阈值集中放这里，负责人改阈值只改这一处 */
export const DRILL_LIMITS = {
  /** 两人距离小于这个值（米）标“可能相撞” */
  collisionM: 0.6,
  /** 每拍步幅超过这个值（米）标“步子太大” */
  maxStepMPerBeat: 1.2,
} as const;

/** 新增 set 默认的本段拍数 */
export const NEW_SET_BEATS = 16;

/** 声部色：与 3D 舞台一致（打击乐朱红、铜管藤黄、旗舞石青，其余石绿） */
export const SECTION_COLORS: Record<string, string> = {
  PERCUSSION: '#d6402e',
  BRASS: '#c48a16',
  GUARD: '#2f64b5',
};

export function sectionColor(section: string): string {
  return SECTION_COLORS[section] ?? '#2e8b57';
}

function clone<T>(value: T): T {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getField(raw: RawTimeline): TimelineField {
  const field = isRecord(raw.field) ? raw.field : {};
  return {
    width: typeof field.width === 'number' && field.width > 0 ? field.width : 24,
    depth: typeof field.depth === 'number' && field.depth > 0 ? field.depth : 16,
    unit: typeof field.unit === 'string' ? field.unit : 'm',
  };
}

/** 按绝对拍号排好序的 set 列表（与 parseTimelineV1 的排法一致） */
export function getSets(raw: RawTimeline): RawSet[] {
  if (!Array.isArray(raw.sets)) return [];
  return raw.sets
    .filter(
      (s): s is Record<string, unknown> =>
        isRecord(s) && typeof s.id === 'string' && typeof s.count === 'number',
    )
    .map((s) => ({ id: s.id as string, count: s.count as number }))
    .sort((a, b) => a.count - b.count);
}

/** 每个 set 的本段拍数：第一个是它自己的绝对拍号（通常 0），后面是与上一个的差 */
export function segmentBeats(raw: RawTimeline): number[] {
  const sets = getSets(raw);
  return sets.map((set, i) => (i === 0 ? set.count : set.count - sets[i - 1]!.count));
}

interface RawPerformer {
  id: string;
  section: string;
  positions: Record<string, Point>;
  actions: { from: number; to: number; clip: string }[];
  [key: string]: unknown;
}

function getPerformers(raw: RawTimeline): RawPerformer[] {
  const tracks = isRecord(raw.tracks) ? raw.tracks : {};
  if (!Array.isArray(tracks.performers)) return [];
  return tracks.performers.filter(
    (p): p is RawPerformer => isRecord(p) && typeof p.id === 'string',
  );
}

function setPerformers(raw: RawTimeline, performers: RawPerformer[]): void {
  const tracks = isRecord(raw.tracks) ? { ...raw.tracks } : {};
  tracks.performers = performers;
  raw.tracks = tracks;
}

/** 把 segments 收成 0..totalBeats 连续的一段或几段：保留已有字段，太长截短、太短补长 */
function ensureSegments(raw: RawTimeline, totalBeats: number): void {
  const end = Math.max(1, totalBeats);
  const existing = (Array.isArray(raw.segments) ? raw.segments : []).filter(
    (s): s is Record<string, unknown> =>
      isRecord(s) && typeof s.from === 'number' && typeof s.to === 'number',
  );
  const kept: Record<string, unknown>[] = [];
  let cursor = 0;
  for (const seg of [...existing].sort((a, b) => (a.from as number) - (b.from as number))) {
    if (cursor >= end) break;
    const from = cursor;
    const to = Math.min(end, Math.max(from + 1, seg.to as number));
    if ((seg.to as number) <= from && kept.length > 0) continue;
    kept.push({ ...seg, from, to });
    cursor = to;
  }
  if (kept.length === 0) {
    raw.segments = [{ from: 0, to: end, type: 'exercise', id: 'march_in_place' }];
    return;
  }
  const last = kept.at(-1)!;
  if ((last.to as number) < end) last.to = end;
  raw.segments = kept;
}

/** 按新的 set 顺序与本段拍数算绝对拍号并落盘（第一个 set 的拍号保持 base 不变） */
function applySets(raw: RawTimeline, ids: string[], beats: number[], base: number): RawTimeline {
  if (ids.length !== beats.length)
    throw new Error(`本段拍数应有 ${ids.length} 个，实际有 ${beats.length} 个`);
  const next = clone(raw);
  let count = base;
  next.sets = ids.map((id, i) => {
    if (i > 0) {
      const b = beats[i]!;
      if (!Number.isInteger(b) || b <= 0)
        throw new Error(`第 ${i + 1} 个 set 的本段拍数应是大于 0 的整数，实际为 ${b}`);
      count += b;
    }
    return { id, count };
  });
  ensureSegments(next, count);
  return next;
}

/**
 * 按本段拍数重算绝对拍号并同步 segments 总长。
 * 第一个 set 的绝对拍号保持不变（通常是 0），beats[0] 不用。
 */
export function withSegmentBeats(raw: RawTimeline, beats: number[]): RawTimeline {
  const sets = getSets(raw);
  return applySets(
    raw,
    sets.map((s) => s.id),
    beats,
    sets[0]?.count ?? 0,
  );
}

function nextSetId(existing: string[]): string {
  const used = new Set(existing);
  for (let n = 1; ; n += 1) {
    const letter = String.fromCharCode(65 + ((n - 1) % 26));
    const suffix = n > 26 ? String(Math.floor((n - 1) / 26)) : '';
    const candidate = `${letter}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** 在 insertIndex 处新增一个 set：点位复制上一个 set（插在最前则复制原第一个），本段默认 16 拍 */
export function addSet(
  raw: RawTimeline,
  insertIndex?: number,
): { raw: RawTimeline; setId: string } {
  const sets = getSets(raw);
  const at = Math.max(0, Math.min(sets.length, insertIndex ?? sets.length));
  const setId = nextSetId(sets.map((s) => s.id));
  if (sets.length === 0) {
    const empty = clone(raw);
    empty.sets = [{ id: setId, count: 0 }];
    ensureSegments(empty, 0);
    return { raw: empty, setId };
  }
  const beats = segmentBeats(raw);
  beats.splice(at, 0, at === 0 ? 0 : NEW_SET_BEATS);
  if (at === 0) beats[1] = NEW_SET_BEATS;
  const ids = sets.map((s) => s.id);
  ids.splice(at, 0, setId);
  const next = applySets(raw, ids, beats, sets[0]!.count);
  const sourceId = sets[Math.max(0, at - 1)]?.id;
  const performers = getPerformers(next).map((p) => {
    const source = sourceId ? p.positions[sourceId] : undefined;
    return source ? { ...p, positions: { ...p.positions, [setId]: [...source] as Point } } : p;
  });
  setPerformers(next, performers);
  return { raw: next, setId };
}

/** 删除一个 set（从第一个开始数）；只剩一个时不动 */
export function deleteSet(raw: RawTimeline, index: number): RawTimeline {
  const sets = getSets(raw);
  if (sets.length <= 1 || index < 0 || index >= sets.length) return clone(raw);
  const removed = sets[index]!;
  const beats = segmentBeats(raw);
  beats.splice(index, 1);
  const ids = sets.map((s) => s.id);
  ids.splice(index, 1);
  const next = applySets(raw, ids, beats, sets[0]!.count);
  const performers = getPerformers(next).map((p) => {
    const positions = { ...p.positions };
    delete positions[removed.id];
    return { ...p, positions };
  });
  setPerformers(next, performers);
  return next;
}

/**
 * 拖动排序：把第 from 个 set 移到第 to 个。
 * 本段拍数按“槽位”留：时长不跟着 set 走，换位后后一个 set 用前面槽位的拍数。
 */
export function moveSet(raw: RawTimeline, from: number, to: number): RawTimeline {
  const sets = getSets(raw);
  if (from === to || from < 0 || to < 0 || from >= sets.length || to >= sets.length)
    return clone(raw);
  const reordered = sets.map((s) => s.id);
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved!);
  const next = clone(raw);
  let count = sets[0]!.count;
  const beats = segmentBeats(raw);
  next.sets = reordered.map((id, i) => {
    if (i > 0) count += beats[i]!;
    return { id, count };
  });
  ensureSegments(next, count);
  return next;
}

export function clampToField(point: Point, field: TimelineField): Point {
  const halfW = field.width / 2;
  const halfH = field.depth / 2;
  return [Math.max(-halfW, Math.min(halfW, point[0])), Math.max(-halfH, Math.min(halfH, point[1]))];
}

export function setPosition(
  raw: RawTimeline,
  setId: string,
  performerId: string,
  point: Point,
): RawTimeline {
  const next = clone(raw);
  const field = getField(next);
  const clamped = clampToField(point, field);
  const performers = getPerformers(next);
  const existing = performers.find((p) => p.id === performerId);
  if (existing) {
    existing.positions = { ...existing.positions, [setId]: clamped };
  } else {
    performers.push({
      id: performerId,
      section: 'PERCUSSION',
      positions: { [setId]: clamped },
      actions: [],
    });
  }
  setPerformers(next, performers);
  return next;
}

/** 把选中的几个人在当前 set 一起平移（拖动与方向键共用），出界部分按人逐个夹住 */
export function movePerformers(
  raw: RawTimeline,
  setId: string,
  performerIds: readonly string[],
  dx: number,
  dy: number,
): RawTimeline {
  if (performerIds.length === 0 || (dx === 0 && dy === 0)) return clone(raw);
  const next = clone(raw);
  const field = getField(next);
  const wanted = new Set(performerIds);
  const performers = getPerformers(next).map((p) => {
    const pos = p.positions[setId];
    if (!wanted.has(p.id) || !pos) return p;
    return {
      ...p,
      positions: { ...p.positions, [setId]: clampToField([pos[0] + dx, pos[1] + dy], field) },
    };
  });
  setPerformers(next, performers);
  return next;
}

export function setPerformerSection(
  raw: RawTimeline,
  performerId: string,
  section: string,
): RawTimeline {
  const next = clone(raw);
  const performers = getPerformers(next).map((p) => (p.id === performerId ? { ...p, section } : p));
  setPerformers(next, performers);
  return next;
}

/** 新队员在每个 set 都给同一个点位（原地不动），不写动作，播放器默认原地踏步 */
export function addPerformer(
  raw: RawTimeline,
  performerId: string,
  section: string,
  point: Point,
): RawTimeline {
  const next = clone(raw);
  const performers = getPerformers(next);
  if (performers.some((p) => p.id === performerId)) return next;
  const field = getField(next);
  const clamped = clampToField(point, field);
  const positions: Record<string, Point> = {};
  for (const set of getSets(next)) positions[set.id] = [...clamped] as Point;
  performers.push({ id: performerId, section, positions, actions: [] });
  setPerformers(next, performers);
  return next;
}

export function deletePerformer(raw: RawTimeline, performerId: string): RawTimeline {
  const next = clone(raw);
  setPerformers(
    next,
    getPerformers(next).filter((p) => p.id !== performerId),
  );
  return next;
}

/** 吸附步长：关、0.5 米、“8 步 5 码”的一步（5 码 × 0.9144 ÷ 8 = 0.5715 米） */
export type SnapMode = 'off' | 'half' | 'step';
export const SNAP_STEPS: Record<Exclude<SnapMode, 'off'>, number> = {
  half: 0.5,
  step: 0.5715,
};

export function snapValue(value: number, mode: SnapMode): number {
  if (mode === 'off') return value;
  const step = SNAP_STEPS[mode];
  return Number((Math.round(value / step) * step).toFixed(4));
}

export function snapPoint(point: Point, mode: SnapMode): Point {
  return [snapValue(point[0], mode), snapValue(point[1], mode)];
}

/** 俯视图的范围（含四周留白）：看台在下方（y 大在下） */
export function viewBounds(field: TimelineField, pad = 1.2) {
  return {
    minX: -field.width / 2 - pad,
    minY: -field.depth / 2 - pad,
    width: field.width + pad * 2,
    height: field.depth + pad * 2,
  };
}

/** 页面像素 ↔ 场地坐标（SVG 元素矩形内，meet 等比留白由组件先把点换算到 viewBox 再调这里） */
export function clientToField(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  field: TimelineField,
  pad = 1.2,
): Point {
  const bounds = viewBounds(field, pad);
  const scale = Math.min(rect.width / bounds.width, rect.height / bounds.height);
  const offsetX = rect.left + (rect.width - bounds.width * scale) / 2;
  const offsetY = rect.top + (rect.height - bounds.height * scale) / 2;
  return [bounds.minX + (clientX - offsetX) / scale, bounds.minY + (clientY - offsetY) / scale];
}

export interface CollisionWarning {
  kind: 'collision';
  a: string;
  b: string;
  fromSetId: string;
  toSetId: string;
  atBeat: number;
  distanceM: number;
}

export interface StepWarning {
  kind: 'step';
  performerId: string;
  fromSetId: string;
  toSetId: string;
  perBeatM: number;
}

export type DrillWarning = CollisionWarning | StepWarning;

function positionAt(
  positionsA: Point | undefined,
  positionsB: Point | undefined,
  u: number,
): Point | null {
  if (positionsA && positionsB)
    return [
      positionsA[0] + (positionsB[0] - positionsA[0]) * u,
      positionsA[1] + (positionsB[1] - positionsA[1]) * u,
    ];
  const only = positionsA ?? positionsB;
  return only ? [...only] : null;
}

/**
 * 只提示不阻止：
 * - 每段内采样（最多 9 个时刻）检查任意两人距离，小于阈值报相撞，同一对同一段只报最近的一次；
 * - 每段步幅除以本段拍数，超过阈值报步子太大。
 * 只对两端都有点位的队员算（缺一端 set 的点位时行进路径不确定，不猜）。
 */
export function drillWarnings(timeline: TimelineV1): DrillWarning[] {
  const warnings: DrillWarning[] = [];
  const sets = timeline.sets;
  for (let i = 1; i < sets.length; i += 1) {
    const from = sets[i - 1]!;
    const to = sets[i]!;
    const beats = to.count - from.count;
    if (beats <= 0) continue;

    for (const performer of timeline.performers) {
      const a = performer.positions[from.id];
      const b = performer.positions[to.id];
      if (!a || !b) continue;
      const perBeat = Math.hypot(b[0] - a[0], b[1] - a[1]) / beats;
      if (perBeat > DRILL_LIMITS.maxStepMPerBeat)
        warnings.push({
          kind: 'step',
          performerId: performer.id,
          fromSetId: from.id,
          toSetId: to.id,
          perBeatM: Number(perBeat.toFixed(2)),
        });
    }

    const samples = Math.min(beats + 1, 9);
    const people = timeline.performers
      .map((p) => ({
        id: p.id,
        from: p.positions[from.id],
        to: p.positions[to.id],
      }))
      .filter((p) => p.from && p.to);
    for (let x = 0; x < people.length; x += 1) {
      for (let y = x + 1; y < people.length; y += 1) {
        let worst: { atBeat: number; distanceM: number } | null = null;
        for (let s = 0; s < samples; s += 1) {
          const u = samples === 1 ? 0 : s / (samples - 1);
          const pa = positionAt(people[x]!.from, people[x]!.to, u)!;
          const pb = positionAt(people[y]!.from, people[y]!.to, u)!;
          const distance = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
          if (distance < DRILL_LIMITS.collisionM && (!worst || distance < worst.distanceM))
            worst = { atBeat: from.count + u * beats, distanceM: distance };
        }
        if (worst)
          warnings.push({
            kind: 'collision',
            a: people[x]!.id,
            b: people[y]!.id,
            fromSetId: from.id,
            toSetId: to.id,
            atBeat: Number(worst.atBeat.toFixed(1)),
            distanceM: Number(worst.distanceM.toFixed(2)),
          });
      }
    }
  }
  return warnings;
}

/** 一件作品最多带几个文件（与创作中心 MAX_ITEM_FILES 一致） */
export const MAX_WORK_FILES = 20;

/** 编辑器「存回作品」要用到的作品字段子集 */
export type WorkItemLike = Pick<
  MarketItem,
  'id' | 'kind' | 'title' | 'description' | 'fileIds' | 'price' | 'currency' | 'version' | 'status'
>;

/** 与创作中心同一判断：只有草稿 / 已下架的作品能编辑（追加文件） */
export function isEditableWorkStatus(status: string): boolean {
  return status === 'DRAFT' || status === 'OFFLINE';
}

export type AppendWorkFileResult =
  | { status: 'added'; fileIds: string[] }
  | { status: 'exists'; fileIds: string[] }
  | { status: 'full'; fileIds: string[] };

/** 把新 fileId 追加进作品文件列表：已在里面不重复加，满了（默认 20）不加 */
export function appendWorkFileId(
  fileIds: readonly string[],
  fileId: string,
  max: number = MAX_WORK_FILES,
): AppendWorkFileResult {
  if (fileIds.includes(fileId)) return { status: 'exists', fileIds: [...fileIds] };
  if (fileIds.length >= max) return { status: 'full', fileIds: [...fileIds] };
  return { status: 'added', fileIds: [...fileIds, fileId] };
}

/**
 * 拼 PATCH /api/v1/studio/items/{id} 的请求体：带上作品现有字段保持不变，只追加 fileId，并带版本号。
 * 已在作品里或已满时返回 null（调用方据此提示，不发请求）。
 */
export function buildWorkPatch(
  item: WorkItemLike,
  fileId: string,
): {
  kind: MarketItem['kind'];
  title: string;
  description: string;
  fileIds: string[];
  price: number;
  currency: string;
  version: number;
} | null {
  const appended = appendWorkFileId(item.fileIds, fileId);
  if (appended.status !== 'added') return null;
  return {
    kind: item.kind,
    title: item.title,
    description: item.description,
    fileIds: appended.fileIds,
    price: item.price,
    currency: item.currency,
    version: item.version,
  };
}

/** 编辑器初始示例：3 个 set、8 名队员（四声部各两人），其余字段给齐能直接进 3D 预览 */
export function sampleDrillTimeline(): RawTimeline {
  const member = (
    id: string,
    section: string,
    a: Point,
    b: Point,
    c: Point,
  ): Record<string, unknown> => ({
    id,
    section,
    positions: { A: a, B: b, C: c },
    actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
  });
  return {
    lesson: 'studio-drill-sample',
    bpm: 100,
    meter: '4/4',
    avatar: 'drummer-01',
    field: { width: 24, depth: 16, unit: 'm' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 16 },
      { id: 'C', count: 32 },
    ],
    segments: [
      {
        from: 0,
        to: 32,
        type: 'exercise',
        id: 'march_in_place',
        cue: { 'zh-CN': '从开场队形走到中场，再收成弧线' },
        camera: [{ at: 0, preset: 'front' }],
      },
    ],
    tracks: {
      performers: [
        member('p1', 'PERCUSSION', [-8, 4], [-7, 2], [-6, -1]),
        member('p2', 'PERCUSSION', [-8, 1], [-7, -1], [-6, -3]),
        member('b1', 'BRASS', [-3, 5], [-2, 3], [-1, -2]),
        member('b2', 'BRASS', [3, 5], [2, 3], [4, -2]),
        member('g1', 'GUARD', [8, 4], [7, 2], [6, -1]),
        member('g2', 'GUARD', [8, 1], [7, -1], [6, -3]),
        member('w1', 'WOODWIND', [-4, -5], [-5, -6], [-9, -4]),
        member('w2', 'WOODWIND', [4, -5], [5, -6], [9, -4]),
      ],
      narration: [
        { from: 0, to: 16, text: { 'zh-CN': '开场队形向中场行进。' } },
        { from: 16, to: 32, text: { 'zh-CN': '在中场收成弧线并定格。' } },
      ],
    },
  };
}
