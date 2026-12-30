import { Audit, AuditActor } from '../../common/audit';
import { Injectable } from '@nestjs/common';
import { businessRange } from '../../common/date-range';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import {
  AdminCreateDto,
  AdminQueryDto,
  AdminUpdateDto,
  AuditQueryDto,
  RoleCreateDto,
  RoleUpdateDto,
} from './dto';
import { PERMISSIONS } from './permissions';
import { PaginationDto, pageResult, parseSort } from '../../common/pagination';

// Historical enrollment snapshots can contain raw notes and payment references.
// Return only structured reconciliation facts, leaving the stored audit unchanged.
function enrollmentAuditFacts(value: Prisma.JsonValue) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const facts: Prisma.JsonObject = {};
  for (const key of ['status', 'refundStatus', 'action', 'currency', 'refundedAt', 'updatedAt']) {
    const field = value[key];
    if (field === null || typeof field === 'string') facts[key] = field;
  }
  if (typeof value.refundAmountBase === 'number') facts.refundAmountBase = value.refundAmountBase;
  if (typeof value.hasAdminRemark === 'boolean') facts.hasAdminRemark = value.hasAdminRemark;
  return Object.keys(facts).length ? facts : null;
}

function inquiryAuditFacts(value: Prisma.JsonValue) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const facts: Prisma.JsonObject = {};
  for (const key of [
    'status',
    'decision',
    'updatedAt',
    'closedAt',
    'assigneeAdminId',
    'actorUserId',
  ]) {
    if (typeof value[key] === 'string' || value[key] === null) facts[key] = value[key];
  }
  if (typeof value.version === 'number') facts.version = value.version;
  if (typeof value.publishAnonymized === 'boolean')
    facts.publishAnonymized = value.publishAnonymized;
  return Object.keys(facts).length ? facts : null;
}

