/**
 * 课程时间轴（XM_TIMELINE_V1，10 号计划 WP1.9；格式见 07 §6.6、06 附录 B）。
 * 后端存的是拍点表：速度 bpm，加若干段，每段按“拍”记起止。这里把它展开成逐拍的列表，
 * 学堂的拍点播放器、以后的 3D 示范员和队形播放器都按这份列表走。
 */

import { isUniformColor } from './stage-role';
export {
  isUniformColor,
  uniformHex,
  STAGE_ROLES,
  stageAvatar,
  stageColor,
  stageLabel,
  stageRole,
  type StageRole,
} from './stage-role';

export interface TimelineSegment {
  /** 起始拍（含），从 0 数 */
  from: number;
  /** 结束拍（不含） */
  to: number;
  type: string;
  id?: string;
  stance?: string;
  cue?: Record<string, string>;
  /** 动作方向和每个方向的拍数，按 repeat 重复 */
  pattern?: { dir: string; counts: number }[];
  repeat?: number;
  /** 每个方向内各阶段占哪几拍，如 { reach: [1, 2], hold: [3, 6], return: [7, 8] } */
  count_breakdown?: Record<string, [number, number]>;
  camera?: { at: number; preset: string }[];
}

export interface TimelineData {
  lesson?: string;
  bpm?: number;
  avatar?: string;
  uniformColor?: string;
  segments?: TimelineSegment[];
}

export interface Beat {
  /** 全课第几拍，从 0 数 */
  index: number;
  segment: number;
  move?: string;
  stance?: string;
  phaseRange?: [number, number];
  segmentStart?: number;
  type: string;
  /** 这一段的口令或动作名 */
  title: string;
  /** 方向内第几拍，从 1 数 */
  count: number;
  /** 这个方向一共几拍 */
  counts: number;
  dir?: string;
  phase?: string;
  camera?: string;
}

export interface BeatSheet {
  bpm: number;
  beats: Beat[];
  /** 原速下的总时长（毫秒） */
  durationMs: number;
}

export class TimelineFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimelineFormatError';
  }
}

const MIN_BPM = 20;
const MAX_BPM = 300;
const MAX_BEATS = 20_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/** 检查拍点表的结构；不合格时抛 TimelineFormatError，消息说明是哪一段哪一项 */
export function parseTimeline(input: unknown): Required<Pick<TimelineData, 'bpm' | 'segments'>> {
  if (!isRecord(input)) throw new TimelineFormatError('时间轴不是对象');
  const bpm = typeof input.bpm === 'number' ? input.bpm : NaN;
  if (!(bpm >= MIN_BPM && bpm <= MAX_BPM))
    throw new TimelineFormatError(`速度应在 ${MIN_BPM}–${MAX_BPM} 拍每分钟之间`);
  let lastSet = 0;
  if (input.sets !== undefined) {
    if (!Array.isArray(input.sets)) throw new TimelineFormatError('关键队形列表无效');
    for (const set of input.sets) {
      const count = isRecord(set) ? int(set.count) : null;
      if (
        !isRecord(set) ||
        typeof set.id !== 'string' ||
        !set.id.trim() ||
        count === null ||
        count < 0 ||
        count > MAX_BEATS
      )
        throw new TimelineFormatError('关键队形的编号或拍号无效');
      lastSet = Math.max(lastSet, count);
    }
  }
  const rows =
    (input.segments === undefined || (Array.isArray(input.segments) && !input.segments.length)) &&
    lastSet > 0
      ? [{ from: 0, to: lastSet, type: 'exercise' }]
      : input.segments;
  if (!Array.isArray(rows) || !rows.length) throw new TimelineFormatError('没有分段');
  let previous = 0;
  const segments = rows.map((raw, i): TimelineSegment => {
    if (!isRecord(raw)) throw new TimelineFormatError(`第 ${i + 1} 段不是对象`);
    const from = int(raw.from);
    const to = int(raw.to);
    if (from === null || to === null || from < previous || to <= from)
      throw new TimelineFormatError(`第 ${i + 1} 段的起止拍不对`);
    previous = to;
    if (typeof raw.type !== 'string' || !raw.type)
      throw new TimelineFormatError(`第 ${i + 1} 段缺少类型`);
    const repeat = raw.repeat === undefined ? 1 : int(raw.repeat);
    if (repeat === null || repeat < 1 || repeat > MAX_BEATS)
      throw new TimelineFormatError('重复次数必须是正整数且不超过时间轴拍数上限');
    const pattern = raw.pattern;
    if (pattern !== undefined) {
      if (
        !Array.isArray(pattern) ||
        pattern.some(
          (step) =>
            !isRecord(step) ||
            (int(step.counts) ?? 0) <= 0 ||
            typeof step.dir !== 'string' ||
            !step.dir.trim(),
        )
      )
        throw new TimelineFormatError(`第 ${i + 1} 段的动作方向不对`);
      if (pattern.reduce((sum, step) => sum + step.counts, 0) * repeat !== to - from)
        throw new TimelineFormatError(`第 ${i + 1} 段动作总拍数与起止拍不一致`);
    }
    return raw as unknown as TimelineSegment;
  });
  if (previous > MAX_BEATS) throw new TimelineFormatError('时间轴太长');
  // 口令结束后仍可能有队形行进。补齐到最后一个关键点，留空 id 避免误匹配作业段落。
  if (lastSet > previous) segments.push({ from: previous, to: lastSet, type: 'exercise' });
  return { bpm, segments };
}

