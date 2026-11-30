import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import Client, {
  TextModerationPlusRequest,
  ImageModerationRequest,
  VideoModerationRequest,
  VideoModerationResultRequest,
  VoiceModerationRequest,
  VoiceModerationResultRequest,
} from '@alicloud/green20220302';
import { $OpenApiUtil } from '@alicloud/openapi-core';
import { RuntimeOptions, RetryOptions } from '@darabonba/typescript';
import { createHash } from 'node:crypto';
import { Env } from '../config/env';
import { Db } from './prisma';
import { Providers } from './providers';
import { Jobs } from '../jobs/jobs';
import type { ContentSafetyProvider } from './community-providers';
type Verdict = 'PASS' | 'REVIEW' | 'BLOCK';
type Part = { verdict: Verdict; reason: string; pending?: boolean };
type Body = { code?: number; data?: { riskLevel?: string; taskId?: string } };
export function safetyRisk(risk: unknown): Part {
  return risk === 'none'
    ? { verdict: 'PASS', reason: 'NO_RISK_DETECTED' }
    : risk === 'high'
      ? { verdict: 'BLOCK', reason: 'HIGH_RISK' }
      : {
          verdict: 'REVIEW',
          reason:
            typeof risk === 'string' && ['low', 'medium'].includes(risk)
              ? 'RISK_REQUIRES_REVIEW'
              : 'UNKNOWN_RESULT',
        };
}
const pending = (): Part => ({ verdict: 'REVIEW', reason: 'SCAN_PENDING', pending: true });
@Injectable()
export class AliyunSafety implements ContentSafetyProvider, OnApplicationBootstrap {
  private readonly client: Client | undefined;
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
  ) {
    if (env.get('CONTENT_SAFETY_MODE') === 'ALIYUN')
      this.client = new Client(
        new $OpenApiUtil.Config({
          accessKeyId: env.get('SAFETY_ACCESS_KEY_ID'),
          accessKeySecret: env.get('SAFETY_ACCESS_KEY_SECRET'),
          endpoint: 'green-cip.cn-shanghai.aliyuncs.com',
          protocol: 'https',
          regionId: 'cn-shanghai',
          retryOptions: new RetryOptions({ retryable: false }),
        }),
      );
    this.jobs.register('content-safety.cleanup', async () => {
      await this.db.client.contentSafetyTask.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('content-safety.cleanup', 86400000);
  }
  private runtime() {
    return new RuntimeOptions({
      connectTimeout: 1500,
      readTimeout: 4000,
    });
  }
  private service(kind: string) {
    return this.env.get('SAFETY_' + kind + '_SERVICE');
  }
  /** The SDK signs only fixed official API calls. No caller-provided endpoint or callback. */
  async request(
    kind: string,
    service: string,
    parameters: Record<string, string>,
    query = false,
  ): Promise<Body | undefined> {
    if (!this.client) throw Error('SAFETY_OFF');
    const p = { service, serviceParameters: JSON.stringify(parameters) },
      r = this.runtime();
    const response =
      kind === 'TEXT'
        ? await this.client.textModerationPlusWithOptions(new TextModerationPlusRequest(p), r)
        : kind === 'IMAGE'
          ? await this.client.imageModerationWithOptions(new ImageModerationRequest(p), r)
          : kind === 'VIDEO'
            ? query
              ? await this.client.videoModerationResultWithOptions(
                  new VideoModerationResultRequest(p),
                  r,
                )
              : await this.client.videoModerationWithOptions(new VideoModerationRequest(p), r)
            : query
              ? await this.client.voiceModerationResultWithOptions(
                  new VoiceModerationResultRequest(p),
                  r,
                )
              : await this.client.voiceModerationWithOptions(new VoiceModerationRequest(p), r);
    if (response.statusCode !== 200) throw Error('SAFETY_HTTP');
    return response.body;
  }
  private async part(
    requestId: string,
    kind: string,
    value: string,
    fileId?: string,
  ): Promise<Part> {
    const service = this.service(kind),
      id = createHash('sha256')
        .update(
          JSON.stringify([requestId, kind, value, service, this.env.get('SAFETY_ACCESS_KEY_ID')]),
        )
        .digest('hex'),
      db = this.db.client;
    let row = await db.contentSafetyTask.findUnique({ where: { id } });
    if (row) {
      if (row.status === 'COMPLETE' || row.status === 'FAILED')
        return { verdict: row.verdict as Verdict, reason: row.reason };
      if (
        (row.status === 'CREATING' && +row.updatedAt < Date.now() - 180000) ||
        +row.createdAt < Date.now() - 23 * 3600000
      ) {
        await db.contentSafetyTask.updateMany({
          where: { id, status: row.status },
          data: { status: 'FAILED', verdict: 'REVIEW', reason: 'SCAN_INTERRUPTED' },
        });
        return { verdict: 'REVIEW', reason: 'SCAN_INTERRUPTED' };
      }
      if (row.status !== 'PENDING' || !row.vendorTaskId || +row.updatedAt > Date.now() - 30000)
        return pending();
      if (
        !(
          await db.contentSafetyTask.updateMany({
            where: { id, status: 'PENDING', updatedAt: row.updatedAt },
            data: { updatedAt: new Date() },
          })
        ).count
      )
        return pending();
      try {
        const response = await this.request(kind, service, { taskId: row.vendorTaskId }, true);
        if (response?.code === 280) return pending();
        if (response?.code !== 200) throw Error('SAFETY_RESULT');
        const result = safetyRisk(response.data?.riskLevel);
        await db.contentSafetyTask.update({
          where: { id },
          data: { status: 'COMPLETE', ...result },
        });
        return result;
      } catch {
        // Query is read-only and can be retried later using the saved vendor task ID.
        return pending();
      }
    }
    try {
      row = await db.contentSafetyTask.create({
        data: {
          id,
          kind,
          service,
          fileId,
          status: 'CREATING',
          verdict: 'REVIEW',
          reason: 'SCAN_PENDING',
          expiresAt: new Date(Date.now() + 30 * 86400000),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return pending();
      throw error;
    }
    try {
      const parameters: Record<string, string> = { dataId: id };
      if (kind === 'TEXT') parameters.content = value;
      else {
        const file = await db.file.findFirst({ where: { id: fileId, status: 'READY' } });
        if (!file) throw Error('FILE_UNAVAILABLE');
        const url = await this.providers.storage.signGetUrl(file.bucket, file.objectKey, 3600);
        if (new URL(url).protocol !== 'https:') throw Error('MEDIA_NOT_PUBLICLY_REACHABLE');
        parameters[kind === 'IMAGE' ? 'imageUrl' : 'url'] = url;
      }
      const response = await this.request(kind, service, parameters);
      if (!response || ![200, 280].includes(response.code ?? 0)) throw Error('SAFETY_RESPONSE');
      if (kind === 'VIDEO' || kind === 'AUDIO') {
        if (!response.data?.taskId) throw Error('SAFETY_TASK_MISSING');
        await db.contentSafetyTask.update({
          where: { id },
          data: { status: 'PENDING', vendorTaskId: response.data.taskId },
        });
        return pending();
      }
      const result = safetyRisk(response.data?.riskLevel);
      await db.contentSafetyTask.update({ where: { id }, data: { status: 'COMPLETE', ...result } });
      return result;
    } catch {
      // Creation may have reached the supplier. Never blindly submit another paid task.
      const saved = await db.contentSafetyTask.findUnique({ where: { id } });
      if (saved?.status === 'PENDING' && saved.vendorTaskId) return pending();
      await db.contentSafetyTask.updateMany({
        where: { id, status: 'CREATING' },
        data: { status: 'FAILED', verdict: 'REVIEW', reason: 'SCAN_UNAVAILABLE' },
      });
      return { verdict: 'REVIEW', reason: 'SCAN_UNAVAILABLE' };
    }
  }
  async inspect(input: Parameters<ContentSafetyProvider['inspect']>[0]) {
    if (!this.client) return { provider: 'OFF', verdict: 'REVIEW' as const, reason: 'SAFETY_OFF' };
    const results: Part[] = [],
      files = [...new Set([...input.imageIds, ...(input.attachments ?? []).map((f) => f.fileId)])];
    if (input.text.length > 20000 || files.length > 20)
      return { provider: 'ALIYUN', verdict: 'REVIEW' as const, reason: 'INSPECTION_LIMIT' };
    const text = Array.from(input.text);
    // Keep HTTP work bounded for callers inside a business transaction; longer posts go to humans.
    if (text.length > 4000 || files.length > 4)
      return { provider: 'ALIYUN', verdict: 'REVIEW' as const, reason: 'MANUAL_LONG_CONTENT' };
    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += 1900)
      chunks.push(text.slice(i, Math.min(text.length, i + 2000)).join(''));
    results.push(
      ...(await Promise.all(chunks.map((chunk) => this.part(input.requestId, 'TEXT', chunk)))),
    );
    const textBlock = results.find((r) => r.verdict === 'BLOCK');
    if (textBlock) return { provider: 'ALIYUN', ...textBlock };
    results.push(
      ...(await Promise.all(
        files.map(async (id): Promise<Part> => {
          const f = await this.db.client.file.findFirst({ where: { id, status: 'READY' } });
          if (!f) return { verdict: 'REVIEW', reason: 'FILE_UNAVAILABLE' };
          const kind = f.mime.startsWith('image/')
            ? 'IMAGE'
            : f.mime.startsWith('video/')
              ? 'VIDEO'
              : f.mime.startsWith('audio/')
                ? 'AUDIO'
                : null;
          if (!kind) return { verdict: 'REVIEW', reason: 'UNSUPPORTED_MEDIA' };
          return this.part(input.requestId, kind, id, id);
        }),
      )),
    );
    const block = results.find((r) => r.verdict === 'BLOCK');
    if (block) return { provider: 'ALIYUN', ...block };
    const result = results.some((r) => r.pending)
      ? pending()
      : (results.find((r) => r.verdict === 'REVIEW') ?? {
          verdict: 'PASS' as const,
          reason: 'NO_RISK_DETECTED',
        });
    return { provider: 'ALIYUN', ...result };
  }
}
