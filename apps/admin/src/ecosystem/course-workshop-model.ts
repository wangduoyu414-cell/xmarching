import type { Row } from '../management/model';

export function moveLesson(lessons: Row[], index: number, offset: -1 | 1) {
  const next = index + offset;
  if (!lessons[index] || !lessons[next]) return [];
  const order = lessons.slice();
  [order[index], order[next]] = [order[next], order[index]];
  // Preserve existing gaps. For ties, shift only the tied range and its immediate neighbours.
  const first = Math.min(index, next);
  let previous = first ? Number(lessons[first - 1].sort) : Number.NEGATIVE_INFINITY;
  const changes = [];
  for (let i = first; i < order.length; i++) {
    const row = order[i];
    if (i > first + 1 && Number(row.sort) > previous) break;
    const sort = Math.max(previous + 1, Number(lessons[i].sort));
    changes.push({ id: String(row.id), version: Number(row.version), sort });
    previous = sort;
  }
  return changes;
}

export function nextLessonSort(lessons: Row[]) {
  return Math.min(2147483647, Number(lessons.at(-1)?.sort ?? 0) + 10);
}

export function outlineSummary(lessons: Row[]) {
  const ready = lessons.filter((l) => l.ready);
  return {
    ready: ready.length,
    missing: lessons.length - ready.length,
    duration: ready.reduce((sum, l) => sum + Number(l.durationSec ?? 0), 0),
    unguided: lessons.filter(
      (l) =>
        !(Array.isArray(l.tips) && l.tips.length && Array.isArray(l.mistakes) && l.mistakes.length),
    ).length,
  };
}
export function timeLabel(value: unknown) {
  const seconds = Math.round(Number(value));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    : '—';
}