const DIRS: Record<string, string> = {
  front: '向前',
  back: '向后',
  left: '向左',
  right: '向右',
  up: '向上',
  down: '向下',
};
const PHASES: Record<string, string> = {
  reach: '伸展',
  hold: '保持',
  return: '还原',
  prep: '预备',
};
const MOVES: Record<string, string> = {
  neck_stretch: '颈部活动',
  shoulder_roll: '肩部绕环',
  wrist_roll: '手腕绕环',
  ankle_roll: '脚踝绕环',
};

export function dirLabel(dir: string | undefined): string {
  return dir ? (DIRS[dir] ?? dir) : '';
}

export function phaseLabel(phase: string | undefined): string {
  return phase ? (PHASES[phase] ?? phase) : '';
}

function segmentTitle(segment: TimelineSegment, locale: string): string {
  const cue = segment.cue?.[locale] ?? segment.cue?.['zh-CN'];
  if (cue) return cue;
  if (segment.id) return MOVES[segment.id] ?? segment.id;
  return segment.type === 'prep' ? '预备' : '';
}

/** 把拍点表展开成逐拍列表 */
export function expandBeats(input: unknown, locale = 'zh-CN'): BeatSheet {
  const { bpm, segments } = parseTimeline(input);
  const beats: Beat[] = [];
  segments.forEach((segment, s) => {
    // 段间留白也占用绝对拍号，避免后面的走位和旁白提前。
    const gap = segment.from - beats.length;
    for (let i = 0; i < gap; i++)
      beats.push({
        index: beats.length,
        segment: s,
        type: 'hold',
        title: '保持',
        count: i + 1,
        counts: gap,
      });
    const title = segmentTitle(segment, locale);
    const total = segment.to - segment.from;
    const steps = segment.pattern?.length
      ? Array.from({ length: Math.max(1, segment.repeat ?? 1) }, () => segment.pattern!).flat()
      : [{ dir: undefined, counts: total }];
    let offset = 0;
    for (const step of steps) {
      for (let count = 1; count <= step.counts && offset < total; count += 1, offset += 1) {
        const index = segment.from + offset;
        const phase = Object.entries(segment.count_breakdown ?? {}).find(
          ([, [start, end]]) => count >= start && count <= end,
        )?.[0];
        const camera = [...(segment.camera ?? [])].reverse().find((c) => c.at <= index)?.preset;
        beats.push({
          index,
          segment: s,
          type: segment.type,
          ...(segment.id ? { move: segment.id, segmentStart: segment.from } : {}),
          ...(segment.stance ? { stance: segment.stance } : {}),
          ...(phase ? { phaseRange: segment.count_breakdown?.[phase] } : {}),
          title,
          count,
          counts: step.counts,
          ...(step.dir ? { dir: step.dir } : {}),
          ...(phase ? { phase } : segment.type === 'prep' ? { phase: 'prep' } : {}),
          ...(camera ? { camera } : {}),
        });
      }
    }
  });
  return { bpm, beats, durationMs: Math.round((beats.length * 60_000) / bpm) };
}

/** 按播放速度（百分比）算每拍的毫秒数 */
export function beatMs(bpm: number, speedPercent = 100): number {
  return 60_000 / (bpm * (speedPercent / 100));
}

export { CSV_COLUMNS, CsvFormatError, csvToTimeline, timelineToCsv } from './csv';
export type { CsvTimelineMeta } from './csv';

