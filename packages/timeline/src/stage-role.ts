import type { Beat } from './index';

/** Shared by the lesson editor, 2D formation map and the lazy-loaded WebGL renderer. */
export const STAGE_ROLES = [
  'PERCUSSION',
  'BRASS',
  'WOODWIND',
  'GUARD',
  'CONDUCTOR',
  'PIT',
  'MARCHER',
] as const;
export type StageRole = (typeof STAGE_ROLES)[number];
export type StageDetail = 'studio' | 'field';
export interface StagePose {
  beat: number;
  moving: boolean;
  prep: boolean;
  clip: string;
  dir: string;
  reduced: boolean;
  lift: number;
  handsOnHips?: boolean;
  stretch?: number;
  clipProgress?: number;
}

const roles: Record<StageRole, { color: number; avatar: string; zh: string; en: string }> = {
  PERCUSSION: { color: 0xd6402e, avatar: 'drummer-01', zh: '行进小鼓', en: 'Marching snare' },
  BRASS: { color: 0xe09b2d, avatar: 'brass-01', zh: '铜管', en: 'Brass' },
  WOODWIND: { color: 0x8b619d, avatar: 'woodwind-01', zh: '木管', en: 'Woodwind' },
  GUARD: { color: 0x2f64b5, avatar: 'guard-01', zh: '旗舞', en: 'Color guard' },
  CONDUCTOR: { color: 0x2e8b57, avatar: 'conductor-01', zh: '指挥', en: 'Conductor' },
  PIT: { color: 0x197b82, avatar: 'pit-01', zh: '前场打击乐', en: 'Front ensemble' },
  MARCHER: { color: 0x466480, avatar: 'marcher-01', zh: '基础步法', en: 'Marching basics' },
};
export const stageColor = (role: StageRole) => roles[role].color;

// Seat and section markers retain their own semantic colors. The conductor wears ivory.
export const fabricBase = (role: StageRole) => (role === 'CONDUCTOR' ? 0xfffaec : stageColor(role));
export function isUniformColor(input: unknown): input is string {
  return typeof input === 'string' && input.length === 7 && /^#[\da-f]{6}$/i.test(input);
}
export function uniformHex(role: StageRole, override?: unknown): string {
  return (
    isUniformColor(override) ? override : '#' + fabricBase(role).toString(16).padStart(6, '0')
  ).toUpperCase();
}
export const stageLabel = (role: StageRole, locale = 'zh-CN') =>
  locale === 'en' ? roles[role].en : roles[role].zh;
export const stageAvatar = (role: StageRole) => roles[role].avatar;

/** Read legacy avatar names and roster section codes without rewriting imported teaching data. */
export function stageRole(value?: string | null): StageRole {
  const code =
    value
      ?.trim()
      .toUpperCase()
      .replace(/[.\s-]+/g, '_')
      .replace(/_?\d+$/, '') ?? '';
  if (STAGE_ROLES.includes(code as StageRole)) return code as StageRole;
  if (/DRUM_?MAJOR|CONDUCT|指挥/.test(code)) return 'CONDUCTOR';
  if (/GUARD|FLAG|旗舞/.test(code)) return 'GUARD';
  if (/FRONT_ENSEMBLE|^PIT_|MARIMBA|XYLOPHONE|前场/.test(code)) return 'PIT';
  if (/BRASS|TRUMPET|MELLOPHONE|HORN|TUBA|TROMBONE|铜管/.test(code)) return 'BRASS';
  if (/WOOD_?WIND|FLUTE|CLARINET|SAX|木管/.test(code)) return 'WOODWIND';
  if (/PERCUSSION|DRUM|BATTERY|SNARE|打击乐|鼓手/.test(code)) return 'PERCUSSION';
  return 'MARCHER';
}

export function stagePose(
  beat: number,
  moving: boolean,
  clip: string,
  dir: string,
  prep: boolean,
  reduced: boolean,
  role: StageRole,
  cue?: Beat,
  clipStart?: number,
): StagePose {
  const handsOnHips = cue?.stance === 'feet_together_hands_on_hips' || cue?.move === 'neck_stretch';
  const rest =
    prep ||
    handsOnHips ||
    cue?.type === 'hold' ||
    /^(?:halt|rest|stand|attention|hold|idle)$/i.test(clip);
  const lift =
    rest || reduced || role === 'PIT' || role === 'CONDUCTOR'
      ? 0
      : 0.024 * Math.abs(Math.sin(beat * Math.PI));
  const pose: StagePose = {
    beat,
    moving,
    clip: clip === 'march_forward' ? 'march' : clip,
    dir,
    prep: rest,
    reduced,
    lift,
  };
  if (clip === 'horn_up')
    pose.clipProgress = Math.min(1, Math.max(0, beat - (clipStart ?? cue?.segmentStart ?? 0)));
  if (handsOnHips && cue) {
    pose.handsOnHips = true;
    if (cue.move === 'neck_stretch') {
      const count = cue.count - 1 + Math.min(1, Math.max(0, beat - cue.index));
      const span = cue.phaseRange;
      const progress = span ? (count + 1 - span[0]) / Math.max(1, span[1] - span[0] + 1) : 0;
      const amount =
        cue.phase === 'reach'
          ? progress
          : cue.phase === 'return'
            ? 1 - progress
            : cue.phase === 'hold'
              ? 1
              : Math.min(count, cue.counts - count) / 2;
      const x = Math.min(1, Math.max(0, amount));
      pose.stretch = x * x * (3 - 2 * x);
    }
  }
  return pose;
}
