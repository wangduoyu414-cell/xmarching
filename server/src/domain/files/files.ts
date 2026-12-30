import {
  assertContentFile,
  assertContentUpload,
  contentFileOnly,
  contentFilePurposes,
} from './content-file-policy';
import { Env } from '../../config/env';
import { communityWrites } from '../../config/intake';
import { marketPdf } from '../ecosystem/market-watermark';
import { MarketAccess } from '../ecosystem/market-access';
import { lockConfiguration } from '../site/configuration';
import { AssessmentAccess } from '../courses/assessment-access';
import { HomeworkRecordingAccess } from '../courses/homework-recording-access';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import sharp from 'sharp';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { validateLText } from '../../common/i18n';
import { logger } from '../../common/logging';
import { pageResult, parseSort } from '../../common/pagination';
import { FilePurpose, Prisma, File as StoredFile } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { AdminAuth } from '../auth/admin-auth';
import { Principal } from '../auth/sessions';
import { Settings, businessDate } from '../site/settings';
import { ADMIN_PURPOSES, FileQueryDto, USER_PURPOSES, UploadInputDto } from './dto';
import { MIME_EXT, sniffFile } from './sniff';
import { policyMinor } from '../ecosystem/policies';
import { activeRoles } from '../ecosystem/identity';
import { MARKET_TIMELINE_MAX_BYTES, validMarketTimeline } from '../courses/timeline';
export { MARKET_TIMELINE_MAX_BYTES };
interface Limit {
  mime: string[];
  maxBytes: number;
  bucket: 'PUBLIC' | 'PRIVATE';
}
function uploadBytes(purpose: FilePurpose, mime: string, configured: number) {
  if (purpose === 'MARKET_ASSET' && mime === 'application/json')
    return Math.min(configured, MARKET_TIMELINE_MAX_BYTES);
  if (purpose === 'HOMEWORK_IMAGE') return Math.min(configured, 10 * 1024 ** 2);
  if (purpose === 'PRACTICE_VIDEO' || purpose === 'HOMEWORK_MEDIA')
    return Math.min(configured, mime.startsWith('video/') ? 1024 ** 3 : 200 * 1024 ** 2);
  return configured;
}

