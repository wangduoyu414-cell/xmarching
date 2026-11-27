import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import {
  Membership,
  MembershipLevel,
  Country,
  Locale,
  Prisma,
  ConsentDocKey,
  MembershipStatus,
} from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { decrypt, encrypt } from '../../common/crypto';
import { nextNumber } from '../../common/concurrency';
import { resolveText } from '../../common/i18n';
import { HttpRequest } from '../../common/http';
import { Audit, AuditActor } from '../../common/audit';
import { RateLimit } from '../../common/redis-tools';
import { pageResult, parseSort } from '../../common/pagination';
import { businessRange } from '../../common/date-range';
import { Settings, businessDate } from '../site/settings';
import { Consents } from '../auth/consents';
import { lockAccount } from '../auth/account-state';
import { Verification } from '../auth/verification';
import { Notifications } from '../notifications/notifications';
import { Jobs } from '../../jobs/jobs';
import { MembershipInputDto, MembershipQueryDto, MembershipReviewDto } from './dto';
import { identityHash, maskIdentity, membershipEnd, normalizeIdentity } from './identity';
const CONSENTS: ConsentDocKey[] = ['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'];
interface MemberConfig {
  defaultLevelCode: string;
  expiryReminderDays: number;
  adminNotifyEmails: string[];
}
@Injectable()
export class Memberships implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly verification: Verification,
    private readonly notifications: Notifications,
    private readonly audit: Audit,
    private readonly rate: RateLimit,
    private readonly jobs: Jobs,
  ) {
    jobs.register('membership.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('membership.expire', 86400000);
  }
  async levels(lang: string) {
    const [levels, locales] = await Promise.all([
      this.db.client.membershipLevel.findMany({
        where: { enabled: true, deletedAt: null },
        orderBy: { sort: 'asc' },
      }),
      this.db.client.locale.findMany(),
    ]);
    return levels.map((l) => ({
      code: l.code,
      name: resolveText(l.name, lang, locales).value,
      description: resolveText(l.description, lang, locales).value,
      registrationDiscountRate: l.registrationDiscountRate?.toNumber() ?? null,
      validityMonths: l.validityMonths,
      requiresReview: l.requiresReview,
    }));
  }
  async exportViews(rows: Membership[], lang: string) {
    const [levels, countries, locales] = await Promise.all([
      this.db.client.membershipLevel.findMany(),
      this.db.client.country.findMany(),
      this.db.client.locale.findMany(),
    ]);
    const byLevel = new Map(levels.map((l) => [l.id, l])),
      byCountry = new Map(countries.map((c) => [c.code, c]));
    return Promise.all(
      rows.map((row) =>
        this.view(row, lang, false, {
          level: byLevel.get(row.levelId)!,
          country: byCountry.get(row.country)!,
          locales,
        }),
      ),
    );
  }
  async view(
    row: Membership,
    lang: string,
    admin = false,
    context?: { level: MembershipLevel; country: Country; locales: Locale[] },
  ) {
    const [level, country, locales] = context
      ? ([context.level, context.country, context.locales] as const)
      : await Promise.all([
          this.db.client.membershipLevel.findUniqueOrThrow({ where: { id: row.levelId } }),
          this.db.client.country.findUniqueOrThrow({ where: { code: row.country } }),
          this.db.client.locale.findMany(),
        ]);
    const value = {
      id: row.id,
      level: { code: level.code, name: resolveText(level.name, lang, locales).value },
      type: row.type,
      role: row.role,
      realName: row.realName ?? row.organizationName ?? '',
      idType: row.idType,
      idNumberMasked: row.idNumberMasked ?? '',
      phone:
        row.phoneCountryCode && row.phone
          ? { countryCode: row.phoneCountryCode, number: row.phone }
          : null,
      email: row.email,
      country: { code: country.code, name: resolveText(country.name, lang, locales).value },
      region: row.region,
      occupation: row.occupation,
      organizationName: row.organizationName,
      remark: row.remark,
      status: row.status,
      memberNo: row.memberNo,
      validFrom: row.validFrom,
      validTo: row.validTo,
      rejectReason: row.rejectReason,
      revokeReason: row.revokeReason,
      submittedAt: row.submittedAt,
      reviewedAt: row.reviewedAt,
    };
    if (!admin) return value;
    const [user, reviewer, logs] = await Promise.all([
      this.db.client.user.findUniqueOrThrow({
        where: { id: row.userId },
        select: { id: true, nickname: true },
      }),
      row.reviewedBy
        ? this.db.client.admin.findUnique({
            where: { id: row.reviewedBy },
            select: { displayName: true },
          })
        : null,
      this.db.client.statusLog.findMany({
        where: { entityType: 'MEMBERSHIP', entityId: row.id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return {
      ...value,
      user: { ...user, nickname: user.nickname ?? '' },
      reviewedByName: reviewer?.displayName ?? null,
      statusLogs: logs.map((l) => ({
        status: l.toStatus,
        action: l.action,
        at: l.createdAt,
        remark: l.remark,
      })),
    };
  }
  async latest(userId: string, lang: string) {
    const row = await this.db.client.membership.findFirst({
      where: { userId },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    });
    return row ? this.view(row, lang) : null;
  }
  private async level(tx: Prisma.TransactionClient, code: string) {
    await tx.$queryRaw`SELECT id FROM membership_levels WHERE code=${code} FOR UPDATE`;
    const l = await tx.membershipLevel.findFirst({
      where: { code, enabled: true, deletedAt: null },
    });
    if (!l)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'levelCode', message: 'Enabled membership level required' },
      ]);
    return l;
  }
  private async log(
    tx: Prisma.TransactionClient,
    row: Membership,
    from: MembershipStatus | null,
    action: string,
    actorType: 'USER' | 'ADMIN' | 'SYSTEM',
    actorId: string | null,
    remark: string | null = null,
  ) {
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'MEMBERSHIP',
        entityId: row.id,
        fromStatus: from,
        toStatus: row.status,
        action,
        actorType,
        actorId,
        remark,
      },
    });
  }
  private async notify(tx: Prisma.TransactionClient, row: Membership, key: string) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
    await this.notifications.user(
      key,
      user,
      {
        link: '/me/membership',
        memberNo: row.memberNo ?? '',
        reason: row.rejectReason ?? row.revokeReason ?? '',
        validTo: row.validTo?.toISOString() ?? '',
        validityZh: row.validTo ? businessDate(row.validTo) : '长期有效',
        validityEn: row.validTo ? businessDate(row.validTo) : 'No expiration date',
        realName: row.realName ?? row.organizationName ?? '',
      },
      tx,
    );
  }
  private async expireRow(tx: Prisma.TransactionClient, row: Membership, now: Date) {
    if (row.status !== 'APPROVED' || !row.validTo || row.validTo >= now) return row;
    const changed = await tx.membership.update({
      where: { id: row.id },
      data: { status: 'EXPIRED', activeKey: null, activeIdHash: null },
    });
    await this.log(tx, changed, row.status, 'EXPIRE', 'SYSTEM', null);
    await this.notify(tx, changed, 'MEMBERSHIP_EXPIRED');
    return changed;
  }
  private async approval(tx: Prisma.TransactionClient, level: MembershipLevel, now: Date) {
    return {
      status: 'APPROVED' as const,
      memberNo: await nextNumber(tx, 'member', now),
      validFrom: now,
      validTo: membershipEnd(now, level.validityMonths),
      reviewedAt: now,
    };
  }
  async submit(input: MembershipInputDto, req: HttpRequest, lang: string) {
    await this.rate.submission('membership', req.principal!.id);
    if (
      (input.type === 'ORGANIZATION' || input.role === 'TEAM_LEADER') &&
      !input.organizationName?.trim()
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'organizationName', message: 'Organization name required' },
      ]);
    if (input.consents.some((c) => !CONSENTS.includes(c.key)))
      throw new BizException('CONSENT_OUTDATED');
    const normalized = normalizeIdentity(input.idType, input.idNumber),
      hash = identityHash(input.idType, normalized, this.env);
    if (input.phone) await this.verification.target('SMS', input.phone);
    if (input.email) await this.verification.target('EMAIL', undefined, input.email);
    const config = await this.settings.get<MemberConfig>('membership.config');
    let result: Membership;
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          const user = await lockAccount(tx, req.principal!.id, {
            active: true,
            sessionId: req.principal!.sessionId,
          });
          if (!user.verifiedPhoneKey && !user.verifiedEmailKey)
            throw new BizException('CONTACT_NOT_VERIFIED');
          const now = new Date();
          const own = await tx.membership.findFirst({ where: { activeKey: user.id } });
          if (own) {
            await tx.$queryRaw`SELECT id FROM memberships WHERE id=${own.id} FOR UPDATE`;
            const existing = await tx.membership.findUniqueOrThrow({ where: { id: own.id } });
            if ((await this.expireRow(tx, existing, now)).activeKey)
              throw new BizException('MEMBERSHIP_EXISTS');
          }
          // Serialize claims on a document without retaining its plaintext in a lock or cache key.
          const lock = 'member-id:' + hash.slice(0, 54);
          await tx.sequence.upsert({
            where: { name: lock },
            create: { name: lock, value: 0 },
            update: { value: { increment: 0 } },
          });
          const other = await tx.membership.findFirst({ where: { activeIdHash: hash } });
          if (other) {
            await tx.$queryRaw`SELECT id FROM memberships WHERE id=${other.id} FOR UPDATE`;
            const current = await tx.membership.findUniqueOrThrow({ where: { id: other.id } });
            if ((await this.expireRow(tx, current, now)).activeIdHash)
              throw new BizException('ID_NUMBER_IN_USE');
          }
          const level = await this.level(tx, input.levelCode ?? config.defaultLevelCode);
          if (!(await tx.country.findFirst({ where: { code: input.country, enabled: true } })))
            throw new BizException('VALIDATION_FAILED');
          await this.consents.validate(input.consents, CONSENTS, lang, tx);
          const encrypted = encrypt(normalized, this.env),
            separator = encrypted.indexOf(':');
          const row = await tx.membership.create({
            data: {
              id: ulid(),
              userId: user.id,
              levelId: level.id,
              type: input.type,
              role: input.role,
              realName: input.realName,
              idType: input.idType,
              idNumberCipher: encrypted.slice(separator + 1),
              idNumberKeyVersion: Number(encrypted.slice(0, separator)),
              idNumberHash: hash,
              idNumberMasked: maskIdentity(input.idType, normalized),
              phoneCountryCode:
                input.phone?.countryCode ?? (user.verifiedPhoneKey ? user.phoneCountryCode : null),
              phone: input.phone?.number ?? (user.verifiedPhoneKey ? user.phone : null),
              email: input.email?.toLowerCase() ?? user.verifiedEmailKey,
              country: input.country,
              region: input.region,
              occupation: input.occupation,
              organizationName: input.organizationName,
              remark: input.remark,
              status: 'PENDING',
              activeKey: user.id,
              activeIdHash: hash,
              consentVersions: input.consents.map((c) => ({ key: c.key, version: c.version })),
              submittedAt: now,
              ...(!level.requiresReview ? await this.approval(tx, level, now) : {}),
            },
          });
          await this.consents.record(user.id, input.consents, lang, req, tx);
          await this.log(
            tx,
            row,
            null,
            level.requiresReview ? 'SUBMIT' : 'APPROVE',
            'USER',
            user.id,
          );
          await this.notify(
            tx,
            row,
            level.requiresReview ? 'MEMBERSHIP_SUBMITTED' : 'MEMBERSHIP_APPROVED',
          );
          if (level.requiresReview)
            for (const email of config.adminNotifyEmails)
              await this.notifications.send(
                'ADMIN_NEW_MEMBERSHIP',
                'EMAIL',
                email,
                'zh-CN',
                {
                  realName: row.realName ?? row.organizationName ?? '',
                  membershipId: row.id,
                  reviewUrl: new URL(
                    '/members/memberships?id=' + row.id,
                    this.env.get('ADMIN_ORIGIN'),
                  ).href,
                },
                undefined,
                undefined,
                tx,
              );
          return row;
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        if (await this.db.client.membership.findFirst({ where: { activeKey: req.principal!.id } }))
          throw new BizException('MEMBERSHIP_EXISTS');
        throw new BizException('ID_NUMBER_IN_USE');
      }
      throw e;
    }
    return this.view(result, lang);
  }
  private async locked(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.membership.findUnique({ where: { id } });
    if (!found) throw new BizException('NOT_FOUND');
    // Same lock order as account deletion: user before membership.
    await tx.$queryRaw`SELECT id FROM users WHERE id=${found.userId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM memberships WHERE id=${id} FOR UPDATE`;
    return tx.membership.findUniqueOrThrow({ where: { id } });
  }
  async withdraw(id: string, req: HttpRequest, lang: string) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, req.principal!.id, {
          active: true,
          sessionId: req.principal!.sessionId,
        });
        const found = await tx.membership.findFirst({ where: { id, userId: req.principal!.id } });
        if (!found) throw new BizException('NOT_FOUND');
        await tx.$queryRaw`SELECT id FROM memberships WHERE id=${id} FOR UPDATE`;
        const current = await tx.membership.findUniqueOrThrow({ where: { id } });
        if (current.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
        const row = await tx.membership.update({
          where: { id },
          data: { status: 'WITHDRAWN', activeKey: null, activeIdHash: null },
        });
        await this.log(tx, row, current.status, 'WITHDRAW', 'USER', req.principal!.id);
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.view(row, lang);
  }
  async review(id: string, input: MembershipReviewDto, actor: AuditActor, lang: string) {
    if (input.action === 'REJECT' && !input.reason?.trim())
      throw new BizException('VALIDATION_FAILED');
    const row = await this.db.client.$transaction(
      async (tx) => {
        const current = await this.locked(tx, id);
        if (current.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
        if (input.action === 'APPROVE') await lockAccount(tx, current.userId, { active: true });
        let level: MembershipLevel;
        if (input.levelCode) level = await this.level(tx, input.levelCode);
        else {
          await tx.$queryRaw`SELECT id FROM membership_levels WHERE id=${current.levelId} FOR UPDATE`;
          level = await tx.membershipLevel.findUniqueOrThrow({ where: { id: current.levelId } });
        }
        if (input.action === 'APPROVE' && (!level.enabled || level.deletedAt))
          throw new BizException('VALIDATION_FAILED');
        const row = await tx.membership.update({
          where: { id },
          data:
            input.action === 'APPROVE'
              ? {
                  ...(await this.approval(tx, level, new Date())),
                  levelId: level.id,
                  reviewedBy: actor.adminId,
                }
              : {
                  status: 'REJECTED',
                  activeKey: null,
                  activeIdHash: null,
                  rejectReason: input.reason,
                  reviewedAt: new Date(),
                  reviewedBy: actor.adminId,
                },
        });
        await this.log(
          tx,
          row,
          current.status,
          input.action,
          'ADMIN',
          actor.adminId,
          input.reason ?? null,
        );
        await this.audit.write(
          {
            ...actor,
            action: 'membership.review',
            resourceType: 'memberships',
            resourceId: id,
            before: { status: current.status },
            after: { status: row.status, levelId: row.levelId },
            reason: input.reason,
          },
          tx,
        );
        await this.notify(
          tx,
          row,
          input.action === 'APPROVE' ? 'MEMBERSHIP_APPROVED' : 'MEMBERSHIP_REJECTED',
        );
        return row;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    return this.view(row, lang, true);
  }
  async revoke(id: string, reason: string, actor: AuditActor, lang: string) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        const current = await this.locked(tx, id);
        if (current.status !== 'APPROVED') throw new BizException('INVALID_STATE_TRANSITION');
        const row = await tx.membership.update({
          where: { id },
          data: { status: 'REVOKED', revokeReason: reason, activeKey: null, activeIdHash: null },
        });
        await this.log(tx, row, current.status, 'REVOKE', 'ADMIN', actor.adminId, reason);
        await this.audit.write(
          {
            ...actor,
            action: 'membership.revoke',
            resourceType: 'memberships',
            resourceId: id,
            before: { status: current.status },
            after: { status: row.status },
            reason,
          },
          tx,
        );
        await this.notify(tx, row, 'MEMBERSHIP_REVOKED');
        return row;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    return this.view(row, lang, true);
  }
  async reveal(id: string, reason: string, actor: AuditActor) {
    await this.rate.check('membership-reveal:' + actor.adminId, 20, 3600000);
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.locked(tx, id);
        if (!row.idNumberCipher) throw new BizException('NOT_FOUND');
        const idNumber = decrypt(row.idNumberKeyVersion + ':' + row.idNumberCipher, this.env);
        await this.audit.write(
          {
            ...actor,
            action: 'membership.reveal_id_number',
            resourceType: 'memberships',
            resourceId: id,
            reason,
          },
          tx,
        );
        return { idNumber };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async detail(id: string, lang: string) {
    const row = await this.db.client.membership.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row, lang, true);
  }
  async filter(q: MembershipQueryDto): Promise<Prisma.MembershipWhereInput> {
    const range = businessRange(q);
    const level = q.levelCode
      ? await this.db.client.membershipLevel.findUnique({ where: { code: q.levelCode } })
      : null;
    return {
      status: q.status,
      type: q.type,
      role: q.role,
      country: q.country,
      ...(q.levelCode ? { levelId: level?.id ?? '' } : {}),
      ...(q.from || q.to ? { submittedAt: range } : {}),
      ...(q.q
        ? {
            OR: [
              { realName: { contains: q.q } },
              { memberNo: { contains: q.q } },
              { phone: { contains: q.q } },
              { email: { contains: q.q } },
            ],
          }
        : {}),
    };
  }
  async list(q: MembershipQueryDto, lang: string) {
    const where = await this.filter(q),
      orderBy = parseSort(q.sort, ['submittedAt', 'reviewedAt'], '-submittedAt');
    const [rows, total] = await Promise.all([
      this.db.client.membership.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.membership.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r, lang, true))), total, q);
  }
  async expire() {
    const config = await this.settings.get<MemberConfig>('membership.config'),
      now = new Date(),
      cutoff = new Date(now.getTime() + config.expiryReminderDays * 86400000);
    let cursor = '';
    for (;;) {
      const rows = await this.db.client.membership.findMany({
        where: {
          id: { gt: cursor },
          status: 'APPROVED',
          validTo: { lte: cutoff },
          OR: [{ validTo: { lt: now } }, { expiryRemindedAt: null }],
        },
        orderBy: { id: 'asc' },
        take: 100,
      });
      if (!rows.length) return;
      for (const row of rows)
        await this.db.client.$transaction(
          async (tx) => {
            const current = await this.locked(tx, row.id);
            if (current.status !== 'APPROVED' || !current.validTo || current.validTo > cutoff)
              return;
            if (current.validTo < now) await this.expireRow(tx, current, now);
            else if (!current.expiryRemindedAt) {
              await this.notify(tx, current, 'MEMBERSHIP_EXPIRING');
              await tx.membership.update({
                where: { id: current.id },
                data: { expiryRemindedAt: now },
              });
            }
          },
          { isolationLevel: 'ReadCommitted', timeout: 15000 },
        );
      cursor = rows[rows.length - 1].id;
    }
  }
}