const adminSelect = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  phone: true,
  status: true,
  totpEnabled: true,
  mustChangePassword: true,
  failedLoginCount: true,
  lockedUntil: true,
  lastLoginAt: true,
  lastLoginIp: true,
  createdAt: true,
  updatedAt: true,
} as const;
@Injectable()
export class AdminManagement {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  async get(id: string) {
    const a = await this.db.client.admin.findFirst({
      where: { id, deletedAt: null },
      select: adminSelect,
    });
    if (!a) throw new BizException('NOT_FOUND');
    const links = await this.db.client.adminRole.findMany({ where: { adminId: id } });
    const roles = await this.db.client.role.findMany({
      where: { id: { in: links.map((l) => l.roleId) } },
    });
    return { ...a, roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name })) };
  }
  async list(q: AdminQueryDto) {
    let ids: string[] | undefined;
    if (q.roleCode) {
      const role = await this.db.client.role.findUnique({ where: { code: q.roleCode } });
      const links = role
        ? await this.db.client.adminRole.findMany({ where: { roleId: role.id } })
        : [];
      ids = links.map((l) => l.adminId);
    }
    const where = {
      deletedAt: q.deleted ? { not: null } : null,
      status: q.status,
      ...(ids ? { id: { in: ids } } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.client.admin.findMany({
        where,
        select: adminSelect,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: parseSort(q.sort, ['createdAt'], '-createdAt'),
      }),
      this.db.client.admin.count({ where }),
    ]);
    return pageResult(items, total, q);
  }
  private async validateRoles(tx: Prisma.TransactionClient, ids: string[]) {
    if ((await tx.role.count({ where: { id: { in: ids } } })) !== ids.length)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'roleIds', message: 'Unknown role' },
      ]);
  }
  async create(input: AdminCreateDto, actor: AuditActor) {
    if (input.username.toLowerCase() === input.password.toLowerCase())
      throw new BizException('VALIDATION_FAILED');
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const id = ulid();
    try {
      await this.db.client.$transaction(async (tx) => {
        await this.validateRoles(tx, input.roleIds);
        await tx.admin.create({
          data: {
            id,
            username: input.username,
            passwordHash,
            displayName: input.displayName,
            email: input.email,
            phone: input.phone,
            status: 'ACTIVE',
            totpEnabled: false,
            mustChangePassword: true,
          },
        });
        await tx.adminRole.createMany({
          data: input.roleIds.map((roleId) => ({ adminId: id, roleId })),
        });
        await this.audit.write(
          { ...actor, action: 'admin.create', resourceType: 'admin', resourceId: id, after: input },
          tx,
        );
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'username', message: 'Already in use' },
        ]);
      throw e;
    }
    return this.get(id);
  }
  async update(id: string, input: AdminUpdateDto, actor: AuditActor, remove = false) {
    await this.db.client.$transaction(async (tx) => {
      // Serialize role membership changes to preserve the last active super administrator.
      await tx.$queryRaw`SELECT id FROM roles WHERE code='SUPER_ADMIN' FOR UPDATE`;
      const current = await tx.admin.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw new BizException('NOT_FOUND');
      if (id === actor.adminId && (remove || input.status === 'DISABLED'))
        throw new BizException('FORBIDDEN');
      const superRole = await tx.role.findUnique({ where: { code: 'SUPER_ADMIN' } });
      const links = superRole
        ? await tx.adminRole.findMany({ where: { roleId: superRole.id } })
        : [];
      const removesSuper =
        remove ||
        input.status === 'DISABLED' ||
        (input.roleIds !== undefined && superRole && !input.roleIds.includes(superRole.id));
      if (removesSuper && links.some((l) => l.adminId === id) && current.status === 'ACTIVE') {
        const count = await tx.admin.count({
          where: {
            id: { in: links.map((l) => l.adminId), not: id },
            status: 'ACTIVE',
            deletedAt: null,
          },
        });
        if (count === 0) throw new BizException('FORBIDDEN', 403, { reason: 'LAST_SUPER_ADMIN' });
      }
      const previousRoles = await tx.adminRole.findMany({ where: { adminId: id } });
      const { roleIds, ...data } = input;
      if (roleIds) {
        await this.validateRoles(tx, roleIds);
        await tx.adminRole.deleteMany({ where: { adminId: id } });
        await tx.adminRole.createMany({ data: roleIds.map((roleId) => ({ adminId: id, roleId })) });
      }
      await tx.admin.update({
        where: { id },
        data: { ...data, ...(remove ? { deletedAt: new Date(), status: 'DISABLED' } : {}) },
      });
      await this.audit.write(
        {
          ...actor,
          action: remove ? 'admin.delete' : 'admin.update',
          resourceType: 'admin',
          resourceId: id,
          before: { ...current, roleIds: previousRoles.map((link) => link.roleId) },
          after: input,
        },
        tx,
      );
      if (remove || input.status === 'DISABLED')
        await tx.adminSession.updateMany({
          where: { adminId: id },
          data: { revokedAt: new Date() },
        });
    });
    return remove ? undefined : this.get(id);
  }
  async restore(id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admins WHERE id=${id} FOR UPDATE`;
      const before = await tx.admin.findFirst({ where: { id, deletedAt: { not: null } } });
      if (!before) throw new BizException('NOT_FOUND');
      const after = await tx.admin.update({
        where: { id },
        data: { deletedAt: null, status: 'DISABLED' },
      });
      await this.audit.write(
        { ...actor, action: 'admin.restore', resourceType: 'admin', resourceId: id, before, after },
        tx,
      );
    });
    return this.get(id);
  }
  async resetPassword(id: string, actor: AuditActor) {
    await this.get(id);
    const temporaryPassword = 'Aa1' + randomBytes(18).toString('base64url');
    const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
    await this.db.client.$transaction(async (tx) => {
      await tx.admin.update({ where: { id }, data: { passwordHash, mustChangePassword: true } });
      await tx.adminSession.updateMany({ where: { adminId: id }, data: { revokedAt: new Date() } });
      await this.audit.write(
        {
          ...actor,
          action: 'admin.reset_password',
          resourceType: 'admin',
          resourceId: id,
          after: { password: '***', mustChangePassword: true },
        },
        tx,
      );
    });
    return { temporaryPassword };
  }
  async reset2fa(id: string, actor: AuditActor) {
    if (id === actor.adminId) throw new BizException('FORBIDDEN');
    await this.get(id);
    await this.db.client.$transaction(async (tx) => {
      await tx.admin.update({
        where: { id },
        data: { totpEnabled: false, totpSecretCipher: null },
      });
      await tx.adminSession.updateMany({ where: { adminId: id }, data: { revokedAt: new Date() } });
      await this.audit.write(
        {
          ...actor,
          action: 'admin.reset_2fa',
          resourceType: 'admin',
          resourceId: id,
          after: { totpEnabled: false },
        },
        tx,
      );
    });
  }
  async roles(q: PaginationDto) {
    if (q.sort) throw new BizException('VALIDATION_FAILED');
    const [items, total] = await Promise.all([
      this.db.client.role.findMany({
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { code: 'asc' },
      }),
      this.db.client.role.count(),
    ]);
    return pageResult(items, total, q);
  }
  async role(id: string) {
    const r = await this.db.client.role.findUnique({ where: { id } });
    if (!r) throw new BizException('NOT_FOUND');
    return r;
  }
  private validPermissions(p: string[]) {
    if (p.some((v) => !(PERMISSIONS as readonly string[]).includes(v)))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'permissions', message: 'Unknown permission' },
      ]);
  }
  async createRole(input: RoleCreateDto, actor: AuditActor) {
    this.validPermissions(input.permissions);
    try {
      return await this.db.client.$transaction(async (tx) => {
        const role = await tx.role.create({ data: { id: ulid(), ...input, builtIn: false } });
        await this.audit.write(
          {
            ...actor,
            action: 'role.create',
            resourceType: 'role',
            resourceId: role.id,
            after: input,
          },
          tx,
        );
        return role;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'code', message: 'Already in use' },
        ]);
      throw e;
    }
  }
  async updateRole(id: string, input: RoleUpdateDto, actor: AuditActor) {
    return this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM roles WHERE id=${id} FOR UPDATE`;
      const before = await tx.role.findUnique({ where: { id } });
      if (!before) throw new BizException('NOT_FOUND');
      const { expectedPermissions, permissions, ...metadata } = input;
      const data: Prisma.RoleUpdateInput = metadata;
      if (permissions != null) {
        if (before.code === 'SUPER_ADMIN') throw new BizException('FORBIDDEN');
        const previous = Array.isArray(before.permissions)
          ? before.permissions.filter((code): code is string => typeof code === 'string')
          : [];
        if (
          expectedPermissions &&
          (previous.length !== expectedPermissions.length ||
            previous.some((code) => !expectedPermissions.includes(code)))
        )
          throw new BizException('VERSION_CONFLICT');
        const known = new Set<string>(PERMISSIONS);
        const preserved = previous.filter((code) => !known.has(code));
        this.validPermissions(permissions.filter((code) => !preserved.includes(code)));
        data.permissions = [...new Set([...permissions, ...preserved])];
      }
      const after = await tx.role.update({ where: { id }, data });
      await this.audit.write(
        { ...actor, action: 'role.update', resourceType: 'role', resourceId: id, before, after },
        tx,
      );
      return after;
    });
  }
  async deleteRole(id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM roles WHERE id=${id} FOR UPDATE`;
      const before = await tx.role.findUnique({ where: { id } });
      if (!before) throw new BizException('NOT_FOUND');
      if (before.builtIn) throw new BizException('FORBIDDEN');
      if (await tx.adminRole.count({ where: { roleId: id } }))
        throw new BizException('INVALID_STATE_TRANSITION');
      await tx.role.delete({ where: { id } });
      await this.audit.write(
        { ...actor, action: 'role.delete', resourceType: 'role', resourceId: id, before },
        tx,
      );
    });
  }
  async auditLogs(q: AuditQueryDto) {
    if (q.sort) throw new BizException('VALIDATION_FAILED');
    const where = {
      adminId: q.adminId,
      action: q.action,
      resourceType: q.resourceType,
      resourceId: q.resourceId,
      createdAt: businessRange(q),
    };
    const [items, total] = await Promise.all([
      this.db.client.auditLog.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      this.db.client.auditLog.count({ where }),
    ]);
    // Historical audit diffs often omit the task source. An absent task cannot establish visibility.
    const taskIds = [
      ...new Set(
        items.flatMap((item) =>
          item.resourceType === 'ops_tasks' && item.resourceId ? [item.resourceId] : [],
        ),
      ),
    ];
    const otherTasks = new Set(
      taskIds.length
        ? (
            await this.db.client.opsTask.findMany({
              where: {
                id: { in: taskIds },
                source: { not: 'INQUIRY' },
                refType: { not: 'RESULTS_INQUIRY' },
              },
              select: { id: true },
            })
          ).map((task) => task.id)
        : [],
    );
    return pageResult(
      items.map((item) => {
        const inquiry =
          item.resourceType === 'RESULTS_INQUIRY' ||
          (item.resourceType === 'ops_tasks' && !otherTasks.has(item.resourceId ?? ''));
        if (!inquiry && item.resourceType !== 'enrollments') return item;
        const facts = inquiry ? inquiryAuditFacts : enrollmentAuditFacts;
        return { ...item, before: facts(item.before), after: facts(item.after), reason: null };
      }),
      total,
      q,
    );
  }
}
