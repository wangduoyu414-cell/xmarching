/**
 * 作业（10 号计划 WP2.11、09 §4.2）：录像或录音，老师按拍点评，和看片会共用同一套点评层。
 * 作业允许教师退回一次，录音录像遵循本次作业的范围和保存期限。
 */
import type { ResponseData } from '@xmarching/api-types';
import { api, call } from './client';

export type Homework = ResponseData<'/api/v1/homework/{id}', 'get'>;
export type Submission = ResponseData<'/api/v1/homework-submissions/{id}', 'get'>;
export type Review = ResponseData<
  '/api/v1/homework-submissions/{id}/comments',
  'get'
>['items'][number];
export type SubmissionMedia = ResponseData<'/api/v1/homework-submissions/{id}/media', 'get'>;

type RecordingRules = {
  recordingConsent?: string;
  viewers?: string;
  retentionDays?: number;
  mediaEnabled?: boolean;
};

export function recordingTermsKnown(task: RecordingRules) {
  return (
    task.mediaEnabled === true &&
    (task.viewers === 'TEAM' || task.viewers === 'TEAM_TEACHERS') &&
    Boolean(task.retentionDays && task.retentionDays > 0)
  );
}

export function recordingAllowed(task: RecordingRules) {
  if (task.mediaEnabled === false) return false;
  if (task.recordingConsent == null) return true;
  return task.recordingConsent === 'APPROVED' && recordingTermsKnown(task);
}

export function recordingScope(task: RecordingRules) {
  const viewers =
    task.viewers === 'TEAM'
      ? '本次作业范围内的成员和老师也能查看。'
      : task.viewers === 'TEAM_TEACHERS'
        ? '有权点评作业的老师能查看。'
        : task.viewers === 'PRIVATE'
          ? '仅本人可见，老师无法在线点评。'
          : '可见范围以当前作业设置为准。';
  return viewers + (task.retentionDays ? '保存 ' + task.retentionDays + ' 天。' : '');
}

export const HOMEWORK_KIND: Record<Homework['kind'], string> = {
  VIDEO: '录像',
  AUDIO: '录音',
  CHECKIN: '打卡',
};

export const SUBMISSION_STATUS: Record<Submission['status'], string> = {
  SUBMITTED: '已交，等老师点评',
  GRADED: '老师已点评',
  RETURNED: '老师退回了',
};

/** 乐团名在部分接口里还是多语言对象（FR-26），先取简体中文 */
export function localText(value: string | Record<string, string> | null | undefined) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  return value['zh-CN'] ?? Object.values(value)[0] ?? null;
}

const DUE = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

export function isPastDue(dueAt: string, now = Date.now()): boolean {
  // 无效日期返回 false：+new Date(坏字符串) 是 NaN，NaN <= now 为 false。
  // 这是有意的（更安全）：坏数据不当成已过期，宁可先当未过期显示，也不误判成已截止。
  return +new Date(dueAt) <= now;
}

/** 11月30日周日 20:00 截止；过了就写“已截止” */
export function dueText(dueAt: string, now = Date.now()): string {
  const due = new Date(dueAt);
  if (+due <= now) return `已截止（${DUE.format(due)}）`;
  const hours = (+due - now) / 3_600_000;
  // 不足 24 小时封顶 23：23.6 小时四舍五入会成 24，但还没到“只写时刻”的分支，不说“还剩 24 小时”
  if (hours < 24)
    return `还剩 ${Math.min(23, Math.max(1, Math.round(hours)))} 小时 · ${DUE.format(due)} 截止`;
  return `${DUE.format(due)} 截止`;
}

/** mm:ss，点评锚点和录音时长用 */
export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** 上传文件的类型：浏览器录的常带编码参数（audio/webm;codecs=opus），后端只认主类型 */
export function baseType(type: string): string {
  return type.split(';')[0].trim().toLowerCase();
}

export const MAX_VIDEO_BYTES = 1024 ** 3;

export class UploadError extends Error {}

/**
 * 上传作业录像、录音：要签名 → 直传对象存储（带进度）→ 通知后端核验。
 * 用 XMLHttpRequest 是为了拿到上传进度，录像动辄几十 MB。
 */
export async function uploadMedia(
  file: Blob,
  fileName: string,
  onProgress: (ratio: number) => void,
  /** 学生交的录像录音用 HOMEWORK_MEDIA，老师的语音点评用 HOMEWORK_FEEDBACK，云合奏分轨用 CLOUD_BAND_MEDIA，测评音频用 ASSESSMENT_AUDIO */
  purpose:
    | 'PRACTICE_VIDEO'
    | 'HOMEWORK_IMAGE'
    | 'HOMEWORK_MEDIA'
    | 'HOMEWORK_FEEDBACK'
    | 'VERIFICATION_EVIDENCE'
    | 'OPPORTUNITY_ATTACHMENT'
    | 'MATCHING_ATTACHMENT'
    | 'ORG_PRODUCT_IMAGE'
    | 'MARKET_ASSET'
    | 'CLOUD_BAND_MEDIA'
    | 'ASSESSMENT_AUDIO' = 'HOMEWORK_MEDIA',
  homeworkId?: string,
  /** Recheck the owning account at each asynchronous upload boundary. */
  assertSession?: () => Promise<void>,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  await assertSession?.();
  const contentType = baseType(file.type) || 'application/octet-stream';
  const policy = await call(() =>
    api.POST('/api/v1/uploads/policy', {
      signal,
      body: {
        fileName,
        contentType,
        size: file.size,
        purpose,
        ...((purpose === 'HOMEWORK_MEDIA' || purpose === 'HOMEWORK_FEEDBACK') && homeworkId
          ? { homeworkId }
          : {}),
      },
    }),
  );
  await assertSession?.();
  const form = new FormData();
  for (const [key, value] of Object.entries(policy.fields)) form.append(key, value);
  // 对象存储要求文件是表单的最后一项
  form.append('file', file, fileName);
  await new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.open(policy.method, policy.uploadUrl);
    const abort = () => xhr.abort();
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    xhr.onloadend = () => signal?.removeEventListener('abort', abort);
    signal?.addEventListener('abort', abort, { once: true });
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new UploadError(`upload ${xhr.status}`));
    xhr.onerror = () => reject(new UploadError('network'));
    xhr.send(form);
  });
  signal?.throwIfAborted();
  await assertSession?.();
  const done = await call(() =>
    api.POST('/api/v1/uploads/{fileId}/complete', {
      signal,
      params: { path: { fileId: policy.fileId } },
    }),
  );
  return done.id;
}
