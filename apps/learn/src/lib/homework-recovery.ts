import { ApiError } from '@xmarching/api-types';
import type { Homework } from './homework';

// 离线时让操作立即失败，禁止 QueryClient 在联网后恢复写请求。
export const homeworkAction = { networkMode: 'always', retry: false, gcTime: 0 } as const;

export async function recheckHomeworkAccess(
  signal: AbortSignal,
  assertSession: () => Promise<void>,
  refresh: (signal: AbortSignal) => Promise<void>,
) {
  signal.throwIfAborted();
  await assertSession();
  signal.throwIfAborted();
  await refresh(signal);
  signal.throwIfAborted();
  await assertSession();
  signal.throwIfAborted();
}

export function temporaryHomeworkError(error: unknown) {
  return (
    error instanceof ApiError &&
    error.code !== 'FEATURE_DISABLED' &&
    ((error.status === 0 && error.code === 'NETWORK_ERROR') ||
      [408, 429, 500, 502, 503, 504].includes(error.status))
  );
}

export function recordingDraftKey(actorId: string, homework: Homework) {
  return JSON.stringify([
    actorId,
    homework.id,
    homework.version,
    homework.kind,
    homework.scopeType,
    homework.scopeId,
    homework.sectionCode,
    homework.dueAt,
    homework.status,
    homework.submissionId,
    homework.submissionStatus,
    homework.submissionExpired,
    homework.requiresRecordingConsent,
    homework.recordingConsent,
    homework.mediaEnabled,
    homework.viewers,
    homework.retentionDays,
  ]);
}
