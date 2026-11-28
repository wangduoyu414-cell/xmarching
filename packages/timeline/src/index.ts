/**
 * 课程时间轴（XM_TIMELINE_V1，10 号计划 WP1.9；格式见 07 §6.6、06 附录 B）。
 * 后端存的是拍点表：速度 bpm，加若干段，每段按“拍”记起止。这里把它展开成逐拍的列表，
 * 学堂的拍点播放器、以后的 3D 示范员和队形播放器都按这份列表走。
 */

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
  segments?: TimelineSegment[];
}

export interface Beat {
  /** 全课第几拍，从 0 数 */
  index: number;
  segment: number;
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

const MIN_BPM = 30;
const MAX_BPM = 240;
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
  if (!Array.isArray(input.segments) || input.segments.length === 0)
    throw new TimelineFormatError('没有分段');
  let previous = 0;
  const segments = input.segments.map((raw, i): TimelineSegment => {
    if (!isRecord(raw)) throw new TimelineFormatError(`第 ${i + 1} 段不是对象`);
    const from = int(raw.from);
    const to = int(raw.to);
    if (from === null || to === null || from < previous || to <= from)
      throw new TimelineFormatError(`第 ${i + 1} 段的起止拍不对`);
    previous = to;
    if (typeof raw.type !== 'string' || !raw.type)
      throw new TimelineFormatError(`第 ${i + 1} 段缺少类型`);
    const pattern = raw.pattern;
    if (pattern !== undefined) {
      if (
        !Array.isArray(pattern) ||
        pattern.some((step) => !isRecord(step) || !(int(step.counts) ?? 0) || !step.dir)
      )
        throw new TimelineFormatError(`第 ${i + 1} 段的动作方向不对`);
    }
    return raw as unknown as TimelineSegment;
  });
  if (previous > MAX_BEATS) throw new TimelineFormatError('时间轴太长');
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
          title,
          count,
          counts: step.counts,
          ...(step.dir ? { dir: step.dir } : {}),
          ...(phase ? { phase } : segment.type === 'prep' ? { phase: 'prep' } : {}),
          ...(camera ? { camera } : {}),
        });
      }
    }
    // 方向的拍数加起来不够这一段时，剩下的拍按“保持”补齐，保证总拍数和起止一致
    for (; offset < total; offset += 1)
      beats.push({
        index: segment.from + offset,
        segment: s,
        type: segment.type,
        title,
        count: offset + 1,
        counts: total,
      });
  });
  return { bpm, beats, durationMs: Math.round((beats.length * 60_000) / bpm) };
}

/** 按播放速度（百分比）算每拍的毫秒数 */
export function beatMs(bpm: number, speedPercent = 100): number {
  return 60_000 / (bpm * (speedPercent / 100));
}
