/** 老师点评提效（B10）：慢放与“保存并批下一份”的纯逻辑 */

export const PLAYBACK_RATES = [0.5, 0.75, 1] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

/**
 * 媒体当前位置（毫秒）。`currentTime` 是媒体时间，不随倍速变化：0.5× 下播放 4 秒，画面只前进 2 秒，
 * 标注就记在这 2 秒处，学生端按 1× 播放时在同一拍显示。所以点评时间一律取它，不要用墙钟时间推算。
 */
export function mediaMs(currentTimeSeconds: number): number {
  return Number.isFinite(currentTimeSeconds) ? Math.round(currentTimeSeconds * 1000) : 0;
}

const RATE_KEY = 'xm.review.playbackRate';

/** 本标签页里老师上次选的速度，连着批下一份时沿用；读不到或不在三档里就是 1× */
export function savedRate(storage: Pick<Storage, 'getItem'> | undefined): PlaybackRate {
  try {
    const value = Number(storage?.getItem(RATE_KEY));
    return PLAYBACK_RATES.find((r) => r === value) ?? 1;
  } catch {
    return 1;
  }
}

export function saveRate(storage: Pick<Storage, 'setItem'> | undefined, rate: number): void {
  if (!PLAYBACK_RATES.some((r) => r === rate)) return;
  try {
    storage?.setItem(RATE_KEY, String(rate));
  } catch {
    // 隐私模式等存不了时，只是下一份回到 1×
  }
}

type Pending = { id: string; status: string; submittedAt: string; attempt?: number };

/** 保留每个学生在同一作业的最后一次提交，避免把已重交的学生再次列入“待重交”。 */
export function latestAttempts<T extends Pending & { userId: string; homeworkId: string }>(
  items: readonly T[],
) {
  const people = new Map<string, T>();
  for (const row of items) {
    const key = row.homeworkId + ':' + row.userId;
    const seen = people.get(key);
    if (
      !seen ||
      (seen.attempt ?? 1) < (row.attempt ?? 1) ||
      (seen.attempt === row.attempt && before(seen, row))
    )
      people.set(key, row);
  }
  return [...people.values()].sort(pendingOrder);
}

export function pendingOrder(a: Pending, b: Pending) {
  const rank = (item: Pending) =>
    item.status === 'SUBMITTED' ? (item.attempt === 2 ? 0 : 1) : item.status === 'RETURNED' ? 2 : 3;
  return rank(a) - rank(b) || (before(a, b) ? -1 : before(b, a) ? 1 : 0);
}

const before = (a: Pick<Pending, 'id' | 'submittedAt'>, b: Pick<Pending, 'id' | 'submittedAt'>) =>
  a.submittedAt < b.submittedAt || (a.submittedAt === b.submittedAt && a.id < b.id);

/**
 * 同一作业里的下一份待点评：按交上来的先后，取当前这份之后的第一份；后面没有就从最早的找起，
 * 保证跳过的也不会落下；都批完了返回 null。当前这份不必在列表里（已评过、或列表只取了待点评）。
 */
export function nextToReview(
  items: readonly Pending[],
  current: Pick<Pending, 'id' | 'submittedAt'>,
): string | null {
  const pending = items
    .filter((s) => s.status === 'SUBMITTED' && s.id !== current.id)
    .sort(pendingOrder);
  const priority = pending.filter((row) => row.attempt === 2);
  const group = priority.length ? priority : pending;
  return (group.find((s) => before(current, s)) ?? group[0])?.id ?? null;
}
