import Ajv from 'ajv';
import { createHash } from 'node:crypto';
import { SchemaObject } from '@nestjs/swagger';
import { BizException } from '../../common/errors/biz.exception';
import type { TimelineCueDto } from '../ecosystem/learning.dto';

const text: SchemaObject = { type: 'string', minLength: 1, maxLength: 200 };
const uniformColor: SchemaObject = {
  type: 'string',
  minLength: 7,
  maxLength: 7,
  pattern: '^#[0-9A-Fa-f]{6}$',
};
const count: SchemaObject = { type: 'number', minimum: 0, maximum: 100000 };
const beat: SchemaObject = { type: 'integer', minimum: 0, maximum: 20000 };
const localized: SchemaObject = {
  type: 'object',
  minProperties: 1,
  maxProperties: 20,
  additionalProperties: { type: 'string', maxLength: 2000 },
};
const list = (items: SchemaObject, maxItems = 200): SchemaObject => ({
  type: 'array',
  maxItems,
  items,
});
const object = (
  properties: Record<string, SchemaObject>,
  required: string[] = [],
): SchemaObject => ({ type: 'object', properties, required, additionalProperties: false });
const interval = { from: count, to: count };
const camera = list(object({ at: count, preset: text }, ['at', 'preset']));
export const TIMELINE_SCHEMA: SchemaObject = object(
  {
    lesson: text,
    bpm: { type: 'number', minimum: 20, maximum: 300 },
    meter: { type: 'string', pattern: '^[1-9][0-9]?/(1|2|4|8|16)$' },
    avatar: text,
    uniformColor: {
      ...uniformColor,
      description: '单人示范员的制服主色（#RRGGBB），省略时使用角色默认色。',
    },
    xmarchingLicense: object({ license: text, buyer: text, team: text, season: text }, [
      'license',
      'buyer',
      'team',
      'season',
    ]),
    field: object(
      {
        width: { type: 'number', minimum: 0.01, maximum: 500 },
        depth: { type: 'number', minimum: 0.01, maximum: 500 },
        unit: { type: 'string', enum: ['m'] },
      },
      ['width', 'depth', 'unit'],
    ),
    sets: list(object({ id: text, count: beat }, ['id', 'count'])),
    segments: list(
      object(
        {
          from: beat,
          to: beat,
          type: text,
          id: text,
          stance: text,
          cue: localized,
          pattern: list(
            object({ dir: text, counts: { type: 'integer', minimum: 1, maximum: 1000 } }, [
              'dir',
              'counts',
            ]),
            100,
          ),
          repeat: { type: 'integer', minimum: 1, maximum: 100 },
          count_breakdown: {
            type: 'object',
            maxProperties: 20,
            additionalProperties: { type: 'array', minItems: 2, maxItems: 2, items: count },
          },
          camera,
          check: object(
            { pose: text, tolerance: { type: 'string', enum: ['low', 'medium', 'high'] } },
            ['pose', 'tolerance'],
          ),
        },
        ['from', 'to', 'type'],
      ),
    ),
    tracks: object({
      narration: list(object({ ...interval, text: localized }, ['from', 'to', 'text'])),
      camera,
      performers: list(
        object(
          {
            id: text,
            section: text,
            uniformColor: {
              ...uniformColor,
              description: '当前队形席位的制服主色（#RRGGBB），省略时使用该席位的角色默认色。',
            },
            positions: {
              type: 'object',
              minProperties: 1,
              maxProperties: 200,
              additionalProperties: {
                type: 'array',
                minItems: 2,
                maxItems: 2,
                items: { type: 'number', minimum: -500, maximum: 500 },
              },
            },
            actions: list(object({ ...interval, clip: text }, ['from', 'to', 'clip'])),
          },
          ['id', 'positions'],
        ),
        500,
      ),
      annotations: list(object({ at: count, target: text, text: localized }, ['at', 'text'])),
      practice: list(
        object(
          {
            at: count,
            ...interval,
            type: { type: 'string', enum: ['quiz', 'follow_along'] },
            ref: text,
            skill: text,
          },
          ['type'],
        ),
      ),
    }),
  },
  ['bpm'],
);
const validate = new Ajv({ allErrors: false, strict: false }).compile(TIMELINE_SCHEMA);
export type TimelineData = {
  bpm: number;
  lesson?: string;
  avatar?: string;
  uniformColor?: string;
  sets?: { id: string; count: number }[];
  segments?: {
    from: number;
    to: number;
    pattern?: { counts: number; dir: string }[];
    repeat?: number;
    camera?: { at: number }[];
  }[];
  tracks?: {
    narration?: { from: number; to: number }[];
    camera?: { at: number }[];
    performers?: {
      id: string;
      uniformColor?: string;
      positions: Record<string, number[]>;
      actions?: { from: number; to: number }[];
    }[];
    annotations?: { at: number; target?: string }[];
    practice?: { at?: number; from?: number; to?: number; type: string }[];
  };
};
export function timelineContent(cues: TimelineCueDto[], data?: Record<string, unknown> | null) {
  const bad = () => {
    throw new BizException('VALIDATION_FAILED', 400, {
      field: 'timeline',
      message: 'Invalid counts, references or timeline format',
    });
  };
  if (Buffer.byteLength(JSON.stringify({ cues, data })) > 1024 * 1024) bad();
  let durationMs = 0,
    previous = -1;
  for (const cue of cues) {
    if (cue.atMs < previous || cue.atMs + (cue.durationMs ?? 0) > 86400000) bad();
    previous = cue.atMs;
    durationMs = Math.max(durationMs, cue.atMs + (cue.durationMs ?? 0));
  }
  if (data) {
    if (!validate(data)) bad();
    const d = data as unknown as TimelineData;
    let lastCount = 0;
    const at = (v: number) => {
      lastCount = Math.max(lastCount, v);
    };
    const range = (r: { from: number; to: number }) => {
      if (r.to <= r.from) bad();
      at(r.to);
    };
    const sets = new Set<string>(),
      performers = new Set<string>();
    previous = -1;
    for (const s of d.sets ?? []) {
      if (!s.id.trim() || sets.has(s.id) || s.count <= previous) bad();
      sets.add(s.id);
      previous = s.count;
      at(s.count);
    }
    if (!d.segments?.length && lastCount === 0) bad();
    previous = -1;
    for (const s of d.segments ?? []) {
      range(s);
      if (s.from < previous) bad();
      previous = s.to;
      if (
        s.pattern &&
        (s.pattern.some((p) => !p.dir.trim()) ||
          s.pattern.reduce((n, p) => n + p.counts, 0) * (s.repeat ?? 1) !== s.to - s.from)
      )
        bad();
      for (const c of s.camera ?? []) {
        if (c.at < s.from || c.at > s.to) bad();
      }
    }
    const t = d.tracks;
    for (const r of t?.narration ?? []) range(r);
    for (const c of t?.camera ?? []) at(c.at);
    for (const p of t?.performers ?? []) {
      if (performers.has(p.id) || Object.keys(p.positions).some((k) => !sets.has(k))) bad();
      performers.add(p.id);
      for (const a of p.actions ?? []) range(a);
    }
    for (const a of t?.annotations ?? []) {
      if (a.target && !performers.has(a.target)) bad();
      at(a.at);
    }
    for (const p of t?.practice ?? []) {
      if (p.at != null) at(p.at);
      else if (p.from != null && p.to != null) range({ from: p.from, to: p.to });
      else bad();
    }
    if (!lastCount) bad();
    durationMs = Math.max(durationMs, (lastCount * 60000) / d.bpm);
  }
  const durationSec = Math.ceil(durationMs / 1000);
  if (durationSec > 86400) bad();
  return {
    durationSec,
    checksum: createHash('sha256')
      .update(JSON.stringify({ cues, data: data ?? null }))
      .digest('hex'),
  };
}
export function assertSkillGraph(nodes: { code: string; prerequisites: string[] }[]) {
  const graph = new Map(nodes.map((n) => [n.code, n.prerequisites]));
  const active = new Set<string>(),
    done = new Set<string>();
  const visit = (code: string) => {
    if (done.has(code)) return;
    if (active.has(code) || !graph.has(code))
      throw new BizException('VALIDATION_FAILED', 400, {
        field: 'prerequisites',
        message: 'Unknown prerequisite or cycle',
      });
    active.add(code);
    for (const p of graph.get(code)!) visit(p);
    active.delete(code);
    done.add(code);
  };
  for (const n of nodes) visit(n.code);
}

// Apply the same checks to uploaded JSON and existing assets when submitted
// for review. A purchased timeline may be used in a lesson but not resold.
export const MARKET_TIMELINE_MAX_BYTES = 2 * 1024 * 1024;
export function validMarketTimeline(bytes: Buffer) {
  if (!bytes.length || bytes.length > MARKET_TIMELINE_MAX_BYTES) return false;
  try {
    const value: unknown = JSON.parse(bytes.toString('utf8'));
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.hasOwn(value, 'xmarchingLicense')
    )
      return false;
    // Leave room for the license written during download, even at the
    // course payload limit. Identifiers are ASCII and at most 200 chars.
    const id = 'x'.repeat(200);
    timelineContent([], {
      ...value,
      xmarchingLicense: { license: id, buyer: id, team: id, season: id },
    });
    return true;
  } catch {
    return false;
  }
}