export interface TimelineField {
  width: number;
  depth: number;
  unit: string;
}

export interface TimelineSet {
  id: string;
  count: number;
}

export interface TimelineActionClip {
  from: number;
  to: number;
  clip: string;
}

export interface TimelinePerformer {
  id: string;
  section: string;
  uniformColor?: string;
  positions: Record<string, [number, number]>;
  actions: TimelineActionClip[];
}

export interface TimelineNarration {
  from: number;
  to: number;
  text: Record<string, string>;
}

export interface TimelineCueRaw {
  atMs?: number;
  durationMs?: number;
  kind?: string;
  label?: string;
  payload?: { key: string; value: string }[];
}

export function stageModeOf(kind: unknown, performerCount: number): 'drill' | 'avatar' {
  return kind === 'DRILL_3D' || (kind !== 'AVATAR_3D' && performerCount > 1) ? 'drill' : 'avatar';
}

export function isVideoLesson(kind: unknown): kind is 'VIDEO' | 'LIVE_REPLAY' {
  return kind === 'VIDEO' || kind === 'LIVE_REPLAY';
}

export interface TimelineTextCue {
  id: string;
  atMs: number;
  durationMs: number;
  label: string;
  text: string;
}

export interface TimelineQuizCue {
  id: string;
  atMs: number;
  durationMs: number;
  label: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TimelineV1 {
  bpm: number;
  meter: string;
  avatar: string;
  uniformColor?: string;
  field: TimelineField;
  sets: TimelineSet[];
  performers: TimelinePerformer[];
  narration: TimelineNarration[];
  sheet: BeatSheet;
  quizCues: TimelineQuizCue[];
  textCues: TimelineTextCue[];
  totalBeats: number;
}

export interface PerformerSample {
  x: number;
  z: number;
  moving: boolean;
  heading: number;
  activeClip: string;
  clipStart?: number;
}

function readCues(cues: unknown, kind: 'QUIZ' | 'TEXT') {
  if (!Array.isArray(cues)) return [];
  return cues
    .flatMap((raw, idx) => {
      if (!isRecord(raw) || raw.kind !== kind) return [];
      const atMs = int(raw.atMs ?? 0);
      const durationMs = int(raw.durationMs ?? 0);
      if (atMs === null || atMs < 0 || durationMs === null || durationMs < 0) return [];
      const kv = new Map<string, string>();
      if (Array.isArray(raw.payload)) {
        for (const entry of raw.payload) {
          if (isRecord(entry) && typeof entry.key === 'string' && typeof entry.value === 'string') {
            kv.set(entry.key, entry.value);
          }
        }
      }
      const label = typeof raw.label === 'string' ? raw.label.trim() : '';
      return [{ id: kind.toLowerCase() + '-' + idx, atMs, durationMs, label, kv }];
    })
    .sort((a, b) => a.atMs - b.atMs);
}

export function parseTextCues(cues: unknown): TimelineTextCue[] {
  return readCues(cues, 'TEXT').flatMap(({ kv, ...cue }) => {
    const text = kv.get('text')?.trim() || cue.label;
    return text ? [{ ...cue, text }] : [];
  });
}

/** 同时有效时优先显示最近的提示。没有明确时长的点提示保留 4 秒。 */
export function activeTextCueAt(cues: readonly TimelineTextCue[], positionMs: number) {
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (cue.atMs <= positionMs && positionMs < cue.atMs + (cue.durationMs || 4000)) return cue;
  }
}

/** 拖动、续播或稀疏的 timeupdate 都按顺序补题。同一毫秒可以布置多题。 */
export function nextQuizCue(
  cues: readonly TimelineQuizCue[],
  positionMs: number,
  answered: ReadonlySet<string>,
) {
  return cues.find((cue) => cue.atMs <= positionMs && !answered.has(cue.id));
}

/** 解析后端 cues 数组中的 kind=QUIZ 练习自测题（答案公开，不用于证书考试） */
export function parseQuizCues(cues: unknown): TimelineQuizCue[] {
  return readCues(cues, 'QUIZ').flatMap(({ kv, ...cue }) => {
    const question = kv.get('question')?.trim();
    if (!question) return [];
    const optRaw = kv.get('options') ?? '';
    let parsed: unknown;
    try {
      parsed = JSON.parse(optRaw);
    } catch {
      parsed = optRaw.split(/[|,]/);
    }
    if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 200) return [];
    const options = parsed.map((opt) => (typeof opt === 'string' ? opt.trim() : ''));
    if (options.includes('') || new Set(options).size !== options.length) return [];
    const index = kv.get('correctIndex')?.trim() ?? '0';
    const correctIndex = Number(index);
    if (!/^\d+$/.test(index) || correctIndex >= options.length) return [];
    return [
      {
        ...cue,
        label: cue.label || '随堂自测',
        question,
        options,
        correctIndex,
        explanation: kv.get('explanation')?.trim() ?? '',
      },
    ];
  });
}

