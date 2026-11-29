import { resolveText, validateLText } from '../../common/i18n';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { GraphAccess, GraphTx, graphText } from './graph-access';
import {
  OrgCategoryInputDto,
  OrgCategoryPatchDto,
  OrgMemberInputDto,
  OrgMemberPatchDto,
} from './organizations.dto';
import { PlanListQueryDto } from './shared.dto';
import { schoolRecord } from './school-access';
import { OrgBilling } from './org-billing';

@Injectable()
export class GraphOrganizations {
  constructor(
    private readonly access: GraphAccess,
    private readonly billing: OrgBilling,
  ) {}
  private run<T>(p: Principal, fn: (tx: GraphTx) => Promise<T>, write = true) {
    return this.access.run(p, fn, 'ecosystem_organizations', write, 'organizations');
  }
  async categories(q: PlanListQueryDto, p?: Principal, id?: string, lang = 'zh-CN') {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.feature(tx, 'organizations');
      const locales = await tx.locale.findMany();
      const rows = (
        await tx.orgCategory.findMany({ where: id ? { id } : {}, orderBy: { code: 'asc' } })
      ).filter(
        (r) =>
          !q.q ||
          [r.code, ...Object.values(r.name as Record<string, string>)].some((v) =>
            v.toLocaleLowerCase().includes(q.q!.toLocaleLowerCase()),
          ),
      );
      const views = rows.map((r) => {
        const text = resolveText(r.name, lang, locales);
        return {
          ...schoolRecord(r),
          code: r.code,
          ...(p
            ? { name: r.name }
            : { name: text.value, locale: text.locale ?? lang, isFallback: text.locale !== lang }),
          ...(r.parentCode ? { parentCode: r.parentCode } : {}),
          ...(r.rfqTemplateId ? { rfqTemplateId: r.rfqTemplateId } : {}),
          defaultLeadDays: r.defaultLeadDays,
        };
      });
      if (id) {
        if (!views[0]) throw new BizException('NOT_FOUND');
        return views[0];
      }
      return p
        ? pageResult(views.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), views.length, q)
        : views;
    };
    return p ? this.run(p, read, false) : this.access.db.client.$transaction(read);
  }
  async saveCategory(
    p: Principal,
    input: OrgCategoryInputDto | OrgCategoryPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.orgCategory.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || old.version !== input.version))
        throw new BizException('VERSION_CONFLICT');
      const code = input.code ?? old?.code,
        name = graphText(input.name ?? old?.name);
      validateLText(name, await tx.locale.findMany(), true, 'name');
      if (Object.values(name).some((v) => v.length > 200))
        throw new BizException('VALIDATION_FAILED');
      if (
        !code ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(code) ||
        !name ||
        (old && code !== old.code) ||
        (input.defaultLeadDays ?? 0) > 3650
      )
        throw new BizException('VALIDATION_FAILED');
      let parentCode = input.parentCode ?? old?.parentCode;
      const seen = new Set([code]);
      while (parentCode) {
        if (seen.has(parentCode)) throw new BizException('VALIDATION_FAILED');
        seen.add(parentCode);
        const parent = await tx.orgCategory.findUnique({ where: { code: parentCode } });
        if (!parent) throw new BizException('NOT_FOUND');
        parentCode = parent.parentCode;
      }
      // RFQ templates are introduced by the matching module, not accepted as dangling references.
      if (input.rfqTemplateId) throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        code,
        name,
        parentCode: input.parentCode,
        defaultLeadDays: input.defaultLeadDays,
      };
      const row = old
        ? await tx.orgCategory.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.orgCategory.create({ data: { id: ulid(), ...data } });
      await this.access.log(tx, p, actor, 'org_category.save', 'org_categories', row.id, old, row);
      return {
        ...schoolRecord(row),
        code: row.code,
        name: row.name,
        ...(row.parentCode ? { parentCode: row.parentCode } : {}),
        defaultLeadDays: row.defaultLeadDays,
      };
    });
  }
  async members(p: Principal, orgId: string, q: PlanListQueryDto) {
    return this.run(
      p,
      async (tx) => {
        if (!(await this.access.orgAllowed(tx, p, orgId))) throw new BizException('FORBIDDEN');
        const where = { orgId, ...(q.status ? { status: q.status } : {}) };
        return pageResult(
          (
            await tx.orgMember.findMany({
              where,
              orderBy: { createdAt: 'asc' },
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
            })
          ).map((r) => ({
            ...schoolRecord(r),
            orgId,
            userId: r.userId,
            role: r.role,
            status: r.status,
            ...(r.title ? { title: r.title } : {}),
          })),
          await tx.orgMember.count({ where }),
          q,
        );
      },
      false,
    );
  }
  async saveMember(
    p: Principal,
    orgId: string,
    input: OrgMemberInputDto | OrgMemberPatchDto,
    actor: AuditActor,
    id?: string,
    revoke = false,
  ) {
    return this.run(p, async (tx) => {
      if (!(await this.access.orgAllowed(tx, p, orgId))) throw new BizException('FORBIDDEN');
      const old = id ? await tx.orgMember.findFirst({ where: { id, orgId } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || old.version !== input.version))
        throw new BizException('VERSION_CONFLICT');
      if (old && input.userId && old.userId !== input.userId)
        throw new BizException('INVALID_STATE_TRANSITION');
      const userId = old?.userId ?? input.userId;
      if (!userId) throw new BizException('VALIDATION_FAILED');
      await lockAccount(tx, userId, { active: true });
      // A delegated administrator cannot replace ownership or create a peer administrator.
      if (p.typ !== 'admin') {
        const owner = await tx.orgMember.findFirst({
          where: { orgId, userId: p.id, role: 'OWNER', status: 'ACTIVE' },
        });
        if (
          input.role === 'OWNER' ||
          old?.role === 'OWNER' ||
          (!owner && (input.role === 'ADMIN' || old?.role === 'ADMIN'))
        )
          throw new BizException('FORBIDDEN');
      }
      if (
        old?.role === 'OWNER' &&
        (revoke || (input.role && input.role !== 'OWNER')) &&
        (await tx.orgMember.count({ where: { orgId, role: 'OWNER', status: 'ACTIVE' } })) <= 1
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        userId,
        role: input.role,
        title: input.title,
        status: revoke ? 'REVOKED' : 'ACTIVE',
      };
      if (p.typ !== 'admin' && !revoke && (!old || old.status !== 'ACTIVE')) {
        const benefits = await this.billing.entitlement(tx, orgId);
        if (
          (await tx.orgMember.count({ where: { orgId, status: 'ACTIVE' } })) >= benefits.memberSeats
        )
          throw new BizException('MEMBERSHIP_REQUIRED', 403, { reason: 'MEMBER_SEAT_QUOTA' });
      }
      const row = old
        ? await tx.orgMember.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
        : await tx.orgMember.create({
            data: { id: ulid(), orgId, ...data, role: data.role ?? 'STAFF' },
          });
      await this.access.log(
        tx,
        p,
        actor,
        'org_member.' + (revoke ? 'revoke' : 'save'),
        'org_members',
        row.id,
        old,
        row,
      );
      return {
        ...schoolRecord(row),
        orgId,
        userId: row.userId,
        role: row.role,
        status: row.status,
        ...(row.title ? { title: row.title } : {}),
      };
    });
  }
}
