import type { ResponseData } from '@xmarching/api-types';

export type UploadPolicy = ResponseData<'/api/admin/v1/uploads/policy', 'post'>;

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export function reusablePolicy(policy: UploadPolicy | undefined, now: number) {
  return policy && Date.parse(policy.expiresAt) > now ? policy : undefined;
}

export function checkTransfer(response: Response) {
  if (!response.ok) throw new UploadError(`upload ${response.status}`, response.status);
}

export async function transferFile(file: File, policy: UploadPolicy, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const form = new FormData();
  for (const [key, value] of Object.entries(policy.fields)) form.append(key, value);
  // Object storage requires the file to be the last form field.
  form.append('file', file);
  const response = await fetch(policy.uploadUrl, { method: policy.method, body: form, signal });
  checkTransfer(response);
  signal?.throwIfAborted();
}
