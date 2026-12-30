import { describe, expect, it } from 'vitest';
import { ApiError } from '@xmarching/api-types';
import {
  checkTransfer,
  reusablePolicy,
  transferFile,
  type UploadPolicy,
} from '../content/upload-transfer';
import {
  assetEntry,
  attemptEntries,
  byteLabel,
  createThumbnailQueue,
  pauseAfterFailure,
  queueStats,
  savedAsset,
  uploadFailure,
  type AssetEntry,
} from './asset-queue';

describe('素材上传队列', () => {
  const now = Date.now();
  const policy: UploadPolicy = {
    fileId: 'pending-image',
    uploadUrl: 'data:text/plain,uploaded',
    method: 'POST',
    fields: {},
    expiresAt: new Date(now + 60000).toISOString(),
  };
  it.each([401, 403, 429])('对象存储和后台返回 %d 均暂停，并区分失败原因', (status) => {
    const signal = new AbortController().signal;
    const response = new Response(null, { status });
    const storageError = () => {
      try {
        checkTransfer(response);
      } catch (error) {
        return error;
      }
      throw new Error('Missing upload failure');
    };
    const rejected = uploadFailure(storageError(), signal, undefined, policy);
    expect(rejected.issue).toBe(status === 429 ? 'limited' : 'storage');
    expect(rejected.resume).toBeUndefined();
    expect(pauseAfterFailure(rejected.issue, signal)).toBe(true);
    const apiFailure = uploadFailure(ApiError.fromResponse(response, {}), signal, policy.fileId);
    expect(apiFailure.issue).toBe(status === 429 ? 'limited' : 'access');
    expect(apiFailure.verificationId).toBe(policy.fileId);
    expect(pauseAfterFailure(apiFailure.issue, signal)).toBe(true);
  });
  it('直传中止或超时后可复用有效签名，替换或核验阶段禁止回到旧传输', async () => {
    const image = new File(['jpg'], 'cover.jpg', { type: 'image/jpeg' });
    const expired = AbortSignal.timeout(5);
    await new Promise<void>((resolve) => expired.addEventListener('abort', () => resolve()));
    for (const signal of [AbortSignal.abort(), expired]) {
      await expect(transferFile(image, policy, signal)).rejects.toBe(signal.reason);
      const result = uploadFailure(signal.reason, signal, undefined, policy);
      expect(result.issue).toBe(signal === expired ? 'timeout' : 'cancelled');
      expect(pauseAfterFailure(result.issue, signal)).toBe(true);
      expect(reusablePolicy(result.resume, now)).toBe(policy);
      expect(reusablePolicy(result.resume, now + 60000)).toBeUndefined();
      const replaced = {
        ...result,
        ...assetEntry(1, new File([image], 'next.jpg', { type: image.type }), 'CONTENT_IMAGE'),
      };
      expect(replaced.resume).toBeUndefined();
      const verifying = uploadFailure(signal.reason, signal, policy.fileId, policy);
      expect(verifying.issue).toBe('uncertain');
      expect(verifying.resume).toBeUndefined();
      expect(verifying.verificationId).toBe(policy.fileId);
    }
    await expect(
      transferFile(image, policy, new AbortController().signal),
    ).resolves.toBeUndefined();
  });
  it('逐项检查空文件、用途和文件名，同名文件分别处理', () => {
    const image = new File(['jpeg'], 'cover.jpg', { type: 'image/jpeg' });
    const gif = new File(['GIF89a'], 'cover.gif', { type: 'image/gif' });
    const pdf = new File(['%PDF'], 'guide.pdf', { type: 'application/pdf' });
    expect(
      assetEntry(1, new File([], 'cover.jpg', { type: 'image/jpeg' }), 'CONTENT_IMAGE').issue,
    ).toBe('empty');
    expect(
      assetEntry(2, new File([image], 'a'.repeat(256), { type: 'image/jpeg' }), 'BANNER_IMAGE')
        .issue,
    ).toBe('name');
    expect(assetEntry(3, gif, 'CONTENT_IMAGE').phase).toBe('ready');
    expect(assetEntry(4, gif, 'QR_CODE').issue).toBe('type');
    expect(assetEntry(5, gif, 'BANNER_IMAGE').issue).toBe('type');
    expect(assetEntry(6, pdf, 'DOCUMENT').phase).toBe('ready');
    expect(assetEntry(7, pdf, 'CONTENT_IMAGE').issue).toBe('type');
    expect(assetEntry(8, image, 'DOCUMENT').phase).toBe('invalid');
    expect(byteLabel(2048)).toBe('2 KB');
  });
  it('只重试失败项，成功、需更换和暂停的待传项不会重发', () => {
    const file = new File(['jpg'], 'sample.jpg', { type: 'image/jpeg' });
    const queue: AssetEntry[] = [
      { key: 1, file, phase: 'done' },
      { key: 2, file, phase: 'failed', verificationId: 'pending', issue: 'uncertain' },
      { key: 3, file, phase: 'invalid', issue: 'type' },
      assetEntry(4, file, 'BANNER_IMAGE'),
    ];
    expect(queueStats(queue)).toEqual({
      done: 1,
      failed: 1,
      invalid: 1,
      ready: 1,
      total: 4,
      processed: 3,
    });
    expect(attemptEntries(queue, true)).toEqual([queue[1]]);
    expect(attemptEntries(queue, false)).toEqual([queue[3]]);
    expect(
      attemptEntries(
        queue.map((item) => ({ ...item, phase: 'done' })),
        true,
      ),
    ).toHaveLength(0);
  });
  it('已确认的素材只保留文件名、大小和编号，失败项保留原始文件与核验编号', () => {
    const file = new File(['jpg'], 'cover.jpg', { type: 'image/jpeg' });
    const incomplete: AssetEntry = {
      ...assetEntry(1, file, 'CONTENT_IMAGE'),
      phase: 'failed',
      issue: 'uncertain',
      verificationId: 'confirmed-file',
    };
    const confirmed = savedAsset(incomplete, 'confirmed-file');
    expect(confirmed.file).not.toBeInstanceOf(File);
    expect(confirmed.file).toEqual({ name: 'cover.jpg', size: 3, savedId: 'confirmed-file' });
    expect(confirmed.phase).toBe('done');
    expect(confirmed.verificationId).toBeUndefined();
    expect(confirmed.issue).toBeUndefined();
    expect(savedAsset({ ...incomplete, resume: policy }, 'confirmed-file').resume).toBeUndefined();
    const retry = attemptEntries(
      [confirmed, { ...incomplete, key: 2, verificationId: 'pending-file' }],
      true,
    );
    expect(retry).toHaveLength(1);
    expect(retry[0].file).toBe(file);
    expect(retry[0].verificationId).toBe('pending-file');
  });
  it('最多同时读取两份预览，移除未开始的项目会释放队列', async () => {
    const queue = createThumbnailQueue();
    const read: number[] = [];
    let active = 0;
    let peak = 0;
    await new Promise<void>((resolve) => {
      const jobs = Array.from({ length: 12 }, (_, index) => async () => {
        active++;
        peak = Math.max(peak, active);
        const file = new File([String(index)], index + '.txt');
        read.push(Number(await file.text()));
        active--;
        if (read.length === 11) resolve();
      });
      jobs.forEach(queue.add);
      queue.remove(jobs[5]);
    });
    expect(peak).toBe(2);
    expect(active).toBe(0);
    expect(read.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
  });
});
