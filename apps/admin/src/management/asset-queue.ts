import { ApiError } from '@xmarching/api-types';
import { UploadError, type UploadPolicy } from '../content/upload-transfer';

export type AssetPurpose = 'CONTENT_IMAGE' | 'BANNER_IMAGE' | 'QR_CODE' | 'DOCUMENT';
export type UploadPhase =
  'ready' | 'invalid' | 'signing' | 'sending' | 'verifying' | 'failed' | 'done';
export type UploadIssue =
  | 'empty'
  | 'name'
  | 'type'
  | 'size'
  | 'access'
  | 'network'
  | 'uncertain'
  | 'limited'
  | 'storage'
  | 'cancelled'
  | 'timeout';
export type AssetEntry = {
  key: number;
  file: File | { name: string; size: number; savedId: string };
  phase: UploadPhase;
  issue?: UploadIssue;
  resume?: UploadPolicy;
  verificationId?: string;
};

export function savedAsset(entry: AssetEntry, savedId: string): AssetEntry {
  const { name, size } = entry.file;
  return {
    key: entry.key,
    file: { name, size, savedId },
    phase: 'done',
    issue: undefined,
    resume: undefined,
    verificationId: undefined,
  };
}

export function uploadFailure(
  error: unknown,
  signal: AbortSignal,
  verificationId?: string,
  resume?: UploadPolicy,
): Pick<AssetEntry, 'phase' | 'issue' | 'verificationId' | 'resume'> {
  const status =
    error instanceof ApiError || error instanceof UploadError ? error.status : undefined;
  let issue: UploadIssue;
  if (status === 429) issue = 'limited';
  else if (status === 401 || status === 403)
    issue = error instanceof UploadError ? 'storage' : 'access';
  else if (error instanceof ApiError && error.code === 'FILE_TYPE_NOT_ALLOWED') issue = 'type';
  else if (error instanceof ApiError && error.code === 'FILE_TOO_LARGE') issue = 'size';
  else if (verificationId) issue = 'uncertain';
  else if (signal.aborted) issue = signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled';
  else issue = 'network';
  const invalid = issue === 'type' || issue === 'size';
  return {
    phase: invalid ? 'invalid' : 'failed',
    issue,
    verificationId: invalid ? undefined : verificationId,
    resume: invalid || verificationId || status ? undefined : resume,
  };
}

export function pauseAfterFailure(issue: UploadIssue | undefined, signal: AbortSignal) {
  return signal.aborted || issue === 'limited' || issue === 'access' || issue === 'storage';
}

export function assetEntry(key: number, file: File, purpose: AssetPurpose): AssetEntry {
  const accepted =
    purpose === 'DOCUMENT'
      ? ['application/pdf']
      : [
          'image/jpeg',
          'image/png',
          'image/webp',
          ...(purpose === 'CONTENT_IMAGE' ? ['image/gif'] : []),
        ];
  let issue: UploadIssue | undefined;
  if (!file.size) issue = 'empty';
  else if (!file.name.trim() || [...file.name].length > 255) issue = 'name';
  else if (!accepted.includes(file.type)) issue = 'type';
  return {
    key,
    file,
    phase: issue ? 'invalid' : 'ready',
    issue,
    resume: undefined,
    verificationId: undefined,
  };
}

export function queueStats(entries: AssetEntry[]) {
  const count = (phase: UploadPhase) => entries.filter((entry) => entry.phase === phase).length;
  const done = count('done'),
    failed = count('failed'),
    invalid = count('invalid');
  return {
    done,
    failed,
    invalid,
    ready: count('ready'),
    total: entries.length,
    processed: done + failed + invalid,
  };
}

export function attemptEntries(entries: AssetEntry[], retry: boolean) {
  return entries.filter(
    (entry): entry is AssetEntry & { file: File } =>
      entry.phase === (retry ? 'failed' : 'ready') && !('savedId' in entry.file),
  );
}

export function byteLabel(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return Number((bytes / 1024).toFixed(1)) + ' KB';
  return Number((bytes / 1024 ** 2).toFixed(2)) + ' MB';
}

export function createThumbnailQueue() {
  const waiting = new Set<() => Promise<void>>();
  let active = 0;
  const finish = () => {
    active--;
    start();
  };
  function start() {
    while (active < 2 && waiting.size) {
      const load = waiting.values().next().value!;
      waiting.delete(load);
      active++;
      void load().then(finish, finish);
    }
  }
  return {
    add(load: () => Promise<void>) {
      waiting.add(load);
      start();
    },
    remove(load: () => Promise<void>) {
      waiting.delete(load);
    },
  };
}
