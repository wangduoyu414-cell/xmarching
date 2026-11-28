import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { workbook, exportTime } from '../../common/exports';
import { AuditActor } from '../../common/audit';
import { decrypt, encrypt, sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, PaginationDto } from '../../common/pagination';
import { Env } from '../../config/env';
import {
  GroupActivation,
  LearnPackage,
  Prisma,
  RedeemCodeBatch,
} from '../../generated/prisma/client';
import { RateLimit } from '../../common/redis-tools';
import { Principal } from '../auth/sessions';
import { GraphTx } from '../ecosystem/graph-access';
import { EcosystemPolicies } from '../ecosystem/policies';
import { schoolRecord } from '../ecosystem/school-access';
import {
  LearnPackageInputDto,
  LearnPackagePatchDto,
  GroupActivationInputDto,
  GroupActivationPatchDto,
  RedeemCodeBatchInputDto,
  RedeemCodeBatchPatchDto,
} from '../ecosystem/learning.dto';
import { LearnPackageQueryDto, LearningAdminQueryDto } from './learning-commerce.dto';
import { LearningOrders, entitlementView } from './learning-orders';
import {
  addLearningMonths,
  effectiveLearning,
  grantLearning,
  packageSnapshot,
  PackageSnapshot,
  syncGroup,
  syncUserGroups,
} from './learning-grants';
const packageView = (p: LearnPackage) => ({
  ...schoolRecord(p),
  code: p.code,
  name: p.name,
  resourceType: p.resourceType,
  resourceIds: p.resourceIds as string[],
  monthlyPrice: p.monthlyPrice,
  currency: p.currency,
  enabled: p.enabled,
});
@Injectable()
export class LearningCommerce {
  constructor(
    private readonly orders: LearningOrders,
    private readonly policies: EcosystemPolicies,
    private readonly env: Env,
    private readonly rate: RateLimit,
  ) {}
  packages(p: Principal | undefined, q: LearnPackageQueryDto, ua = '') {
    const run = p
      ? <T>(fn: (tx: GraphTx) => Promise<T>) => this.orders.run(p, false, fn)
      : <T>(fn: (tx: GraphTx) => Promise<T>) =>
          this.orders.access.db.client.$transaction(async (tx) => {
            await this.orders.access.feature(tx, 'learning');
            return fn(tx);
          });
    return run(async (tx) => {
      const where: Prisma.LearnPackageWhereInput = {
        enabled: p?.typ === 'admin' ? q.enabled : true,
        ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
        ...(q.resourceId ? { resourceIds: { array_contains: q.resourceId } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.learnPackage.findMany({
          where,
          orderBy: { id: 'asc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.learnPackage.count({ where }),
      ]);
      const hidden = await this.orders.hidden(tx, ua),
        config = await this.orders.config(tx);
      const allowed =
        p?.typ === 'user'
          ? (await this.policies.forDomain(tx, 'purchase.virtual', p.id)).value.choice !== 'OFF'
          : true;
      return pageResult(
        rows.map((row) => {
          const v = packageView(row);
          if (p?.typ === 'admin') return v;
          const { monthlyPrice, ...rest } = v;
          return {
            ...rest,
            ...(!hidden ? { monthlyPrice } : {}),
            priceHidden: hidden,
            purchaseAllowed: !hidden && allowed,
            maxMonths: config.maxMonths,
          };
        }),
        total,
        q,
      );
    });
  }
  package(p: Principal, id: string) {
    return this.orders.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.learnPackage.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      return packageView(row);
    });
  }
  savePackage(
    p: Principal,
    input: LearnPackageInputDto | LearnPackagePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.orders.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.learnPackage.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || input.version !== old.version))
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as LearnPackageInputDto;
      if (
        !v.code.trim() ||
        !v.name.trim() ||
        !v.resourceIds.length ||
        new Set(v.resourceIds).size !== v.resourceIds.length ||
        v.monthlyPrice > 2147483647
      )
        throw new BizException('VALIDATION_FAILED');
      if (!(await tx.currency.count({ where: { code: v.currency, enabled: true } })))
        throw new BizException('CURRENCY_NOT_SUPPORTED');
      const count =
        v.resourceType === 'COURSE'
          ? await tx.course.count({ where: { id: { in: v.resourceIds }, deletedAt: null } })
          : await tx.courseStage.count({ where: { id: { in: v.resourceIds } } });
      if (count !== v.resourceIds.length) throw new BizException('NOT_FOUND');
      if (
        await tx.learnPackage.count({
          where: { code: v.code.trim(), ...(id ? { id: { not: id } } : {}) },
        })
      )
        throw new BizException('VALIDATION_FAILED', 409, { reason: 'PACKAGE_CODE_EXISTS' });
      const data = {
        code: v.code.trim(),
        name: v.name.trim(),
        resourceIds: v.resourceIds,
        resourceType: v.resourceType,
        monthlyPrice: v.monthlyPrice,
        currency: v.currency,
        enabled: v.enabled,
      };
      const row = old
        ? await tx.learnPackage.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.learnPackage.create({ data: { ...data, id: ulid() } });
      if (row.enabled) await this.orders.bundle(tx, row.id);
      await this.orders.access.log(
        tx,
        p,
        actor,
        'learn_package.save',
        'learn_packages',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version },
      );
      return packageView(row);
    });
  }
  entitlements(p: Principal) {
    return this.orders.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await syncUserGroups(tx, p.id);
      const rows = await effectiveLearning(tx, p.id);
      return rows.map(entitlementView);
    });
  }
  private async groupView(tx: GraphTx, g: GroupActivation) {
    const order = await tx.learnOrder.findUnique({
      where: { groupActivationId: g.id },
      select: { id: true },
    });
    const snapshot = g.snapshot as unknown as PackageSnapshot;
    const buyer =
      g.buyerType === 'SCHOOL'
        ? await tx.school.findUnique({ where: { id: g.buyerId }, select: { name: true } })
        : await tx.team.findUnique({ where: { id: g.buyerId }, select: { name: true } });
    const name = buyer?.name;
    const buyerName =
      typeof name === 'string'
        ? name
        : name && typeof name === 'object' && !Array.isArray(name)
          ? String(name['zh-CN'] ?? Object.values(name)[0] ?? '')
          : '';
    return {
      ...schoolRecord(g),
      buyerType: g.buyerType,
      buyerId: g.buyerId,
      buyerName,
      packageId: g.packageId,
      packageName: snapshot.name,
      seats: g.seats,
      usedSeats: g.usedSeats,
      validFrom: g.validFrom.toISOString(),
      validTo: g.validTo.toISOString(),
      status: g.status === 'ACTIVE' && g.validTo <= new Date() ? 'EXPIRED' : g.status,
      ...(g.paymentId ? { paymentId: g.paymentId } : {}),
      ...(order ? { learnOrderId: order.id } : {}),
      ...(g.grantReason ? { grantReason: g.grantReason } : {}),
    };
  }
  groups(p: Principal, q: LearningAdminQueryDto) {
    return this.orders.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where: Prisma.GroupActivationWhereInput = {
        packageId: q.packageId,
        ...(q.status === 'EXPIRED'
          ? { status: 'ACTIVE', validTo: { lte: new Date() } }
          : {
              status: q.status,
              ...(q.status === 'ACTIVE' ? { validTo: { gt: new Date() } } : {}),
            }),
      };
      const [rows, total] = await Promise.all([
        tx.groupActivation.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.groupActivation.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((r) => this.groupView(tx, r))), total, q);
    });
  }
  group(p: Principal, id: string) {
    return this.orders.run(p, false, async (tx) => {
      const g = await tx.groupActivation.findUnique({ where: { id } });
      if (!g) throw new BizException('NOT_FOUND');
      await this.orders.groupAllowed(tx, p, g.buyerType, g.buyerId);
      return this.groupView(tx, g);
    });
  }
  saveGroup(
    p: Principal,
    input: GroupActivationInputDto | GroupActivationPatchDto,
    actor: AuditActor,
    ua = '',
    id?: string,
  ) {
    return this.orders.run(p, true, async (tx) => {
      const old = id ? await tx.groupActivation.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || input.version !== old.version))
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as GroupActivationInputDto;
      await this.orders.groupAllowed(tx, p, v.buyerType, v.buyerId);
      if (old) {
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        await this.orders.groupAllowed(tx, p, old.buyerType, old.buyerId);
      }
      const config = await this.orders.config(tx),
        from = new Date(v.validFrom),
        to = new Date(v.validTo);
      if (
        !Number.isInteger(v.seats) ||
        v.seats < 1 ||
        v.seats > config.maxGroupSeats ||
        !Number.isFinite(+from) ||
        !Number.isFinite(+to) ||
        from >= to ||
        to <= new Date() ||
        to > addLearningMonths(from, config.maxMonths)
      )
        throw new BizException('VALIDATION_FAILED');
      let months = 1;
      while (months < config.maxMonths && to > addLearningMonths(from, months)) months++;
      const q = await this.orders.quote(
        tx,
        v.packageId,
        months,
        p.typ === 'user' ? v.expectedAmount : undefined,
        v.seats,
      );
      if (p.typ === 'user') {
        await this.orders.groupPurchaseAllowed(tx, p, v, ua);
        if (v.expectedAmount === undefined || v.expectedAmount !== q.amount)
          throw new BizException('VALIDATION_FAILED', 409, {
            reason: 'CONFIRM_GROUP_AMOUNT',
            amount: q.amount,
            currency: q.currency,
          });
      }
      if (
        old &&
        (old.buyerType !== v.buyerType ||
          old.buyerId !== v.buyerId ||
          old.packageId !== v.packageId ||
          old.status !== 'ACTIVE' ||
          old.paymentId ||
          (await tx.learnOrder.count({ where: { groupActivationId: old.id } })))
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'PAID_GROUP_IMMUTABLE' });
      if (p.typ === 'admin' && !v.reason?.trim())
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'GRANT_REASON_REQUIRED' });
      if (old && v.seats < old.usedSeats) throw new BizException('INVALID_STATE_TRANSITION');
      if (
        !old &&
        (await tx.groupActivation.count({
          where: {
            buyerType: v.buyerType,
            buyerId: v.buyerId,
            packageId: v.packageId,
            status: { in: ['ACTIVE', 'PENDING_PAYMENT'] },
            validFrom: { lt: to },
            validTo: { gt: from },
          },
        }))
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'GROUP_PERIOD_OVERLAPS',
        });
      let row = old
        ? await tx.groupActivation.update({
            where: { id: old.id },
            data: {
              seats: v.seats,
              validFrom: from,
              validTo: to,
              grantReason: v.reason,
              status: 'status' in input ? input.status : old.status,
              version: { increment: 1 },
            },
          })
        : await tx.groupActivation.create({
            data: {
              id: ulid(),
              buyerType: v.buyerType,
              buyerId: v.buyerId,
              packageId: v.packageId,
              snapshot: q.snapshot as unknown as Prisma.InputJsonValue,
              seats: v.seats,
              validFrom: from,
              validTo: to,
              status: p.typ === 'admin' ? 'ACTIVE' : 'PENDING_PAYMENT',
              grantReason: p.typ === 'admin' ? v.reason : null,
            },
          });
      if (!old && p.typ === 'user') {
        const order = await this.orders.createTx(tx, p.id, q, months, row.id);
        if (!q.amount)
          await this.orders.paid(tx, order, {
            amount: 0,
            amountBase: 0,
            currency: q.currency,
            paidAt: new Date().toISOString(),
            reference: 'FREE',
          });
      } else await syncGroup(tx, row.id);
      row = await tx.groupActivation.findUniqueOrThrow({ where: { id: row.id } });
      await this.orders.access.log(
        tx,
        p,
        actor,
        'group_activation.save',
        'group_activations',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version, status: row.status, seats: row.seats },
        v.reason,
      );
      return this.groupView(tx, row);
    });
  }
  private async batchView(tx: GraphTx, b: RedeemCodeBatch) {
    return {
      ...schoolRecord(b),
      packageId: b.packageId,
      packageName: (b.snapshot as unknown as PackageSnapshot).name,
      count: b.count,
      months: b.months,
      validTo: b.validTo.toISOString(),
      channel: b.channel,
      status: b.status === 'ACTIVE' && b.validTo <= new Date() ? 'EXPIRED' : b.status,
      usedCount: await tx.redeemCode.count({ where: { batchId: b.id, status: 'USED' } }),
    };
  }
  batches(p: Principal, q: LearningAdminQueryDto) {
    return this.orders.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where: Prisma.RedeemCodeBatchWhereInput = {
        packageId: q.packageId,
        ...(q.status === 'EXPIRED'
          ? { status: 'ACTIVE', validTo: { lte: new Date() } }
          : {
              status: q.status,
              ...(q.status === 'ACTIVE' ? { validTo: { gt: new Date() } } : {}),
            }),
      };
      const [rows, total] = await Promise.all([
        tx.redeemCodeBatch.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: { id: 'desc' },
        }),
        tx.redeemCodeBatch.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((b) => this.batchView(tx, b))), total, q);
    });
  }
  batch(p: Principal, id: string) {
    return this.orders.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const b = await tx.redeemCodeBatch.findUnique({ where: { id } });
      if (!b) throw new BizException('NOT_FOUND');
      return this.batchView(tx, b);
    });
  }
  saveBatch(
    p: Principal,
    input: RedeemCodeBatchInputDto | RedeemCodeBatchPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.orders.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.redeemCodeBatch.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || input.version !== old.version))
        throw new BizException('VERSION_CONFLICT');
      const config = await this.orders.config(tx),
        v = { ...old, ...input } as RedeemCodeBatchInputDto,
        months = v.months ?? Math.min(config.redeemMonths, config.maxMonths);
      if (
        !Number.isInteger(v.count) ||
        v.count < 1 ||
        v.count > config.maxBatchCodes ||
        !Number.isInteger(months) ||
        months < 1 ||
        months > config.maxMonths ||
        !v.channel.trim() ||
        !Number.isFinite(+new Date(v.validTo)) ||
        new Date(v.validTo) <= new Date()
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        old &&
        (old.status !== 'ACTIVE' ||
          old.packageId !== v.packageId ||
          old.count !== v.count ||
          old.months !== months ||
          +new Date(v.validTo) > +old.validTo)
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'BATCH_GRANTS_IMMUTABLE',
        });
      const pkg = await this.orders.bundle(tx, v.packageId);
      const row = old
        ? await tx.redeemCodeBatch.update({
            where: { id: old.id },
            data: {
              channel: v.channel.trim(),
              validTo: new Date(v.validTo),
              status: 'status' in input ? input.status : old.status,
              version: { increment: 1 },
            },
          })
        : await tx.redeemCodeBatch.create({
            data: {
              id: ulid(),
              packageId: pkg.id,
              snapshot: packageSnapshot(pkg) as unknown as Prisma.InputJsonValue,
              count: v.count,
              months,
              validTo: new Date(v.validTo),
              channel: v.channel.trim(),
            },
          });
      if (!old) {
        const codes = Array.from({ length: row.count }, () => {
          const code = randomBytes(16).toString('hex').toUpperCase();
          return {
            id: ulid(),
            batchId: row.id,
            codeHash: sha256(code),
            codeCipher: encrypt(code, this.env),
          };
        });
        await tx.redeemCode.createMany({ data: codes });
      } else if (row.status === 'REVOKED')
        await tx.redeemCode.updateMany({
          where: { batchId: row.id, status: 'ACTIVE' },
          data: { status: 'REVOKED' },
        });
      await this.orders.access.log(
        tx,
        p,
        actor,
        'redeem_batch.save',
        'redeem_code_batches',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version, count: row.count, status: row.status },
      );
      return this.batchView(tx, row);
    });
  }
  codes(p: Principal, id: string, q: PaginationDto, actor: AuditActor) {
    return this.orders.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const batch = await tx.redeemCodeBatch.findUnique({ where: { id } });
      if (!batch) throw new BizException('NOT_FOUND');
      const rows = await tx.redeemCode.findMany({
        where: { batchId: id },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { id: 'asc' },
      });
      await this.orders.access.log(
        tx,
        p,
        actor,
        'redeem_batch.codes.read',
        'redeem_code_batches',
        id,
        null,
        { count: rows.length, page: q.page },
      );
      return pageResult(
        rows.map((c) => ({
          code: decrypt(c.codeCipher, this.env),
          status: c.status === 'ACTIVE' && batch.validTo <= new Date() ? 'EXPIRED' : c.status,
          ...(c.usedBy ? { usedBy: c.usedBy } : {}),
          ...(c.usedAt ? { usedAt: c.usedAt.toISOString() } : {}),
        })),
        batch.count,
        q,
      );
    });
  }
  exportCodes(p: Principal, id: string, actor: AuditActor) {
    return this.orders.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const batch = await tx.redeemCodeBatch.findUnique({ where: { id } });
      if (!batch) throw new BizException('NOT_FOUND');
      const codes = await tx.redeemCode.findMany({
        where: { batchId: id },
        orderBy: { id: 'asc' },
      });
      await this.orders.access.log(
        tx,
        p,
        actor,
        'redeem_batch.export',
        'redeem_code_batches',
        id,
        null,
        { count: codes.length },
      );
      return workbook(
        ['兑换码', '状态', '兑换截止（北京时间）', '开通月数', '使用人', '使用时间（北京时间）'],
        codes.map((c) => [
          decrypt(c.codeCipher, this.env),
          c.status === 'ACTIVE' && batch.validTo <= new Date() ? 'EXPIRED' : c.status,
          exportTime(batch.validTo),
          batch.months,
          c.usedBy,
          exportTime(c.usedAt),
        ]),
      );
    });
  }
  async redeem(p: Principal, raw: string, actor: AuditActor) {
    await this.rate.check('learning:redeem:' + p.id, 10, 60000);
    return this.orders.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const code = raw.trim().replace(/[\s-]/g, '').toUpperCase();
      if (!/^[A-F0-9]{32}$/.test(code)) throw new BizException('NOT_FOUND');
      const c = await tx.redeemCode.findUnique({ where: { codeHash: sha256(code) } });
      if (!c) throw new BizException('NOT_FOUND');
      const b = await tx.redeemCodeBatch.findUniqueOrThrow({ where: { id: c.batchId } });
      if (c.status === 'USED' && c.usedBy === p.id)
        return {
          alreadyRedeemed: true,
          entitlements: (
            await tx.entitlement.findMany({
              where: { userId: p.id, source: 'REDEEM', sourceId: c.id },
            })
          ).map(entitlementView),
        };
      if (c.status !== 'ACTIVE' || b.status !== 'ACTIVE' || b.validTo <= new Date())
        throw new BizException('NOT_FOUND');
      if ((await effectiveLearning(tx, p.id)).some((e) => e.packageId === b.packageId))
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'ALREADY_ENTITLED' });
      const used = await tx.redeemCode.updateMany({
        where: { id: c.id, status: 'ACTIVE' },
        data: { status: 'USED', usedBy: p.id, usedAt: new Date() },
      });
      if (!used.count) throw new BizException('INVALID_STATE_TRANSITION');
      const start = new Date();
      await grantLearning(
        tx,
        p.id,
        b.snapshot as unknown as PackageSnapshot,
        'REDEEM',
        c.id,
        start,
        addLearningMonths(start, b.months),
      );
      await this.orders.access.log(tx, p, actor, 'learn.redeem', 'redeem_codes', c.id, null, {
        batchId: b.id,
      });
      return {
        alreadyRedeemed: false,
        entitlements: (
          await tx.entitlement.findMany({
            where: { userId: p.id, source: 'REDEEM', sourceId: c.id },
          })
        ).map(entitlementView),
      };
    });
  }
}