export const pendingObjectKey = (key: string) => 'pending/' + key;
@Injectable()
export class Files implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly assessmentAccess: AssessmentAccess,
    private readonly marketAccess: MarketAccess,
    private readonly providers: Providers,
    private readonly settings: Settings,
    private readonly jobs: Jobs,
    private readonly admins: AdminAuth,
    private readonly audit: Audit,
    private readonly homeworkAccess: HomeworkRecordingAccess,
    private readonly env: Env,
  ) {
    this.jobs.register('files.cleanupPending', () => this.cleanup());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('files.cleanupPending', 3600000);
  }
  private async writer(tx: Prisma.TransactionClient, p: Principal) {
    if (p.typ === 'user') {
      await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
      return;
    }
    await tx.$queryRaw`SELECT id FROM admins WHERE id=${p.id} FOR UPDATE`;
    const [admin, session] = await Promise.all([
      tx.admin.findUnique({ where: { id: p.id } }),
      tx.adminSession.findUnique({ where: { id: p.sessionId } }),
    ]);
    if (
      !admin ||
      admin.deletedAt ||
      admin.status !== 'ACTIVE' ||
      !session ||
      session.adminId !== p.id ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    )
      throw new BizException('UNAUTHENTICATED');
    if (admin.mustChangePassword) throw new BizException('FORBIDDEN');
  }
  private async limit(purpose: FilePurpose) {
    return (await this.settings.get<Record<FilePurpose, Limit>>('upload.limits'))[purpose];
  }
  private async learningUpload(tx: Prisma.TransactionClient, p: Principal, purpose: FilePurpose) {
    if (purpose !== 'PRACTICE_VIDEO' && purpose !== 'HOMEWORK_IMAGE') return;
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    if (!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled)
      throw new BizException('FEATURE_DISABLED');
    if (
      purpose === 'HOMEWORK_IMAGE' &&
      !(await tx.scopeRole.count({
        where: {
          userId: p.id,
          ...activeRoles(),
          OR: [
            { scopeType: 'TEAM', role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
            { scopeType: 'SCHOOL', role: 'SCHOOL_ADMIN' },
            { scopeType: 'CAMP', role: 'CAMP_HEAD' },
          ],
        },
      }))
    )
      throw new BizException('FORBIDDEN');
  }
  async policy(
    p: Principal,
    purpose: FilePurpose,
    input: UploadInputDto & { homeworkId?: string },
    actor?: AuditActor,
  ) {
    const feedback = purpose === 'HOMEWORK_FEEDBACK' && p.typ === 'user';
    const assignmentRequired = feedback || purpose === 'HOMEWORK_MEDIA';
    if (assignmentRequired ? !input.homeworkId : input.homeworkId !== undefined)
      throw new BizException('VALIDATION_FAILED');
    const allowed: readonly string[] = p.typ === 'user' ? USER_PURPOSES : ADMIN_PURPOSES;
    if (!allowed.includes(purpose)) throw new BizException('FORBIDDEN');
    if (p.typ === 'user' && purpose === 'COMMUNITY_IMAGE' && !communityWrites(this.env, p.id))
      throw new BizException('FEATURE_DISABLED', 403, { reason: 'COMMUNITY_READ_ONLY' });
    const limit = await this.limit(purpose);
    assertContentUpload(p, purpose, limit?.bucket ?? '', input.contentType);
    if (
      [
        'MARKET_ASSET',
        'ASSESSMENT_AUDIO',
        'IM_MEDIA',
        'ORG_INVOICE',
        'MATCHING_ATTACHMENT',
        'OPPORTUNITY_ATTACHMENT',
        'COMMUNITY_IMAGE',
        'REGISTRATION_ATTACHMENT',
        'VERIFICATION_EVIDENCE',
        'HOMEWORK_MEDIA',
        'HOMEWORK_IMAGE',
        'PRACTICE_VIDEO',
        'CLOUD_BAND_MEDIA',
        'HOMEWORK_FEEDBACK',
      ].includes(purpose) &&
      limit?.bucket !== 'PRIVATE'
    )
      throw new BizException('VALIDATION_FAILED', 400, {
        field: 'upload.limits',
        reason: '认证材料必须使用私有存储',
      });
    if (!limit || !limit.mime.includes(input.contentType) || !MIME_EXT[input.contentType])
      throw new BizException('FILE_TYPE_NOT_ALLOWED');
    const maxBytes = uploadBytes(purpose, input.contentType, limit.maxBytes);
    if (input.size > maxBytes) throw new BizException('FILE_TOO_LARGE');
    const fileId = ulid(),
      day = businessDate();
    const objectKey = `${purpose.toLowerCase()}/${day.slice(0, 4)}/${day.slice(5, 7)}/${fileId}.${MIME_EXT[input.contentType]}`;
    const expiresInSec = maxBytes >= 1024 ** 3 ? 3600 : 600;
    const policy = await this.providers.storage.createPostPolicy({
      bucket: limit.bucket,
      objectKey: pendingObjectKey(objectKey),
      contentType: input.contentType,
      maxBytes,
      expiresInSec,
    });
    await this.db.client.$transaction(
      async (tx) => {
        if (purpose === 'ASSESSMENT_AUDIO' || purpose === 'MARKET_ASSET' || input.homeworkId)
          await lockConfiguration(tx);
        await this.writer(tx, p);
        await this.learningUpload(tx, p, purpose);
        let homeworkId: string | undefined;
        if (input.homeworkId) {
          homeworkId = feedback
            ? await this.homeworkAccess.feedback(tx, p, input.homeworkId, input.contentType)
            : await this.homeworkAccess.upload(tx, p, input.homeworkId, input.contentType);
        }
        if (purpose === 'MARKET_ASSET') await this.marketAccess.upload(tx, p);
        if (purpose === 'ASSESSMENT_AUDIO')
          await this.assessmentAccess.require(tx, p.id, 'RAW_AUDIO');
        if (
          ['MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT'].includes(purpose) &&
          p.typ === 'user'
        ) {
          if (!(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled)
            throw new BizException('FEATURE_DISABLED');
          if (
            purpose === 'MATCHING_ATTACHMENT' &&
            policyMinor(await tx.user.findUniqueOrThrow({ where: { id: p.id } }))
          )
            throw new BizException('FORBIDDEN');
        }
        if (purpose === 'ORG_PRODUCT_IMAGE' && p.typ === 'user') {
          const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
          if (
            policyMinor(user) ||
            !(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled
          )
            throw new BizException('FORBIDDEN');
          if (
            !(await tx.orgMember.count({
              where: { userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
            })) &&
            !(await tx.scopeRole.count({
              where: { ...activeRoles(), userId: p.id, scopeType: 'ORG', role: 'ORG_ADMIN' },
            }))
          )
            throw new BizException('FORBIDDEN');
        }
        if (
          purpose === 'IM_MEDIA' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        if (
          purpose === 'COMMUNITY_IMAGE' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        if (
          purpose === 'CLOUD_BAND_MEDIA' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'cloudBand' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        if (
          purpose === 'CLOUD_BAND_MEDIA' &&
          p.typ === 'user' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        if (
          purpose === 'YEARBOOK_COVER' &&
          p.typ === 'user' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        if (
          purpose === 'VERIFICATION_EVIDENCE' &&
          !(await tx.featureFlag.findUnique({ where: { key: 'claims' } }))?.enabled
        )
          throw new BizException('FEATURE_DISABLED');
        await tx.file.create({
          data: {
            id: fileId,
            bucket: limit.bucket,
            objectKey,
            purpose,
            homeworkId,
            originalName: input.fileName,
            mime: input.contentType,
            size: input.size,
            ownerType: p.typ === 'user' ? 'USER' : 'ADMIN',
            ownerId: p.id,
            status: 'PENDING',
          },
        });
        if (actor)
          await this.audit.write(
            {
              ...actor,
              action: 'file.create',
              resourceType: 'files',
              resourceId: fileId,
              after: { purpose, mime: input.contentType, size: input.size },
            },
            tx,
          );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return {
      fileId,
      uploadUrl: policy.url,
      method: 'POST',
      fields: policy.fields,
      expiresAt: new Date(Date.now() + expiresInSec * 1000),
    };
  }
  private view(file: StoredFile) {
    return {
      id: file.id,
      url: file.bucket === 'PUBLIC' ? this.providers.storage.publicUrl(file.objectKey) : null,
      name: file.originalName,
      mime: file.mime,
      size: file.size,
      width: file.width,
      height: file.height,
    };
  }
  async complete(p: Principal, id: string, actor?: AuditActor) {
    let attemptedCopy = false;
    try {
      const result = await this.db.client.$transaction(
        async (tx) => {
          const purpose = (await tx.file.findUnique({ where: { id }, select: { purpose: true } }))
            ?.purpose;
          if (
            purpose === 'ASSESSMENT_AUDIO' ||
            purpose === 'MARKET_ASSET' ||
            purpose === 'HOMEWORK_MEDIA' ||
            (purpose === 'HOMEWORK_FEEDBACK' && p.typ === 'user')
          )
            await lockConfiguration(tx);
          await this.writer(tx, p);
          await tx.$queryRaw`SELECT id FROM files WHERE id=${id} FOR UPDATE`;
          const file = await tx.file.findUnique({ where: { id } });
          if (
            !file ||
            file.ownerType !== (p.typ === 'user' ? 'USER' : 'ADMIN') ||
            file.ownerId !== p.id
          )
            throw new BizException('NOT_FOUND');
          assertContentFile(p, file);
          await this.learningUpload(tx, p, file.purpose);
          if (
            p.typ === 'user' &&
            file.purpose === 'COMMUNITY_IMAGE' &&
            (!communityWrites(this.env, p.id) ||
              !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled)
          )
            throw new BizException('FEATURE_DISABLED', 403, { reason: 'COMMUNITY_READ_ONLY' });
          if (file.purpose === 'MARKET_ASSET') await this.marketAccess.upload(tx, p);
          if (file.purpose === 'ASSESSMENT_AUDIO')
            await this.assessmentAccess.require(tx, p.id, 'RAW_AUDIO');
          if (file.status !== 'PENDING') throw new BizException('FILE_NOT_READY');
          // The server binds student recordings at policy issuance. Never infer a destination
          // for legacy pending uploads or accept one from the completion request.
          if (file.purpose === 'HOMEWORK_MEDIA') {
            if (!file.homeworkId || file.bucket !== 'PRIVATE')
              throw new BizException('FILE_NOT_READY');
            await this.homeworkAccess.upload(tx, p, file.homeworkId, file.mime);
          }
          if (file.purpose === 'HOMEWORK_FEEDBACK' && p.typ === 'user') {
            if (!file.homeworkId || file.bucket !== 'PRIVATE')
              throw new BizException('FILE_NOT_READY');
            await this.homeworkAccess.feedback(tx, p, file.homeworkId, file.mime);
          }
          const limit = await this.limit(file.purpose),
            pending = pendingObjectKey(file.objectKey);
          const head = await this.providers.storage.headObject(file.bucket, pending);
          if (!head) throw new BizException('FILE_NOT_READY');
          const marketTimeline =
              file.purpose === 'MARKET_ASSET' && file.mime === 'application/json',
            maxBytes = uploadBytes(file.purpose, file.mime, limit.maxBytes),
            rejection: 'FILE_TOO_LARGE' | 'FILE_TYPE_NOT_ALLOWED' =
              head.size > maxBytes ? 'FILE_TOO_LARGE' : 'FILE_TYPE_NOT_ALLOWED';
          let dimensions: { width: number | null; height: number | null } | null = null;
          if (
            head.size > 0 &&
            head.size <= maxBytes &&
            head.contentType === file.mime &&
            limit.mime.includes(file.mime) &&
            head.etag
          ) {
            try {
              const bytes = await this.providers.storage.readRange(
                file.bucket,
                pending,
                0,
                file.mime === 'model/gltf-binary' || marketTimeline ? head.size - 1 : 65535,
                head.etag,
              );
              dimensions = sniffFile(bytes, file.mime);
              if (dimensions && marketTimeline && !validMarketTimeline(bytes)) dimensions = null;
            } catch (e) {
              if (
                (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412
              )
                throw new BizException('FILE_NOT_READY');
              throw e;
            }
          }
          if (dimensions && file.purpose === 'MARKET_ASSET' && file.mime === 'application/pdf') {
            try {
              await marketPdf(
                await this.providers.storage.readRange(
                  file.bucket,
                  pending,
                  0,
                  head.size - 1,
                  head.etag!,
                ),
              );
            } catch {
              dimensions = null;
            }
          }
          if (dimensions && ['YEARBOOK_COVER', 'HOMEWORK_IMAGE'].includes(file.purpose)) {
            const bytes = await this.providers.storage.readRange(
              file.bucket,
              pending,
              0,
              head.size - 1,
              head.etag!,
            );
            try {
              await sharp(bytes, { limitInputPixels: 40000000 }).resize(1, 1).png().toBuffer();
            } catch {
              dimensions = null;
            }
          }
          if (!dimensions) {
            await this.providers.storage.deleteObject(file.bucket, pending);
            await this.providers.storage.deleteObject(file.bucket, file.objectKey);
            await tx.file.delete({ where: { id } });
            if (actor)
              await this.audit.write(
                {
                  ...actor,
                  action: 'file.reject',
                  resourceType: 'files',
                  resourceId: id,
                  after: { reason: rejection },
                },
                tx,
              );
            return { invalid: true as const, code: rejection };
          }
          // Promote exactly the inspected version. The old POST policy can only rewrite pending/.
          attemptedCopy = true;
          try {
            await this.providers.storage.copyObject(
              file.bucket,
              pending,
              file.objectKey,
              head.etag,
            );
          } catch (e) {
            if (
              (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 412
            )
              throw new BizException('FILE_NOT_READY');
            throw e;
          }
          const ready = await tx.file.update({
            where: { id },
            data: { status: 'READY', size: head.size, ...dimensions, readyAt: new Date() },
          });
          if (actor)
            await this.audit.write(
              {
                ...actor,
                action: 'file.complete',
                resourceType: 'files',
                resourceId: id,
                after: { status: ready.status, mime: ready.mime, size: ready.size },
              },
              tx,
            );
          return { file: ready };
        },
        { isolationLevel: 'ReadCommitted', timeout: 60000 },
      );
      if ('invalid' in result)
        throw new BizException(
          result.code === 'FILE_TOO_LARGE' ? 'FILE_TOO_LARGE' : 'FILE_TYPE_NOT_ALLOWED',
        );
      return this.finish(result.file);
    } catch (error) {
      if (attemptedCopy) {
        try {
          // Reconcile uncertain commits under the same file lock before compensating.
          const committed = await this.db.client.$transaction(
            async (tx) => {
              await tx.$queryRaw`SELECT id FROM files WHERE id=${id} FOR UPDATE`;
              const current = await tx.file.findUnique({ where: { id } });
              if (
                !current ||
                current.ownerType !== (p.typ === 'user' ? 'USER' : 'ADMIN') ||
                current.ownerId !== p.id
              )
                return null;
              if (current.status === 'READY') return current;
              if (current.status === 'PENDING')
                await this.providers.storage.deleteObject(current.bucket, current.objectKey);
              return null;
            },
            { isolationLevel: 'ReadCommitted', timeout: 15000 },
          );
          if (committed) return this.finish(committed);
        } catch {
          logger.error({ fileId: id }, 'Upload recovery deferred to cleanup worker');
        }
      }
      throw error;
    }
  }
  private async finish(file: StoredFile) {
    // Only discard the retry source once READY and its audit have committed.
    try {
      await this.providers.storage.deleteObject(file.bucket, pendingObjectKey(file.objectKey));
    } catch {
      logger.warn({ fileId: file.id }, 'Pending object cleanup deferred to storage lifecycle');
    }
    return this.view(file);
  }
  /**
   * Copy a ready public image uploaded by a member into an administrator-owned CMS image, so the
   * published team profile does not depend on the member's own file (which account deletion removes).
   */
  async adoptPublicImage(tx: Prisma.TransactionClient, fileId: string, adminId: string) {
    const source = await tx.file.findFirst({
      where: { id: fileId, status: 'READY', bucket: 'PUBLIC', mime: { startsWith: 'image/' } },
    });
    if (!source) return null;
    const head = await this.providers.storage.headObject(source.bucket, source.objectKey);
    if (!head?.etag) return null;
    const id = ulid(),
      day = new Date().toISOString(),
      objectKey = `content_image/${day.slice(0, 4)}/${day.slice(5, 7)}/${id}.${MIME_EXT[source.mime]}`;
    await this.providers.storage.copyObject(source.bucket, source.objectKey, objectKey, head.etag);
    return tx.file.create({
      data: {
        id,
        bucket: 'PUBLIC',
        objectKey,
        purpose: 'CONTENT_IMAGE',
        originalName: source.originalName,
        mime: source.mime,
        size: source.size,
        width: source.width,
        height: source.height,
        ownerType: 'ADMIN',
        ownerId: adminId,
        status: 'READY',
        readyAt: new Date(),
      },
    });
  }
  async reference(
    tx: Prisma.TransactionClient,
    p: Principal,
    id: string,
    purposes: FilePurpose[],
    retainedIds: readonly string[] = [],
  ) {
    const file = await tx.file.findFirst({
      where: {
        id,
        status: 'READY',
        purpose: { in: purposes },
        ownerType: p.typ === 'user' ? 'USER' : 'ADMIN',
        ...(p.typ === 'user' ? { ownerId: p.id } : {}),
      },
    });
    if (!file) throw new BizException('FILE_NOT_READY');
    assertContentFile(p, file, retainedIds);
    return file;
  }
  /** Resolve only the public CMS media already referenced by the setting. Never sign private files. */
  async socialImageUrls(entries: readonly { qrFileId?: string; iconFileId?: string }[]) {
    const ids = new Map<string, FilePurpose>();
    for (const e of entries) {
      if (e.qrFileId) ids.set(e.qrFileId, 'QR_CODE');
      if (e.iconFileId) ids.set(e.iconFileId, 'CONTENT_IMAGE');
    }
    if (!ids.size) return {};
    const files = await this.db.client.file.findMany({
      where: {
        id: { in: [...ids.keys()] },
        bucket: 'PUBLIC',
        status: 'READY',
        ownerType: 'ADMIN',
        mime: { startsWith: 'image/' },
      },
      select: { id: true, objectKey: true, purpose: true },
    });
    return Object.fromEntries(
      files
        .filter((f) => ids.get(f.id) === f.purpose)
        .map((f) => [f.id, this.providers.storage.publicUrl(f.objectKey)]),
    );
  }
  async url(p: Principal, id: string) {
    const file = await this.db.client.file.findFirst({ where: { id, status: 'READY' } });
    if (!file) throw new BizException('NOT_FOUND');
    if (
      file.purpose === 'PRACTICE_VIDEO' &&
      (p.typ !== 'user' ||
        file.ownerId !== p.id ||
        !file.checkInId ||
        !(await this.db.client.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled)
    )
      throw new BizException('NOT_FOUND');
    // Homework URLs are issued only after checking submission scope, policy and retention.
    if (
      [
        'CLOUD_BAND_MEDIA',
        'MARKET_ASSET',
        'ASSESSMENT_AUDIO',
        'IM_MEDIA',
        'MATCHING_ATTACHMENT',
        'OPPORTUNITY_ATTACHMENT',
      ].includes(file.purpose) ||
      file.purpose.startsWith('HOMEWORK_')
    )
      throw new BizException('NOT_FOUND');
    if (p.typ === 'user' && (file.ownerType !== 'USER' || file.ownerId !== p.id))
      throw new BizException('NOT_FOUND');
    if (p.typ === 'admin') {
      p.permissions = (await this.admins.me(p.id)).permissions;
      if (contentFileOnly(p) && !p.permissions.includes('file:read')) {
        assertContentFile(p, file);
        return {
          url: this.providers.storage.publicUrl(file.objectKey),
          expiresAt: new Date(Date.now() + 300000),
        };
      }
      const permission =
        file.purpose === 'ORG_INVOICE'
          ? 'ecosystem_organizations:read'
          : file.purpose === 'VERIFICATION_EVIDENCE'
            ? 'ecosystem_claims:read'
            : file.purpose === 'REGISTRATION_ATTACHMENT' || file.purpose === 'REGISTRATION_DOCUMENT'
              ? 'registration:read'
              : file.purpose === 'RESULT_IMPORT'
                ? 'result:write'
                : 'file:read';
      if (!p.permissions.includes(permission)) throw new BizException('FORBIDDEN');
    }
    if (file.bucket !== 'PRIVATE') throw new BizException('VALIDATION_FAILED');
    return {
      url: await this.providers.storage.signGetUrl(file.bucket, file.objectKey, 300),
      expiresAt: new Date(Date.now() + 300000),
    };
  }
  async list(q: FileQueryDto, p?: Principal) {
    const where: Prisma.FileWhereInput = {
      ownerType: 'ADMIN',
      status: 'READY',
      purpose: q.purpose,
      ...(p && contentFileOnly(p) && !p.permissions.includes('file:read')
        ? {
            ownerId: p.id,
            bucket: 'PUBLIC' as const,
            mime: { startsWith: 'image/' },
            purpose: {
              in: contentFilePurposes(p).filter(
                (purpose) => !q.purpose || purpose === q.purpose,
              ) as FilePurpose[],
            },
          }
        : {}),
      ...(q.q ? { originalName: { contains: q.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.file.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: parseSort(q.sort, ['createdAt', 'originalName'], '-createdAt'),
      }),
      this.db.client.file.count({ where }),
    ]);
    return pageResult(
      rows.map((f) => this.adminView(f)),
      total,
      q,
    );
  }
  private adminView(file: StoredFile) {
    return {
      ...this.view(file),
      purpose: file.purpose,
      visibility: file.bucket,
      status: file.status,
      alt: file.alt,
    };
  }
  async alt(p: Principal, id: string, alt: Record<string, string>, actor?: AuditActor) {
    if (p.typ !== 'admin' || !p.permissions.includes('file:write'))
      throw new BizException('FORBIDDEN');
    validateLText(alt, await this.db.client.locale.findMany(), false, 'alt');
    const file = await this.db.client.$transaction(
      async (tx) => {
        await this.writer(tx, p);
        const existing = await tx.file.findFirst({
          where: { id, status: 'READY', ownerType: 'ADMIN' },
        });
        if (!existing) throw new BizException('NOT_FOUND');
        assertContentFile(p, existing);
        const changed = await tx.file.update({ where: { id }, data: { alt } });
        if (actor)
          await this.audit.write(
            {
              ...actor,
              action: 'file.alt',
              resourceType: 'files',
              resourceId: id,
              before: { alt: existing.alt },
              after: { alt },
            },
            tx,
          );
        return changed;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.adminView(file);
  }
  async cleanup() {
    const { pendingUploadHours } = await this.settings.get<{ pendingUploadHours: number }>(
      'retention.config',
    );
    const cutoff = new Date(Date.now() - pendingUploadHours * 3600000);
    await this.db.client.file.updateMany({
      where: {
        status: 'READY',
        readyAt: { lt: cutoff },
        OR: [
          { purpose: 'PRACTICE_VIDEO', checkInId: null },
          { purpose: 'HOMEWORK_IMAGE', homeworkId: null },
        ],
      },
      data: { status: 'DELETED' },
    });
    // Bound this sweep to the rows present at its start; later uploads belong to the next sweep.
    const last = await this.db.client.file.findFirst({
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    if (!last) return;
    let cursor = '';
    for (;;) {
      const rows = await this.db.client.file.findMany({
        where: { status: { in: ['PENDING', 'DELETED'] }, id: { gt: cursor, lte: last.id } },
        take: 200,
        orderBy: { id: 'asc' },
      });
      if (!rows.length) return;
      for (const f of rows)
        await this.db.client.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM files WHERE id=${f.id} FOR UPDATE`;
            const current = await tx.file.findUnique({ where: { id: f.id } });
            if (!current || current.status === 'READY') return;
            // A PENDING row cannot own a published object: repair failed/uncertain promotions.
            await this.providers.storage.deleteObject(current.bucket, current.objectKey);
            if (current.status === 'DELETED' || current.createdAt < cutoff) {
              await this.providers.storage.deleteObject(
                current.bucket,
                pendingObjectKey(current.objectKey),
              );
              await tx.file.delete({ where: { id: current.id } });
            }
          },
          { isolationLevel: 'ReadCommitted', timeout: 15000 },
        );
      cursor = rows[rows.length - 1].id;
    }
  }
}
