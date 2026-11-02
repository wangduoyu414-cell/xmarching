import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Jobs } from '../../jobs/jobs';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma, Work } from '../../generated/prisma/client';
import { ContentCatalog } from '../content/catalog';
import { TranslationStore } from '../content/translation-store';
import { StoredVideo, VideoCallbackDto, VideoUploadDto } from './review.dto';
@Injectable()
export class Videos implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly catalog: ContentCatalog,
    private readonly changes: TranslationStore,
    private readonly audit: Audit,
  ) {
    jobs.register('vod.pollTranscoding', () => this.poll());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('vod.pollTranscoding', 600000);
  }
  async upload(id: string, input: VideoUploadDto, actor: AuditActor) {
    // Validate existence before allocating a provider upload; the row lock then serializes replacements.
    await this.catalog.row('WORK', id);
    const auth = await this.providers.vod.createUploadAuth({ title: id, ...input });
    let saved: Work;
    try {
      saved = await this.db.client.$transaction(async (tx) => {
        const old = await this.catalog.row('WORK', id, tx, true);
        if (old.deletedAt) throw new BizException('NOT_FOUND');
        const before = old.video as unknown as StoredVideo;
        const video: StoredVideo = {
          provider: this.env.get('VOD_PROVIDER'),
          videoId: auth.videoId,
          status: 'UPLOADING',
          uploadStartedAt: new Date().toISOString(),
          pendingDeleteIds: [
            ...new Set([
              ...(before.pendingDeleteIds ?? []),
              ...(before.videoId ? [before.videoId] : []),
            ]),
          ],
        };
        const row = await tx.work.update({
          where: { id: old.id },
          data: {
            video: video as unknown as Prisma.InputJsonValue,
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'work.video.upload',
            resourceType: 'works',
            resourceId: row.id,
            before: old.video,
            after: video,
          },
          tx,
        );
        return row;
      });
    } catch (error) {
      await this.providers.vod.deleteVideo(auth.videoId).catch(() => undefined);
      throw error;
    }
    await this.changes.changed('WORK', saved);
    return { provider: this.env.get('VOD_PROVIDER'), ...auth };
  }
  async callback(headers: Record<string, string>, rawBody: string, input: VideoCallbackDto) {
    if (!this.providers.vod.verifyCallback(headers, rawBody))
      throw new BizException('UNAUTHENTICATED');
    const work = await this.db.client.work.findFirst({
      where: { deletedAt: null, video: { path: '$.videoId', equals: input.videoId } },
    });
    if (!work) return;
    const info =
      input.status === 'READY' ? await this.providers.vod.getVideoInfo(input.videoId) : {};
    await this.apply(work.id, input.videoId, { ...info, status: input.status });
  }
  private async apply(
    id: string,
    videoId: string,
    info: Awaited<ReturnType<Providers['vod']['getVideoInfo']>>,
  ) {
    const saved = await this.db.client.$transaction(async (tx) => {
      const old = await this.catalog.row('WORK', id, tx, true),
        video = old.video as unknown as StoredVideo;
      if (old.deletedAt || video.videoId !== videoId) return null;
      if (
        ['READY', 'FAILED'].includes(video.status) &&
        ['UPLOADING', 'TRANSCODING'].includes(info.status)
      )
        return null;
      if (video.status === 'READY' && info.status !== 'READY') return null;
      const next = { ...video, ...info };
      if (JSON.stringify(next) === JSON.stringify(video)) return old;
      return tx.work.update({
        where: { id: old.id },
        data: { video: next as unknown as Prisma.InputJsonValue, version: { increment: 1 } },
      });
    });
    if (!saved) return;
    await this.changes.changed('WORK', saved);
    if (info.status === 'READY') await this.deleteReplaced(id);
  }
  private async deleteReplaced(id: string) {
    const work = await this.db.client.work.findUniqueOrThrow({ where: { id } }),
      video = work.video as unknown as StoredVideo;
    if (video.status !== 'READY') return;
    for (const oldId of video.pendingDeleteIds ?? []) {
      if (oldId === video.videoId) continue;
      await this.providers.vod.deleteVideo(oldId);
      await this.db.client.$transaction(async (tx) => {
        const row = await this.catalog.row('WORK', id, tx, true),
          current = row.video as unknown as StoredVideo;
        await tx.work.update({
          where: { id },
          data: {
            video: {
              ...current,
              pendingDeleteIds: (current.pendingDeleteIds ?? []).filter((v) => v !== oldId),
            } as unknown as Prisma.InputJsonValue,
          },
        });
      });
    }
  }
  async refresh(id: string, actor?: AuditActor) {
    const row = await this.catalog.row('WORK', id),
      video = row.video as unknown as StoredVideo;
    if (row.deletedAt || !video.videoId) throw new BizException('INVALID_STATE_TRANSITION');
    await this.apply(row.id, video.videoId, await this.providers.vod.getVideoInfo(video.videoId));
    if (actor)
      await this.audit.write({
        ...actor,
        action: 'work.video.refresh',
        resourceType: 'works',
        resourceId: row.id,
      });
    return this.catalog.detail('WORK', row.id);
  }
  async poll() {
    const rows = await this.db.client.work.findMany({
      where: {
        deletedAt: null,
        OR: [
          { video: { path: '$.status', equals: 'UPLOADING' } },
          { video: { path: '$.status', equals: 'TRANSCODING' } },
          { video: { path: '$.status', equals: 'READY' } },
        ],
      },
    });
    let refreshed = 0;
    for (const row of rows) {
      const v = row.video as unknown as StoredVideo;
      if (v.status === 'READY') {
        if (v.pendingDeleteIds?.length) await this.deleteReplaced(row.id);
      } else if (Date.parse(v.uploadStartedAt) <= Date.now() - 600000) {
        await this.refresh(row.id);
        refreshed++;
      }
    }
    return { refreshed };
  }
  async cleanup() {
    const rows = await this.db.client.work.findMany({
      where: {
        deletedAt: { lt: new Date(Date.now() - 30 * 86400000) },
        NOT: { video: { equals: {} } },
      },
      take: 500,
    });
    let removed = 0;
    for (const row of rows)
      await this.db.client.$transaction(
        async (tx) => {
          const current = await this.catalog.row('WORK', row.id, tx, true),
            v = current.video as unknown as StoredVideo;
          if (!current.deletedAt || current.deletedAt > new Date(Date.now() - 30 * 86400000))
            return;
          for (const id of new Set([v.videoId, ...(v.pendingDeleteIds ?? [])].filter(Boolean)))
            await this.providers.vod.deleteVideo(id);
          await tx.work.update({
            where: { id: row.id },
            data: { video: {}, status: 'OFFLINE', version: { increment: 1 } },
          });
          removed++;
        },
        { timeout: 30000 },
      );
    return removed;
  }
}
