import { api, call } from './client';
import type { WorkScope } from './teach';

type ReadPage<T> = (page: number) => Promise<{ items: T[]; total: number }>;

class ListChanged extends Error {
  constructor() {
    super('列表已变化，请刷新重试。');
  }
}

export async function collectPages<T extends { id: string }>(
  get: ReadPage<T>,
  signal?: AbortSignal,
  mode: 'deduplicate' | 'complete' = 'deduplicate',
) {
  const rows = new Map<string, T>();
  let count = 0;
  let total: number | undefined;
  for (let page = 1; ; page++) {
    signal?.throwIfAborted();
    const result = await get(page);
    signal?.throwIfAborted();
    total ??= result.total;
    const before = rows.size;
    for (const item of result.items) rows.set(item.id, item);
    count += result.items.length;
    if (mode === 'complete' && (result.total !== total || count !== rows.size || count > total))
      throw new ListChanged();
    if (count >= result.total) break;
    if (rows.size === before) throw new ListChanged();
  }
  return { items: [...rows.values()], total: rows.size };
}

export async function collectHomeworkPages<T extends { id: string }>(
  get: ReadPage<T>,
  signal?: AbortSignal,
) {
  try {
    return await collectPages(get, signal, 'complete');
  } catch (error) {
    if (!(error instanceof ListChanged)) throw error;
    return collectPages(get, signal, 'complete');
  }
}

export const myTasks = (teamId?: string, signal?: AbortSignal) =>
  collectHomeworkPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/me/homework', {
          params: { query: { teamId, status: 'OPEN', pageSize: 100, page } },
          signal,
        }),
      ),
    signal,
  );

export const managedTasks = (scope: WorkScope, signal?: AbortSignal) =>
  collectHomeworkPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/manage/homework', {
          params: {
            query: {
              ...(scope.type === 'TEAM' ? { teamId: scope.id } : { campId: scope.id }),
              pageSize: 100,
              page,
            },
          },
          signal,
        }),
      ),
    signal,
  );

export const submissionReviews = (id: string, signal?: AbortSignal) =>
  collectHomeworkPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/comments', {
          params: { path: { id }, query: { pageSize: 100, page } },
          signal,
        }),
      ),
    signal,
  );

export const submissionsFor = (
  homeworkId?: string,
  pending = false,
  signal?: AbortSignal,
  scope?: WorkScope,
  followUp?: 'SECTION' | 'IN_PERSON',
) =>
  collectHomeworkPages(
    (page) =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: {
            query: {
              homeworkId,
              ...(scope
                ? scope.type === 'TEAM'
                  ? { teamId: scope.id }
                  : { campId: scope.id }
                : {}),
              ...(followUp ? { followUp } : {}),
              ...(pending ? { status: 'SUBMITTED' as const } : {}),
              pageSize: 100,
              page,
            },
          },
          signal,
        }),
      ),
    signal,
  );

type Assignment = {
  dueAt: string;
  submissionStatus?: string | null;
  recordingConsent?: string | null;
};
export function actionableTasks<T extends Assignment>(items: readonly T[], now = Date.now()) {
  const rank = (h: T) => (h.submissionStatus === 'RETURNED' ? 0 : !h.submissionStatus ? 1 : 2);
  return items
    .filter(
      (h) =>
        Date.parse(h.dueAt) > now &&
        h.submissionStatus !== 'GRADED' &&
        h.recordingConsent !== 'OFFLINE_DONE',
    )
    .sort((a, b) => rank(a) - rank(b) || Date.parse(a.dueAt) - Date.parse(b.dueAt));
}
export function taskLabel(status?: string | null, recordingConsent?: string | null) {
  if (recordingConsent === 'OFFLINE_DONE') return '示范已确认';
  if (recordingConsent === 'OFFLINE') return '线下示范';
  if (recordingConsent === 'PENDING') return '等家长确认';
  if (recordingConsent === 'REQUIRED' && (!status || status === 'RETURNED')) return '需家长确认';
  return status === 'RETURNED'
    ? '要重交'
    : status === 'GRADED'
      ? '已点评'
      : status
        ? '已交'
        : '待交';
}