function readUniform(item: Record<string, unknown>) {
  if (item.uniformColor === undefined) return {};
  if (!isUniformColor(item.uniformColor))
    throw new TimelineFormatError('制服主色应使用 #RRGGBB 格式');
  return { uniformColor: item.uniformColor };
}

/**
 * 解析完整 XM_TIMELINE_V1 结构（兼容纯 segments 拍点表与带 field/sets/tracks.performers 的 3D 时间轴）。
 */
export function parseTimelineV1(input: unknown, cues?: unknown, locale = 'zh-CN'): TimelineV1 {
  const sheet = expandBeats(input, locale);
  const raw = isRecord(input) ? input : {};
  const fieldRaw = isRecord(raw.field) ? raw.field : {};
  const field: TimelineField = {
    width: typeof fieldRaw.width === 'number' && fieldRaw.width > 0 ? fieldRaw.width : 24,
    depth: typeof fieldRaw.depth === 'number' && fieldRaw.depth > 0 ? fieldRaw.depth : 16,
    unit: typeof fieldRaw.unit === 'string' ? fieldRaw.unit : 'm',
  };
  const sets: TimelineSet[] = Array.isArray(raw.sets)
    ? raw.sets
        .filter(
          (s): s is Record<string, unknown> =>
            isRecord(s) && typeof s.id === 'string' && typeof s.count === 'number',
        )
        .map((s) => ({ id: s.id as string, count: s.count as number }))
        .sort((a, b) => a.count - b.count)
    : [];

  const tracks = isRecord(raw.tracks) ? raw.tracks : {};
  const performers: TimelinePerformer[] = Array.isArray(tracks.performers)
    ? tracks.performers
        .filter((p): p is Record<string, unknown> => isRecord(p) && typeof p.id === 'string')
        .map((p) => {
          const positions: Record<string, [number, number]> = {};
          if (isRecord(p.positions)) {
            for (const [setId, coord] of Object.entries(p.positions)) {
              if (
                Array.isArray(coord) &&
                coord.length >= 2 &&
                typeof coord[0] === 'number' &&
                typeof coord[1] === 'number'
              ) {
                positions[setId] = [coord[0], coord[1]];
              }
            }
          }
          const actions: TimelineActionClip[] = Array.isArray(p.actions)
            ? p.actions
                .filter(
                  (a): a is Record<string, unknown> =>
                    isRecord(a) &&
                    typeof a.from === 'number' &&
                    typeof a.to === 'number' &&
                    typeof a.clip === 'string',
                )
                .map((a) => ({
                  from: a.from as number,
                  to: a.to as number,
                  clip: a.clip as string,
                }))
            : [];
          return {
            id: p.id as string,
            section: typeof p.section === 'string' ? p.section : 'PERCUSSION',
            ...readUniform(p),
            positions,
            actions,
          };
        })
    : [];

  const narration: TimelineNarration[] = Array.isArray(tracks.narration)
    ? tracks.narration
        .filter(
          (n): n is Record<string, unknown> =>
            isRecord(n) &&
            typeof n.from === 'number' &&
            typeof n.to === 'number' &&
            isRecord(n.text),
        )
        .map((n) => ({
          from: n.from as number,
          to: n.to as number,
          text: n.text as Record<string, string>,
        }))
    : [];

  return {
    bpm: sheet.bpm,
    ...readUniform(raw),
    meter: typeof raw.meter === 'string' ? raw.meter : '4/4',
    avatar:
      typeof raw.avatar === 'string' && raw.avatar.trim()
        ? raw.avatar
        : performers.length === 1
          ? performers[0].section
          : 'drummer-01',
    field,
    sets,
    performers,
    narration,
    sheet,
    quizCues: parseQuizCues(cues),
    textCues: parseTextCues(cues),
    totalBeats: sheet.beats.length,
  };
}

