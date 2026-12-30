import type { components } from '@xmarching/api-types';

type QueueItem = Pick<
  components['schemas']['OpsTaskDto'],
  'id' | 'version' | 'status' | 'source' | 'priority' | 'slaDueAt' | 'availableActions'
>;

export function exportSelection(tasks: QueueItem[], now: number) {
  return {
    format: 'xmarching.inbox.v1',
    batch: crypto.randomUUID(),
    expiresAt: new Date(now + 30 * 60 * 1000).toISOString(),
    tasks: tasks.map(({ source, priority, slaDueAt, status }, index) => ({
      row: index + 1,
      source,
      priority,
      slaDueAt,
      status,
    })),
  };
}

export function readSuggestion(
  text: string,
  job: ReturnType<typeof exportSelection>,
  now: number,
): number[] {
  if (now >= Date.parse(job.expiresAt)) throw new Error('本批清单已过期，请重新导出。');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('文件无法读取，请选择本机整理后生成的 JSON。');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('format' in value) ||
    value.format !== 'xmarching.inbox.selection.v1' ||
    !('batch' in value) ||
    value.batch !== job.batch
  ) {
    throw new Error('文件与本批清单不匹配，请选择最新的勾选建议。');
  }
  if (
    Object.keys(value).length !== 3 ||
    !('rows' in value) ||
    !Array.isArray(value.rows) ||
    value.rows.length > job.tasks.length ||
    new Set(value.rows).size !== value.rows.length ||
    !value.rows.every(
      (r: unknown) =>
        typeof r === 'number' && Number.isInteger(r) && r >= 1 && r <= job.tasks.length,
    )
  ) {
    throw new Error('建议包含重复行、范围外的行号或多余字段，请重新整理。');
  }
  return value.rows;
}

export function verifySelection<T extends QueueItem>(
  snapshot: T[],
  current: T[],
  rows: number[],
): T[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  return rows.map((row) => {
    const before = snapshot[row - 1];
    const item = before && byId.get(before.id);
    if (
      !item ||
      item.version !== before.version ||
      item.status !== before.status ||
      !item.availableActions.length
    ) {
      throw new Error('清单中有待办已变更、移出本页或不可处理。请核对列表后重新导出。');
    }
    return item;
  });
}
