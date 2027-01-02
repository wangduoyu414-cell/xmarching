import { ApiError, type Schemas } from '@xmarching/api-types';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

class TransferError extends Error {}
export type Drive = Schemas['DriveViewDto'];
export type Project = Schemas['DriveFileDto'];
export const MiB = 1024 * 1024;
export function storageSize(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return (
    new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(bytes) + ' ' + units[i]
  );
}
export const when = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export const retryKey = () => ({ 'Idempotency-Key': idempotencyKey() });
export function message(e: unknown) {
  if (e instanceof ApiError) {
    const reason = (e.details as { reason?: string } | undefined)?.reason;
    if (reason === 'DRIVE_QUOTA') return '剩余空间不足，请先清理文件或扩容。';
    if (reason === 'DRIVE_NAME') return '文件名过长或含特殊字符，请重新命名。';
    if (reason === 'DRIVE_DUPLICATE') return '已存在同名文件，请改名后再上传。';
    if (reason === 'DRIVE_PENDING_ORDER') return '已有待付款订单，请先支付或取消。';
    if (e.code === 'VERSION_CONFLICT') return '内容已变化，请刷新后重新确认。';
    if (e.code === 'FILE_TYPE_NOT_ALLOWED') return '请核对文件格式和扩展名，也可以先打包为 ZIP。';
    if (e.code === 'FILE_NOT_READY') return '文件还未传完整，请重新上传。';
  }
  if (e instanceof TransferError) return e.message;
  return errorText(e);
}
export function remove(id: string, version: number) {
  const header = retryKey();
  return call(() =>
    api.POST('/api/v1/me/drive/files/{id}/remove', {
      params: { path: { id }, header },
      body: { version },
    }),
  );
}
function send(
  file: File,
  policy: Schemas['UploadPolicyDto'],
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const data = new FormData();
  for (const [k, v] of Object.entries(policy.fields)) data.append(k, v);
  data.append('file', file, 'project');
  return new Promise<void>((resolve, reject) => {
    const req = new XMLHttpRequest();
    const cancel = () => req.abort();
    req.open('POST', policy.uploadUrl);
    req.timeout = 900000;
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.min(99, Math.floor((e.loaded / e.total) * 100)));
    };
    req.onerror = req.ontimeout = () => reject(new TransferError('上传中断，请检查网络后重试。'));
    req.onabort = () => reject(new TransferError('已取消上传。'));
    req.onload = () =>
      req.status >= 200 && req.status < 300
        ? resolve()
        : reject(new TransferError('存储服务未接收文件，请重试。'));
    req.onloadend = () => signal.removeEventListener('abort', cancel);
    signal.throwIfAborted();
    signal.addEventListener('abort', cancel, { once: true });
    req.send(data);
  });
}
function pause(seconds: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, seconds * 1000);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}
async function reserve(
  file: File,
  signal: AbortSignal,
  progress: (n: number, wait?: number) => void,
) {
  const header = retryKey();
  const submit = () =>
    call(() =>
      api.POST('/api/v1/me/drive/uploads', {
        params: { header },
        body: { name: file.name, size: file.size },
      }),
    );
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await submit();
    } catch (e) {
      if (
        !(e instanceof ApiError) ||
        e.code !== 'RATE_LIMITED' ||
        !e.retryAfter ||
        e.retryAfter > 60 ||
        attempt >= 2
      )
        throw e;
      progress(0, e.retryAfter);
      await pause(e.retryAfter, signal);
      progress(0);
    }
  }
}
export async function upload(
  file: File,
  drive: Drive,
  signal: AbortSignal,
  progress: (n: number, wait?: number) => void,
) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!file.size || !file.name.includes('.') || !drive.formats.includes(ext))
    throw new TransferError('请选择支持的非空工程文件。');
  if (file.size > drive.maxFileMiB * MiB) throw new TransferError('文件超出单个文件大小上限。');
  const policy = await reserve(file, signal, progress);
  try {
    await send(file, policy, signal, progress);
    signal.throwIfAborted();
    progress(100);
    const path = { id: policy.fileId };
    return await call(() => api.POST('/api/v1/me/drive/files/{id}/complete', { params: { path } }));
  } catch (e) {
    await remove(policy.fileId, 0).catch(() => undefined);
    throw e;
  }
}