/** 按任意浮点拍号插值计算某名队员在场地上的位置、朝向与当前动作片段 */
export function samplePerformerAt(
  performer: TimelinePerformer,
  sets: TimelineSet[],
  beat: number,
): PerformerSample {
  return createPerformerSampler(performer, sets)(beat);
}

/** Build once for continuous playback. Sparse imported paths skip missing sets. */
export function createPerformerSampler(performer: TimelinePerformer, sets: TimelineSet[]) {
  const keyframes = sets
    .map((s) => ({ count: s.count, pos: performer.positions[s.id] }))
    .filter((k): k is { count: number; pos: [number, number] } => Boolean(k.pos));
  return (beat: number): PerformerSample => {
    const action = performer.actions.find((a) => beat >= a.from && beat < a.to);
    const sample = sampleKeyframes(keyframes, beat, action?.clip ?? 'march_in_place');
    if (action) sample.clipStart = action.from;
    return sample;
  };
}

function sampleKeyframes(
  keyframes: { count: number; pos: [number, number] }[],
  beat: number,
  activeClip: string,
): PerformerSample {
  if (keyframes.length === 0) {
    return { x: 0, z: 0, moving: false, heading: 0, activeClip };
  }
  if (keyframes.length === 1 || beat <= keyframes[0]!.count) {
    const [x, z] = keyframes[0]!.pos;
    return { x, z, moving: false, heading: 0, activeClip };
  }
  const last = keyframes[keyframes.length - 1]!;
  if (beat >= last.count) {
    const [x, z] = last.pos;
    return { x, z, moving: false, heading: 0, activeClip };
  }

  let low = 0,
    high = keyframes.length - 1;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (keyframes[mid].count < beat) low = mid;
    else high = mid;
  }
  const a = keyframes[low]!,
    b = keyframes[high]!;
  const span = Math.max(1e-6, b.count - a.count);
  const u = (beat - a.count) / span;
  const dx = b.pos[0] - a.pos[0];
  const dz = b.pos[1] - a.pos[1];
  const dist = Math.hypot(dx, dz);
  return {
    x: a.pos[0] + dx * u,
    z: a.pos[1] + dz * u,
    moving: dist > 0.05,
    heading: dist > 0.05 ? Math.atan2(dx, dz) : 0,
    activeClip,
  };
}

export type SeatPoint = { x: number; z: number; set?: string };
export type SeatStep = {
  count: number;
  start: SeatPoint | null;
  end: SeatPoint | null;
  distance: number | null;
};

/**
 * 第 n 拍从 n−1 走到 n。只在相邻的两个有效关键点之间插值，不能沿用
 * 预览采样器在点位缺失时的跨段插值或首尾延伸。席位切换时重新建一次。
 */
export function createSeatTrack({ sets, totalBeats }: TimelineV1, performer: TimelinePerformer) {
  const valid =
    new Set(sets.map((s) => s.id)).size === sets.length &&
    sets.every((s, i) => i === 0 || s.count > sets[i - 1].count);
  const known = (set: TimelineSet) => {
    const pos = performer.positions[set.id];
    return (
      Object.hasOwn(performer.positions, set.id) &&
      Number.isFinite(pos?.[0]) &&
      Number.isFinite(pos?.[1])
    );
  };
  const pointAt = (count: number): SeatPoint | null => {
    if (!valid || !Number.isInteger(count) || count < 0 || count > totalBeats) return null;
    const i = sets.findIndex((s) => s.count >= count);
    const right = sets[i];
    if (!right || right.count > totalBeats || !known(right)) return null;
    if (right.count === count) {
      const [x, z] = performer.positions[right.id];
      return { x, z, set: right.id };
    }
    const left = sets[i - 1];
    if (!left || !known(left)) return null;
    const { x, z } = samplePerformerAt(performer, [left, right], count);
    return { x, z };
  };
  return (count: number): SeatStep => {
    const start = pointAt(Math.max(0, count - 1));
    const end = pointAt(count);
    const distance = start && end ? Math.hypot(end.x - start.x, end.z - start.z) : null;
    return { count, start, end, distance };
  };
}

/** 按当前拍号读取旁白文本 */
export function activeNarrationAt(
  narration: TimelineNarration[],
  beat: number,
  locale = 'zh-CN',
): string {
  const hit = narration.find((n) => beat >= n.from && beat < n.to);
  if (!hit) return '';
  return hit.text[locale] ?? hit.text['zh-CN'] ?? Object.values(hit.text)[0] ?? '';
}
