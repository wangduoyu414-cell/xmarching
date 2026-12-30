import type { ResponseData } from '@xmarching/api-types';
import { api, call } from './client';

export type UploadedFile = ResponseData<'/api/v1/uploads/{fileId}/complete', 'post'>;
type UploadPurpose = 'AVATAR' | 'REGISTRATION_ATTACHMENT';
type UploadTask = { signal: AbortSignal; assertCurrent: () => void };

/** 文件传到对象存储失败（网络中断等）；接口返回的错误仍是 ApiError */
export class UploadError extends Error {}

/**
 * 上传文件：向后端要签名 → 直接传到对象存储 → 通知后端核验。
 * 只有核验通过（complete）的文件才能被资料、报名等引用（P1 交接单“前端联调”）。
 */
export async function uploadFile(
  file: File,
  purpose: UploadPurpose,
  task?: UploadTask,
): Promise<UploadedFile> {
  const policy = await call(() => {
    task?.assertCurrent();
    return api.POST('/api/v1/uploads/policy', {
      signal: task?.signal,
      body: {
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        purpose,
      },
    });
  });
  task?.assertCurrent();
  const form = new FormData();
  for (const [key, value] of Object.entries(policy.fields)) form.append(key, value);
  // 对象存储要求文件是表单的最后一项
  form.append('file', file);
  let response: Response;
  try {
    response = await fetch(policy.uploadUrl, {
      method: policy.method,
      body: form,
      signal: task?.signal,
    });
  } catch {
    task?.assertCurrent();
    throw new UploadError('network');
  }
  if (!response.ok) throw new UploadError(`upload ${response.status}`);
  const result = await call(() => {
    task?.assertCurrent();
    return api.POST('/api/v1/uploads/{fileId}/complete', {
      signal: task?.signal,
      params: { path: { fileId: policy.fileId } },
    });
  });
  task?.assertCurrent();
  if (result.id !== policy.fileId) throw new UploadError('invalid upload');
  return result;
}
