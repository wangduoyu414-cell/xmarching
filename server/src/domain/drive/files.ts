import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import { logger } from '../../common/logging';
import { RateLimit } from '../../common/redis-tools';
import { DriveFile, Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { lockConfigurationForRead } from '../site/configuration';
import { DriveQueryDto, DriveRenameDto, DriveSettingsDto, DriveUploadDto } from './drive.dto';
import { DriveOrders } from './orders';
import { DriveSettings, DriveTx, MiB } from './settings';

const ttl = 900;
const finalSweep = (until: Date) => new Date(+until + 60000);
const pending = (id: string) => 'pending/drive/' + id;
const stored = (id: string) => 'drive/files/' + id;
const mime = 'application/octet-stream';
const extension = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
function filename(input: string) {
  const name = input.trim().normalize('NFC');
  if (
    name.length > 160 ||
    name.lastIndexOf('.') < 1 ||
    name.startsWith('.') ||
    /[\\/:*?"<>|\p{Cc}\p{Cf}]/u.test(name) ||
    Buffer.byteLength(name) > 240
  )
    throw new BizException('VALIDATION_FAILED', 400, { reason: 'DRIVE_NAME' });
  return name;
}
function matches(ext: string, header: Buffer) {
  const raw = header.toString('utf8');
  if (['zip', 'mscz', 'musx', 'mxl'].includes(ext)) return /^PK\x03\x04/.test(raw);
  if (['mid', 'midi'].includes(ext)) return raw.startsWith('MThd');
  if (ext === 'dots') return raw.startsWith('SQLite format 3\0');
  const text = raw.trimStart();
  if (['mscx', 'musicxml'].includes(ext))
    return /^<(?:\?xml|museScore|score-partwise|score-timewise)\b/.test(text);
  if (ext === 'drill') return text.startsWith('{') || text.startsWith('[');
  return ext === 'sib' && header.subarray(0, 4).equals(Buffer.from([15, 83, 73, 66]));
}
function view({ id, name, size, status, version, createdAt, updatedAt }: DriveFile) {
  return { id, name, size, status, version, createdAt, updatedAt };
}
export async function transitionFile(
  tx: DriveTx,
  row: DriveFile,
  status: 'READY' | 'REMOVED',
  now: Date,
) {
  if (row.status === 'REMOVED' || (status === 'READY' && row.status !== 'PENDING'))
    throw new BizException('INVALID_STATE_TRANSITION');
  const { count } = await tx.driveFile.updateMany({
    where: { id: row.id, userId: row.userId, status: row.status, version: row.version },
    data: { status, version: { increment: 1 }, cleanupAt: now, updatedAt: now },
  });
  if (!count) throw new BizException('VERSION_CONFLICT');
  return view({ ...row, status, version: row.version + 1, updatedAt: now });
}
function visible(userId: string, now: Date): Prisma.DriveFileWhereInput {
  return { userId, OR: [{ status: 'READY' }, { status: 'PENDING', uploadUntil: { gt: now } }] };
}
@Injectable()
export class DriveFiles {
  constructor(
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly rate: RateLimit,
    private readonly settings: DriveSettings,
    private readonly orders: DriveOrders,
    jobs: Jobs,
  ) {
    jobs.register('drive.cleanup', () => this.cleanup());
  }
  async list(p: Principal, q: DriveQueryDto, ua: string) {
    return this.db.publicRead(async (tx) => {
      const config = await this.settings.get(tx);
      const now = new Date();
      const search = q.q?.trim().replace(/[\\%_]/g, '\\$&');
      const where = { ...visible(p.id, now), name: search ? { contains: search } : undefined };
      const items = await tx.driveFile.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return {
        enabled: config.enabled && this.settings.trialAccess(p.id) !== false,
        trialFileAccess: this.settings.trialAccess(p.id),
        formats: config.formats,
        maxFileMiB: config.maxFileMiB,
        version: config.version,
        ...(await this.settings.capacity(tx, p.id, config, now)),
        ...(await this.orders.offers(tx, p.id, ua, config)),
        items: items.map(view),
        total: await tx.driveFile.count({ where }),
      };
    });
  }
  private write<T>(p: Principal, fn: (tx: DriveTx) => Promise<T>) {
    if (this.settings.trialAccess(p.id) === false)
      throw new BizException('FEATURE_DISABLED', 403, { reason: 'TRIAL_WRITE_RESTRICTED' });
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfigurationForRead(tx);
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        return fn(tx);
      },
      { isolationLevel: 'ReadCommitted', timeout: 20000 },
    );
  }
  private async checkSpace(
    tx: DriveTx,
    p: Principal,
    config: DriveSettingsDto,
    name: string,
    size: number,
    reserved: boolean,
    now: Date,
  ) {
    if (!config.enabled) throw new BizException('FEATURE_DISABLED');
    if (!config.formats.includes(extension(name))) throw new BizException('FILE_TYPE_NOT_ALLOWED');
    if (size > config.maxFileMiB * MiB) throw new BizException('FILE_TOO_LARGE');
    const c = await this.settings.capacity(tx, p.id, config, now);
    if (c.usedBytes + c.reservedBytes + (reserved ? 0 : size) > (c.baseMiB + c.extraMiB) * MiB)
      throw new BizException('FILE_TOO_LARGE', 409, { reason: 'DRIVE_QUOTA' });
  }
  private async unique(tx: DriveTx, userId: string, name: string, id?: string) {
    if (
      await tx.driveFile.findFirst({
        where: { ...visible(userId, new Date()), name, ...(id ? { id: { not: id } } : {}) },
        select: { id: true },
      })
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'DRIVE_DUPLICATE' });
  }
  async reserve(p: Principal, input: DriveUploadDto) {
    await this.rate.check('drive:reserve:' + p.id, 30, 60000);
    const name = filename(input.name);
    return this.write(p, async (tx) => {
      const now = new Date();
      await this.checkSpace(tx, p, await this.settings.get(tx), name, input.size, false, now);
      await this.unique(tx, p.id, name);
      const id = ulid(),
        expiresAt = new Date(+now + ttl * 1000);
      await tx.driveFile.create({
        data: {
          id,
          userId: p.id,
          name,
          size: input.size,
          uploadUntil: expiresAt,
          cleanupAt: finalSweep(expiresAt),
        },
      });
      const post = await this.providers.storage.createPostPolicy({
        bucket: 'PRIVATE',
        objectKey: pending(id),
        contentType: mime,
        maxBytes: input.size,
        expiresInSec: ttl,
      });
      return { fileId: id, method: 'POST', uploadUrl: post.url, fields: post.fields, expiresAt };
    });
  }
  private async own(tx: DriveTx, userId: string, id: string, version?: number) {
    const row = await tx.driveFile.findFirst({ where: { id, ...visible(userId, new Date()) } });
    if (!row) throw new BizException('NOT_FOUND');
    if (version !== undefined && row.version !== version)
      throw new BizException('VERSION_CONFLICT');
    return row;
  }
  private async verifyUpload(row: DriveFile) {
    const storage = this.providers.storage,
      key = pending(row.id);
    const head = await storage.headObject('PRIVATE', key);
    if (!head) throw new BizException('FILE_NOT_READY');
    const validSize = head.etag && head.contentType === mime && head.size === row.size;
    const valid =
      validSize &&
      matches(
        extension(row.name),
        await storage.readRange('PRIVATE', key, 0, Math.min(row.size - 1, 255), head.etag),
      );
    if (!valid) {
      await this.db.client.driveFile.updateMany({
        where: { id: row.id, userId: row.userId, status: 'PENDING', version: row.version },
        data: { status: 'REMOVED', version: { increment: 1 }, cleanupAt: new Date() },
      });
      throw new BizException(validSize ? 'FILE_TYPE_NOT_ALLOWED' : 'FILE_NOT_READY');
    }
    return head.etag;
  }
  async confirmationSource(userId: string, row: DriveFile) {
    if (row.userId !== userId || row.status === 'REMOVED') throw new BizException('NOT_FOUND');
    if (row.status === 'READY') return { archived: row };
    try {
      return { etag: await this.verifyUpload(row) };
    } catch (error) {
      // A concurrent confirmation can remove the staging object after our initial read.
      const archived = await this.db.client.driveFile.findFirst({
        where: { id: row.id, userId, status: 'READY' },
      });
      if (!archived) throw error;
      return { archived };
    }
  }
  async complete(p: Principal, id: string) {
    const initial = await this.own(this.db.client, p.id, id);
    const { archived, etag } = await this.confirmationSource(p.id, initial);
    if (archived) return view(archived);
    // Isolate the storage round trip from account, quota and configuration locks.
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM drive_files WHERE id=${id} AND user_id=${p.id} FOR UPDATE`;
        const row = await this.own(tx, p.id, id);
        if (row.status === 'PENDING')
          await this.providers.storage.copyObject('PRIVATE', pending(id), stored(id), etag);
      },
      { isolationLevel: 'ReadCommitted', timeout: 20000 },
    );
    return this.write(p, async (tx) => {
      const row = await this.own(tx, p.id, id);
      if (row.status === 'READY') return view(row);
      const config = await this.settings.get(tx);
      const now = new Date();
      if (row.uploadUntil <= now) throw new BizException('FILE_NOT_READY');
      await this.checkSpace(tx, p, config, row.name, row.size, true, now);
      return transitionFile(tx, row, 'READY', now);
    });
  }
  async rename(p: Principal, id: string, input: DriveRenameDto) {
    return this.write(p, async (tx) => {
      const row = await this.own(tx, p.id, id, input.version);
      const name = filename(input.name);
      if (row.status !== 'READY' || extension(name) !== extension(row.name))
        throw new BizException('FILE_TYPE_NOT_ALLOWED');
      await this.unique(tx, p.id, name, id);
      return view(
        await tx.driveFile.update({ where: { id }, data: { name, version: { increment: 1 } } }),
      );
    });
  }
  async remove(p: Principal, id: string, version: number) {
    return this.write(p, async (tx) => {
      const row = await this.own(tx, p.id, id, version);
      return transitionFile(tx, row, 'REMOVED', new Date());
    });
  }
  async download(p: Principal, id: string) {
    await this.rate.check('drive:download:' + p.id, 60, 60000);
    const row = await this.own(this.db.client, p.id, id);
    if (row.status !== 'READY') throw new BizException('FILE_NOT_READY');
    const filename = encodeURIComponent(row.name).replace(
      /['()*]/g,
      (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
    );
    const disposition =
      'attachment; filename="project.' + extension(row.name) + "\"; filename*=UTF-8''" + filename;
    return {
      url: await this.providers.storage.signGetUrl('PRIVATE', stored(id), 60, disposition),
      expiresAt: new Date(Date.now() + 60000),
    };
  }
  async cleanup() {
    const now = new Date();
    const rows = await this.db.client.driveFile.findMany({
      where: { cleanupAt: { lte: now } },
      orderBy: { cleanupAt: 'asc' },
      take: 100,
    });
    for (const row of rows) {
      const storage = this.providers.storage;
      try {
        if (row.status === 'PENDING') {
          const claimed = await this.db.client.driveFile.updateMany({
            where: { id: row.id, status: 'PENDING', uploadUntil: { lte: now } },
            data: { status: 'REMOVED' },
          });
          if (!claimed.count) continue;
        }
        await storage.deleteObject('PRIVATE', pending(row.id));
        const ready = row.status === 'READY';
        if (!ready) await storage.deleteObject('PRIVATE', stored(row.id));
        // A still-valid POST can recreate the staging object after this sweep.
        const last = finalSweep(row.uploadUntil);
        if (ready || last > now) {
          await this.db.client.driveFile.updateMany({
            where: { id: row.id, status: ready ? 'READY' : 'REMOVED', version: row.version },
            data: { cleanupAt: last > now ? last : null, updatedAt: row.updatedAt },
          });
        } else {
          await this.db.client.driveFile.deleteMany({
            where: { id: row.id, status: 'REMOVED' },
          });
        }
      } catch {
        logger.warn({ fileId: row.id }, 'Project drive cleanup deferred');
        await this.db.client.driveFile.updateMany({
          where: { id: row.id, version: row.version, cleanupAt: { lte: now } },
          data: { cleanupAt: new Date(Date.now() + 600000), updatedAt: row.updatedAt },
        });
      }
    }
  }
}
