import { parseTimelineV1, type TimelineV1 } from '@xmarching/timeline';
import {
  canPublishTimeline,
  TIMELINE_FILE_MAX_BYTES,
  timelineFileText,
} from '../../../lib/timeline-file';
import type { Point, RawTimeline } from './drill-model';

type ChangeKind = 'position' | 'member' | 'set' | 'section' | 'actions' | 'timeline';
export type DrillChange = {
  kind: ChangeKind;
  label: string;
  performerId?: string;
  setId?: string;
  before?: Point;
  after?: Point;
};
export type Draft = { raw: RawTimeline; timeline: TimelineV1 };

function ids(items: { id: string }[], name: string) {
  const keys = new Set<string>();
  for (const { id } of items) {
    if (!id.trim() || keys.has(id) || ['__proto__', 'constructor', 'prototype'].includes(id))
      throw new Error(name + '编号缺失、重复或不可用，无法可靠对照。');
    keys.add(id);
  }
  return keys;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 现有解析器兼容老文件中缺失的可选轨道。对照时拒绝不唯一的编号、损坏的坐标和孤立点。 */
export function comparisonDraft(raw: unknown): Draft {
  if (!record(raw) || !canPublishTimeline(raw))
    throw new Error('只能对照自己的工作稿，带购买许可的课件不能载入。');
  const timeline = parseTimelineV1(raw);
  const sets = ids(timeline.sets, '队形');
  ids(timeline.performers, '队员');
  const members = record(raw.tracks) ? raw.tracks.performers : undefined;
  if (members != null && (!Array.isArray(members) || members.length !== timeline.performers.length))
    throw new Error('有队员缺少编号，请检查原文件。');
  if (Array.isArray(members))
    for (const member of members) {
      if (!record(member) || member.positions == null) continue;
      if (!record(member.positions)) throw new Error('队员点位格式有误。');
      for (const [id, coords] of Object.entries(member.positions)) {
        if (
          !sets.has(id) ||
          !Array.isArray(coords) ||
          !Number.isFinite(coords[0]) ||
          !Number.isFinite(coords[1])
        )
          throw new Error('有点位缺少对应队形或有效坐标，请检查原文件。');
      }
    }
  return { raw, timeline };
}

export function revisionFile(raw: RawTimeline) {
  comparisonDraft(raw);
  const file = new Blob([timelineFileText(raw)], { type: 'application/json' });
  if (file.size > TIMELINE_FILE_MAX_BYTES) throw new Error('工作稿超过 2 MB，请精简后再留版。');
  return file;
}

export async function readRevision(file: Blob) {
  if (!(file instanceof Blob) || file.size > TIMELINE_FILE_MAX_BYTES)
    throw new Error('工作稿格式错误或超过 2 MB。');
  return comparisonDraft(JSON.parse(await file.text()));
}

/** 名称、队形、拍点与个人编号都不使用数组下标。只遍历实际点位，保留缺点位与原点的区别。 */
export function compareDrafts(previous: Draft, current: Draft) {
  const from = previous.timeline;
  const to = current.timeline;
  const changes: DrillChange[] = [];
  const oldSets = new Map(from.sets.map((s) => [s.id, s]));
  const newSets = new Map(to.sets.map((s) => [s.id, s]));
  const oldMembers = new Map(from.performers.map((p) => [p.id, p]));
  const newMembers = new Map(to.performers.map((p) => [p.id, p]));
  const changedPositions = new Set<string>();
  const changedMembers = new Set<string>();
  const movedSets = new Set<string>();
  const global = (label: string) => changes.push({ kind: 'timeline', label });
  if (from.bpm !== to.bpm) global('速度从 ' + from.bpm + ' 调到 ' + to.bpm + ' BPM');
  if (from.meter !== to.meter) global('拍号从 ' + from.meter + ' 改为 ' + to.meter);
  if (from.totalBeats !== to.totalBeats)
    global('总拍数从 ' + from.totalBeats + ' 改为 ' + to.totalBeats);
  if (from.avatar !== to.avatar) global('示范员已更换');
  if (JSON.stringify(from.field) !== JSON.stringify(to.field))
    global('场地尺寸或单位有变动，请核对全团间距。');
  if (JSON.stringify(from.sheet.beats) !== JSON.stringify(to.sheet.beats))
    global('分段、口令或拍点有变动');
  if (JSON.stringify(from.narration) !== JSON.stringify(to.narration)) global('旁白有变动');

  const setIds = [...new Set([...newSets.keys(), ...oldSets.keys()])];
  const when = (n: number) => (n === 0 ? '起点' : '第 ' + n + ' 拍末');
  for (const setId of setIds) {
    const start = oldSets.get(setId);
    const end = newSets.get(setId);
    if (start?.count === end?.count) continue;
    changes.push({
      kind: 'set',
      setId,
      label: !start
        ? '新增队形 · ' + when(end!.count)
        : !end
          ? '移除队形 · ' + when(start.count)
          : when(start.count) + ' → ' + when(end.count),
    });
  }
  const performerIds = [...new Set([...newMembers.keys(), ...oldMembers.keys()])].sort((a, b) =>
    a.localeCompare(b, 'zh-CN', { numeric: true }),
  );
  for (const performerId of performerIds) {
    const start = oldMembers.get(performerId);
    const end = newMembers.get(performerId);
    const beforeCount = changes.length;
    if (!start || !end)
      changes.push({ kind: 'member', performerId, label: !start ? '新增队员' : '移除队员' });
    if (start && end && start.section !== end.section)
      changes.push({
        kind: 'section',
        performerId,
        label: '声部从 ' + start.section + ' 改为 ' + end.section,
      });
    if (start && end && JSON.stringify(start.actions) !== JSON.stringify(end.actions))
      changes.push({ kind: 'actions', performerId, label: '个人动作或起止拍有变动' });
    const keys = new Set([
      ...Object.keys(start?.positions ?? {}),
      ...Object.keys(end?.positions ?? {}),
    ]);
    for (const setId of keys) {
      const before =
        start && Object.hasOwn(start.positions, setId) ? start.positions[setId] : undefined;
      const after = end && Object.hasOwn(end.positions, setId) ? end.positions[setId] : undefined;
      if (before?.[0] === after?.[0] && before?.[1] === after?.[1]) continue;
      changes.push({
        kind: 'position',
        performerId,
        setId,
        before,
        after,
        label: !before ? '新增点位' : !after ? '移除点位' : '调整点位',
      });
      movedSets.add(setId);
      changedPositions.add(performerId);
    }
    if (changes.length !== beforeCount) changedMembers.add(performerId);
  }
  return { changes, setIds, changedMembers, changedPositions, movedSets, newSets, newMembers };
}

export function positionText(row: DrillChange, unit: string) {
  const { before, after } = row;
  const coord = (p: Point) => '(' + p[0] + ', ' + p[1] + ')';
  if (!before || !after) return before || after ? coord((before ?? after)!) : '';
  const dx = after[0] - before[0],
    dy = after[1] - before[1];
  const value = (x: number) =>
    Math.abs(x) < 0.001 ? '不足 0.001' : String(Number(Math.abs(x).toFixed(3)));
  const direction = [
    dx ? '向' + (dx > 0 ? '右 ' : '左 ') + value(dx) + unit : null,
    dy ? (dy > 0 ? '朝看台 ' : '远离看台 ') + value(dy) + unit : null,
  ]
    .filter(Boolean)
    .join('，');
  return coord(before) + ' → ' + coord(after) + (unit ? ' · ' + direction : '');
}
