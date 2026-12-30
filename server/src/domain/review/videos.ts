import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Jobs } from '../../jobs/jobs';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { CatalogRow, ContentCatalog } from '../content/catalog';
import { TranslationStore } from '../content/translation-store';
import { StoredVideo, VideoCallbackDto, VideoUploadDto } from './review.dto';
import { videoKind, videoSeconds } from '../courses/lesson-interactions';
/** Rows that carry a provider video: performance works and course lessons. */
export type VideoKind = 'WORK' | 'LESSON';
type VideoRow = CatalogRow & { video: Prisma.JsonValue };
interface VideoDelegate {
  update(args: object): Promise<VideoRow>;
  findUniqueOrThrow(args: object): Promise<VideoRow>;
  findFirst(args: object): Promise<VideoRow | null>;
  findMany(args: object): Promise<VideoRow[]>;
}
const RESOURCE: Record<VideoKind, { table: string; audit: string }> = {
  WORK: { table: 'works', audit: 'work' },
  LESSON: { table: 'lessons', audit: 'lesson' },
};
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
  private model(kind: VideoKind, tx: Prisma.TransactionClient = this.db.client) {
    return (kind === 'WORK' ? tx.work : tx.lesson) as unknown as VideoDelegate;
  }
  private row(kind: VideoKind, id: string, tx?: Prisma.TransactionClient, lock = false) {
    return this.catalog.row(kind, id, tx, lock) as Promise<VideoRow>;
  }
  private requireVideoTarget(kind: VideoKind, row: VideoRow) {
    if (kind === 'LESSON' && (typeof row.kind !== 'string' || !videoKind(row.kind)))
      throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'NOT_VIDEO_LESSON' });
  }
  // Workshop playback never creates a learner token, analytics, or progress.
  async previewLesson(id: string) {
    const row = await this.db.client.lesson.findFirst({ where: { id, deletedAt: null } });
    if (
      !row ||
      !videoKind(row.kind) ||
      !(await this.db.client.course.count({
        where: { id: row.courseId, deletedAt: null },
      }))
    )
      throw new BizException('NOT_FOUND');
    const video = row.video as unknown as StoredVideo;
    if (!video?.videoId || video.status !== 'READY')
      throw new BizException('INVALID_STATE_TRANSITION');
    this.requireProvider(video);
    // Neither a restricted recording nor a privately encrypted lesson may get a plain URL.
    if (row.liveSessionId || this.env.get('VOD_COURSE_ENCRYPTION') === 'ALIYUN_PRIVATE')
      return { mode: 'PRIVATE', url: null, expiresAt: null };
    const signed = await this.providers.vod.signPlayUrl(video.videoId, 900);
    return { mode: 'SIGNED', url: signed.hlsUrl, expiresAt: signed.expiresAt };
  }
  async upload(id: string, input: VideoUploadDto, actor: AuditActor, kind: VideoKind = 'WORK') {
    // Validate existence before allocating a provider upload; the row lock then serializes replacements.
    const initial = await this.row(kind, id);
    this.requireVideoTarget(kind, initial);
    if (input.version != null && initial.version !== input.version)
      throw new BizException('VERSION_CONFLICT', 409, { version: initial.version });
    this.requireProvider(initial.video as unknown as StoredVideo);
    const courseTemplate = this.env.get('VOD_COURSE_TEMPLATE_GROUP_ID');
    const auth = await this.providers.vod.createUploadAuth({
      title: id,
      fileName: input.fileName,
      size: input.size,
      ...(kind === 'LESSON' && courseTemplate ? { templateGroupId: courseTemplate } : {}),
    });
    let saved: VideoRow;
    try {
      saved = await this.db.client.$transaction(async (tx) => {
        const old = await this.row(kind, id, tx, true);
        if (old.deletedAt) throw new BizException('NOT_FOUND');
        this.requireVideoTarget(kind, old);
        if (initial.version !== old.version)
          throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
        const before = old.video as unknown as StoredVideo;
        this.requireProvider(before);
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
        const row = await this.model(kind, tx).update({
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
            action: RESOURCE[kind].audit + '.video.upload',
            resourceType: RESOURCE[kind].table,
            resourceId: row.id,
            before: old.video,
            after: video,
          },
          tx,
        );
        return row;
      });
    } catch (error) {
      // Reconcile a lost commit acknowledgement before deleting a possibly active asset.
      saved = await this.db.client.$transaction(
        async (tx) => {
          // Taking the same lock waits for an uncertain COMMIT to finish before deciding.
          const current = await this.row(kind, id, tx, true);
          const video = current.video as unknown as StoredVideo;
          if (video.videoId === auth.videoId && video.provider === this.env.get('VOD_PROVIDER'))
            return current;
          if (!video.pendingDeleteIds?.includes(auth.videoId))
            await this.providers.vod.deleteVideo(auth.videoId).catch(() => undefined);
          throw error;
        },
        { timeout: 15000 },
      );
    }
    await this.changes.changed(kind, saved);
    return { provider: this.env.get('VOD_PROVIDER'), ...auth };
  }
  private requireProvider(video: StoredVideo) {
    if (video.videoId && video.provider !== this.env.get('VOD_PROVIDER'))
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'VIDEO_PROVIDER_MISMATCH',
      });
  }
  async renewUpload(id: string, actor: AuditActor, kind: VideoKind = 'WORK') {
    const row = await this.row(kind, id),
      video = row.video as unknown as StoredVideo;
    this.requireVideoTarget(kind, row);
    this.requireProvider(video);
    if (row.deletedAt || !video.videoId || video.status !== 'UPLOADING')
      throw new BizException('INVALID_STATE_TRANSITION');
    const auth = await this.providers.vod.refreshUploadAuth(video.videoId);
    const current = await this.row(kind, id);
    this.requireVideoTarget(kind, current);
    const latest = current.video as unknown as StoredVideo;
    if (
      current.deletedAt ||
      latest.videoId !== video.videoId ||
      latest.status !== 'UPLOADING' ||
      latest.provider !== this.env.get('VOD_PROVIDER')
    )
      throw new BizException('INVALID_STATE_TRANSITION');
    await this.audit.write({
      ...actor,
      action: RESOURCE[kind].audit + '.video.renew-upload',
      resourceType: RESOURCE[kind].table,
      resourceId: id,
    });
    return { provider: this.env.get('VOD_PROVIDER'), ...auth };
  }
  /** Finds the work or lesson that owns a provider video id. */
  private async owner(videoId: string) {
    for (const kind of ['WORK', 'LESSON'] as const) {
      const row = await this.model(kind).findFirst({
        where: { deletedAt: null, video: { path: '$.videoId', equals: videoId } },
      });
      if (row) return { kind, row };
    }
    return null;
  }
  async callback(headers: Record<string, string>, rawBody: string, input: VideoCallbackDto) {
    if (
      this.env.get('VOD_PROVIDER') !== 'MOCK' ||
      !this.providers.vod.verifyCallback(headers, rawBody)
    )
      throw new BizException('UNAUTHENTICATED');
    const found = await this.owner(input.videoId);
    if (
      !found ||
      (found.row.video as unknown as StoredVideo).provider !== this.env.get('VOD_PROVIDER')
    )
      return;
    const info =
      input.status === 'READY' ? await this.providers.vod.getVideoInfo(input.videoId) : {};
    await this.apply(found.kind, found.row.id, input.videoId, { ...info, status: input.status });
  }
  async aliyunCallback(headers: Record<string, string>, rawBody: string, input: unknown) {
    if (
      this.env.get('VOD_PROVIDER') !== 'ALIYUN' ||
      !this.providers.vod.verifyCallback(headers, rawBody)
    )
      throw new BizException('UNAUTHENTICATED');
    const id =
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>).VideoId
        : undefined;
    if (typeof id !== 'string' || !/^[a-f0-9]{32}$/i.test(id))
      throw new BizException('VALIDATION_FAILED');
    const found = await this.owner(id);
    if (found && (found.row.video as unknown as StoredVideo).provider === 'ALIYUN')
      // Alibaba signs URL + time, not the body. Never trust the supplied event's state/metadata.
      await this.apply(found.kind, found.row.id, id, await this.providers.vod.getVideoInfo(id));
    return { accepted: true };
  }
  private async apply(
    kind: VideoKind,
    id: string,
    videoId: string,
    info: Awaited<ReturnType<Providers['vod']['getVideoInfo']>>,
  ) {
    const saved = await this.db.client.$transaction(async (tx) => {
      const old = await this.row(kind, id, tx, true),
        video = old.video as unknown as StoredVideo;
      if (
        old.deletedAt ||
        video.videoId !== videoId ||
        video.provider !== this.env.get('VOD_PROVIDER')
      )
        return null;
      if (
        ['READY', 'FAILED'].includes(video.status) &&
        ['UPLOADING', 'TRANSCODING'].includes(info.status)
      )
        return null;
      if (
        video.status === 'READY' &&
        info.status !== 'READY' &&
        this.env.get('VOD_PROVIDER') === 'MOCK'
      )
        return null;
      const next = { ...video, ...info };
      if (JSON.stringify(next) === JSON.stringify(video)) return old;
      return this.model(kind, tx).update({
        where: { id: old.id },
        data: {
          video: next as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
          ...(kind === 'LESSON' &&
          videoKind(String(old.kind)) &&
          info.status === 'READY' &&
          videoSeconds(next)
            ? { durationSec: videoSeconds(next) }
            : {}),
        },
      });
    });
    if (!saved) return;
    await this.changes.changed(kind, saved);
    if (info.status === 'READY') await this.deleteReplaced(kind, id);
  }
  private async deleteReplaced(kind: VideoKind, id: string) {
    const row = await this.model(kind).findUniqueOrThrow({ where: { id } }),
      video = row.video as unknown as StoredVideo;
    if (video.status !== 'READY' || video.provider !== this.env.get('VOD_PROVIDER')) return;
    for (const oldId of video.pendingDeleteIds ?? []) {
      if (oldId === video.videoId) continue;
      await this.providers.vod.deleteVideo(oldId);
      await this.db.client.$transaction(async (tx) => {
        const locked = await this.row(kind, id, tx, true),
          current = locked.video as unknown as StoredVideo;
        await this.model(kind, tx).update({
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
  async refresh(id: string, actor?: AuditActor, kind: VideoKind = 'WORK') {
    const row = await this.row(kind, id),
      video = row.video as unknown as StoredVideo;
    if (row.deletedAt || !video.videoId) throw new BizException('INVALID_STATE_TRANSITION');
    this.requireProvider(video);
    await this.apply(
      kind,
      row.id,
      video.videoId,
      await this.providers.vod.getVideoInfo(video.videoId),
    );
    if (actor)
      await this.audit.write({
        ...actor,
        action: RESOURCE[kind].audit + '.video.refresh',
        resourceType: RESOURCE[kind].table,
        resourceId: row.id,
      });
    return this.catalog.detail(kind, row.id);
  }
  async poll() {
    let refreshed = 0;
    for (const kind of ['WORK', 'LESSON'] as const) {
      const rows = await this.model(kind).findMany({
        where: {
          deletedAt: null,
          OR: [
            { video: { path: '$.status', equals: 'UPLOADING' } },
            { video: { path: '$.status', equals: 'TRANSCODING' } },
            { video: { path: '$.status', equals: 'READY' } },
          ],
        },
      });
      for (const row of rows) {
        const v = row.video as unknown as StoredVideo;
        if (v.provider !== this.env.get('VOD_PROVIDER')) continue;
        if (v.status === 'READY') {
          if (v.pendingDeleteIds?.length) await this.deleteReplaced(kind, row.id);
        } else if (Date.parse(v.uploadStartedAt) <= Date.now() - 600000) {
          await this.refresh(row.id, undefined, kind);
          refreshed++;
        }
      }
    }
    return { refreshed };
  }
  async cleanup() {
    let removed = 0;
    for (const kind of ['WORK', 'LESSON'] as const) {
      const rows = await this.model(kind).findMany({
        where: {
          deletedAt: { lt: new Date(Date.now() - 30 * 86400000) },
          NOT: { video: { equals: {} } },
        },
        take: 500,
      });
      for (const row of rows)
        await this.db.client.$transaction(
          async (tx) => {
            const current = await this.row(kind, row.id, tx, true),
              v = current.video as unknown as StoredVideo;
            if (!current.deletedAt || current.deletedAt > new Date(Date.now() - 30 * 86400000))
              return;
            if (v.provider !== this.env.get('VOD_PROVIDER')) return;
            for (const id of new Set([v.videoId, ...(v.pendingDeleteIds ?? [])].filter(Boolean)))
              await this.providers.vod.deleteVideo(id);
            await this.model(kind, tx).update({
              where: { id: row.id },
              data: {
                video: {},
                ...(kind === 'WORK' ? { status: 'OFFLINE' } : {}),
                version: { increment: 1 },
              },
            });
            removed++;
          },
          { timeout: 30000 },
        );
    }
    return removed;
  }
}
