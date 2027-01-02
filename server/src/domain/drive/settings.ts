import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { Env } from '../../config/env';
import { driveTrial } from '../../config/intake';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { logger } from '../../common/logging';
import { Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Jobs } from '../../jobs/jobs';
import { lockConfiguration } from '../site/configuration';
import { driveFormats, DriveSettingsDto } from './drive.dto';

export type DriveTx = Prisma.TransactionClient;
export const MiB = 1024 * 1024;
const defaults: DriveSettingsDto = {
  version: 0,
  enabled: false,
  salesEnabled: false,
  baseMiB: 512,
  memberMiB: 2048,
  maxFileMiB: 128,
  formats: [...driveFormats],
  levels: [],
  packs: [],
};

@Injectable()
export class DriveSettings implements OnApplicationBootstrap, OnModuleDestroy {
  private retry?: NodeJS.Timeout;
  private registering?: Promise<void>;
  private stopped = false;
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {}
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    if (
      driveTrial(this.env) ||
      (await this.db.client.driveConfig.findUnique({ where: { id: 1 }, select: { id: true } }))
    )
      await this.scheduleMaintenance();
  }
  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.retry);
  }
  private async scheduleMaintenance() {
    if (this.stopped) return;
    this.registering ??= this.registerSchedules().finally(() => {
      this.registering = undefined;
    });
    await Promise.race([this.registering, delay(2500, undefined, { ref: false })]);
  }
  private async registerSchedules() {
    clearTimeout(this.retry);
    try {
      await this.jobs.schedule('drive.cleanup', 60000);
      await this.jobs.schedule('drive.expire', 600000);
    } catch {
      if (this.stopped) return;
      logger.warn('Project drive scheduling deferred');
      this.retry = setTimeout(() => void this.scheduleMaintenance(), 60000).unref();
    }
  }
  async get(tx: DriveTx): Promise<DriveSettingsDto> {
    const row = await tx.driveConfig.findUnique({ where: { id: 1 } });
    if (driveTrial(this.env)) {
      const saved = row?.value as unknown as DriveSettingsDto | undefined;
      return {
        ...defaults,
        enabled: true,
        version: row?.version ?? 0,
        formats: saved?.formats ?? defaults.formats,
        baseMiB: 16,
        memberMiB: 16,
        maxFileMiB: Math.min(saved?.maxFileMiB ?? 16, 16),
      };
    }
    return row
      ? { ...(row.value as unknown as Omit<DriveSettingsDto, 'version'>), version: row.version }
      : defaults;
  }
  trialAccess(userId: string) {
    return driveTrial(this.env) ? driveTrial(this.env, userId) : undefined;
  }
  async admin(tx: DriveTx = this.db.client) {
    const settings = await this.get(tx);
    const levels = await tx.membershipLevel.findMany({
      where: { deletedAt: null },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    const locales = await tx.locale.findMany();
    const usage = await tx.driveFile.aggregate({
      where: { status: 'READY' },
      _sum: { size: true },
      _count: true,
    });
    return {
      trial: driveTrial(this.env) || undefined,
      settings: {
        ...settings,
        levels: settings.levels.filter((l) => levels.some((r) => r.id === l.levelId)),
      },
      levels: levels.map((l) => ({
        levelId: l.id,
        name: resolveText(l.name, 'zh-CN', locales).value || l.code,
      })),
      supportedFormats: [...driveFormats],
      usedBytes: usage._sum.size ?? 0,
      fileCount: usage._count,
    };
  }
  async save(input: DriveSettingsDto, actor: AuditActor) {
    if (driveTrial(this.env))
      throw new BizException('FEATURE_DISABLED', 403, { reason: 'TRIAL_WRITE_RESTRICTED' });
    const saved = await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const before = await this.get(tx);
      const { version, ...config } = input;
      if (before.version !== version) throw new BizException('VERSION_CONFLICT');
      if (
        config.memberMiB < config.baseMiB ||
        config.levels.some((l) => l.sizeMiB < config.baseMiB) ||
        (config.salesEnabled && (!config.enabled || !config.packs.length)) ||
        new Set(config.packs.map((p) => p.name.trim().toLowerCase())).size !==
          config.packs.length ||
        (config.levels.length &&
          (await tx.membershipLevel.count({
            where: { id: { in: config.levels.map((l) => l.levelId) }, deletedAt: null },
          })) !== config.levels.length)
      )
        throw new BizException('VALIDATION_FAILED');
      const data = {
        updatedBy: actor.adminId,
        value: {
          ...config,
          packs: config.packs.map((p) => ({ ...p, name: p.name.trim() })),
        } as unknown as Prisma.InputJsonObject,
      };
      await tx.driveConfig.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      const result = await this.admin(tx);
      await this.audit.write(
        {
          ...actor,
          action: 'drive.configure',
          resourceType: 'drive_config',
          resourceId: '1',
          before,
          after: result.settings,
        },
        tx,
      );
      return result;
    });
    await this.scheduleMaintenance();
    return saved;
  }
  async capacity(tx: DriveTx, userId: string, config: DriveSettingsDto, now: Date) {
    if (driveTrial(this.env)) {
      // Signed uploads can remain valid until cleanup, even after removal.
      const groups = await tx.driveFile.groupBy({
        by: ['status'],
        where: { userId },
        _sum: { size: true },
      });
      const usedBytes = groups.find((row) => row.status === 'READY')?._sum.size ?? 0;
      const reservedBytes = groups.reduce((n, row) => n + (row._sum.size ?? 0), 0) - usedBytes;
      return {
        baseMiB: driveTrial(this.env, userId) ? 16 : 0,
        memberLevel: null,
        memberUntil: null,
        extraMiB: 0,
        nextExpiry: null,
        usedBytes,
        reservedBytes,
      };
    }
    const membership = await tx.membership.findFirst({
      where: {
        userId,
        activeKey: userId,
        status: 'APPROVED',
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: { levelId: true, validTo: true },
    });
    const level =
      membership &&
      (await tx.membershipLevel.findFirst({
        where: { id: membership.levelId, deletedAt: null },
        select: { id: true, name: true, code: true },
      }));
    const orders = await tx.driveOrder.aggregate({
      where: { userId, status: 'PAID', expiresAt: { gt: now } },
      _sum: { sizeMiB: true },
      _min: { expiresAt: true },
    });
    const totals = await tx.driveFile.groupBy({
      by: ['status'],
      where: { userId, OR: [{ status: 'READY' }, { status: 'PENDING', uploadUntil: { gt: now } }] },
      _sum: { size: true },
    });
    return {
      baseMiB: level
        ? (config.levels.find((l) => l.levelId === level.id)?.sizeMiB ?? config.memberMiB)
        : config.baseMiB,
      memberLevel: level
        ? resolveText(level.name, 'zh-CN', await tx.locale.findMany()).value || level.code
        : null,
      memberUntil: level ? (membership?.validTo ?? null) : null,
      extraMiB: orders._sum.sizeMiB ?? 0,
      nextExpiry: orders._min.expiresAt,
      usedBytes: totals.find((t) => t.status === 'READY')?._sum.size ?? 0,
      reservedBytes: totals.find((t) => t.status === 'PENDING')?._sum.size ?? 0,
    };
  }
}
