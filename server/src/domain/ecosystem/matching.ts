import { checklistRequest } from './checklists';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { exportTime, workbook } from '../../common/exports';
import { MatchingRequest, MatchingQuote, RfqTemplate, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { checkedAmount } from '../registrations/quotes';
import { lockConfiguration } from '../site/configuration';
import { businessDate } from '../site/settings';
import { GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { MatchingAccess, quoteCurrent } from './matching-access';
import {
  RfqTemplateInputDto,
  RfqTemplatePatchDto,
  MatchingQueryDto,
  MatchingRequestInputDto,
  MatchingRequestPatchDto,
  MatchingQuoteInputDto,
  MatchingQuotePatchDto,
  RfqFieldDto,
} from './matching.dto';
import {
  rfqTemplate,
  rfqAnswers,
  requestFileIds,
  storedAnswers,
  terminalRequest,
} from './matching-rules';
import { comparisonPdf } from './matching-export';
import { schoolName, schoolRecord, schoolNotice } from './school-access';
import { recordActivity } from './activity-facts';
const templateView = (r: RfqTemplate) => ({
  ...schoolRecord(r),
  categoryCode: r.categoryCode,
  fields: r.fields,
  requiredAttachments: r.requiredAttachments,
  enabled: r.enabled,
});
const nameOf = (value: Prisma.JsonValue) =>
  typeof value === 'string'
    ? value
    : String((value as Record<string, string>)['zh-CN'] ?? Object.values(value as object)[0] ?? '');
@Injectable()
export class Matching implements OnApplicationBootstrap {
  constructor(
    readonly access: MatchingAccess,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
  ) {
    jobs.register('matching.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('matching.expire', 300000);
  }
  async filesReady(tx: GraphTx, p: Principal, ids: string[], previous: string[] = []) {
    if (new Set(ids).size !== ids.length) throw new BizException('VALIDATION_FAILED');
    for (const id of ids) {
      const f = previous.includes(id)
        ? await tx.file.findFirst({
            where: { id, status: 'READY', purpose: 'MATCHING_ATTACHMENT' },
          })
        : await this.files.reference(tx, p, id, ['MATCHING_ATTACHMENT']);
      if (!f || f.bucket !== 'PRIVATE') throw new BizException('FILE_NOT_READY');
    }
  }
  async currency(tx: GraphTx, code: string) {
    if (!(await tx.currency.count({ where: { code, enabled: true } })))
      throw new BizException('VALIDATION_FAILED');
  }
  templates(p: Principal | undefined, q: MatchingQueryDto, id?: string) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.graph.feature(tx, 'matching');
      const where = {
        ...(id ? { id } : {}),
        ...(q.category ? { categoryCode: q.category } : {}),
        ...(p?.typ === 'admin' ? {} : { enabled: true }),
      };
      const rows = await tx.rfqTemplate.findMany({
        where,
        orderBy: { categoryCode: 'asc' },
        skip: id ? 0 : (q.page - 1) * q.pageSize,
        take: id ? 1 : q.pageSize,
      });
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return templateView(rows[0]);
      }
      return pageResult(rows.map(templateView), await tx.rfqTemplate.count({ where }), q);
    };
    return p ? this.access.run(p, false, read) : this.access.graph.db.client.$transaction(read);
  }
  saveTemplate(
    p: Principal,
    input: RfqTemplateInputDto | RfqTemplatePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.rfqTemplate.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as RfqTemplatePatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as RfqTemplateInputDto;
      if (old && old.categoryCode !== v.categoryCode) throw new BizException('VALIDATION_FAILED');
      const category = await tx.orgCategory.findUnique({ where: { code: v.categoryCode } });
      if (!category) throw new BizException('NOT_FOUND');
      rfqTemplate(v.fields, v.requiredAttachments);
      const data = {
        categoryCode: v.categoryCode,
        fields: v.fields as unknown as Prisma.InputJsonValue,
        requiredAttachments: v.requiredAttachments,
        enabled: v.enabled,
      };
      const row = old
        ? await tx.rfqTemplate.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.rfqTemplate.create({ data: { id: ulid(), ...data } });
      await tx.orgCategory.update({
        where: { id: category.id },
        data: { rfqTemplateId: row.id, version: { increment: 1 } },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.template_save',
        'rfq_templates',
        row.id,
        old,
        row,
      );
      return templateView(row);
    });
  }
  async requestView(tx: GraphTx, r: MatchingRequest, buyer: boolean, reveal: boolean) {
    const snapshot = r.templateSnapshot as Prisma.JsonObject | null;
    const fields = storedAnswers(r.fields);
    const templateFields = Array.isArray(snapshot?.fields) ? snapshot.fields : [];
    const requiredAttachments = Array.isArray(snapshot?.requiredAttachments)
      ? snapshot.requiredAttachments
      : [];
    return {
      ...schoolRecord(r),
      buyerType: r.buyerType,
      ...(reveal ? { buyerId: r.buyerId, createdBy: r.createdBy } : {}),
      categoryCode: r.categoryCode,
      templateVersion: r.templateVersion,
      fields,
      templateFields,
      requiredAttachments,
      quantity: r.quantity,
      deliveryDate: r.deliveryDate.toISOString().slice(0, 10),
      ...(r.budgetMin !== null ? { budgetMin: r.budgetMin } : {}),
      ...(r.budgetMax !== null ? { budgetMax: r.budgetMax } : {}),
      currency: r.currency,
      regionCode: r.regionCode,
      attachments: r.attachments,
      audience: r.audience,
      ...(buyer ? { selectedOrgIds: r.selectedOrgIds } : {}),
      anonymous: r.anonymous,
      displayName:
        r.displayName ??
        (r.anonymous ? '匿名需求' : await this.partyName(tx, r.buyerType, r.buyerId)),
      ...(buyer && r.checklistItemId ? { checklistItemId: r.checklistItemId } : {}),
      ...(r.eventId ? { eventId: r.eventId } : {}),
      status:
        ['OPEN', 'EVALUATING'].includes(r.status) && r.expiresAt <= new Date()
          ? 'EXPIRED'
          : r.status,
      expiresAt: r.expiresAt.toISOString(),
      ...(r.closeReason ? { closeReason: r.closeReason } : {}),
    };
  }
  async partyName(tx: GraphTx, type: string, id: string) {
    if (type === 'ORG') {
      const o = await tx.organization.findUnique({ where: { id } });
      return o ? nameOf(o.name) : id;
    }
    if (type === 'TEAM') {
      const o = await tx.team.findUnique({ where: { id } });
      return o ? nameOf(o.name) : id;
    }
    if (type === 'SCHOOL') return (await tx.school.findUnique({ where: { id } }))?.name ?? id;
    return (await tx.person.findUnique({ where: { id } }))?.displayName ?? id;
  }
  async quoteView(tx: GraphTx, r: MatchingQuote) {
    return {
      ...schoolRecord(r),
      requestId: r.requestId,
      providerType: r.providerType,
      providerId: r.providerId,
      providerName: await this.partyName(tx, r.providerType, r.providerId),
      amount: r.amount,
      currency: r.currency,
      leadTimeDays: r.leadTimeDays,
      sampleOffered: r.sampleOffered,
      ...(r.notes ? { notes: r.notes } : {}),
      attachments: r.attachments,
      validUntil: r.validUntil.toISOString(),
      status:
        ['SUBMITTED', 'SHORTLISTED'].includes(r.status) && r.validUntil <= new Date()
          ? 'EXPIRED'
          : r.status,
    };
  }
  requests(p: Principal, q: MatchingQueryDto, id?: string) {
    return this.access.run(p, false, async (tx) => {
      if (id) {
        const { r, buyer, reveal } = await this.access.request(tx, p, id);
        return this.requestView(tx, r, buyer, reveal);
      }
      const personalInbox = q.providerType === 'PERSON';
      if (personalInbox) {
        if (!q.providerId || q.buyerId || q.buyerType || q.orgId)
          throw new BizException('VALIDATION_FAILED');
        const person = await tx.person.findUnique({ where: { id: q.providerId } });
        if (
          !person?.userId ||
          !(await this.access.owns(tx, p, 'PERSON', person.id)) ||
          !(await this.access.graph.personPublic(tx, person)) ||
          !(await this.access.professional(tx, person.userId))
        )
          throw new BizException('FORBIDDEN');
      }
      if (q.orgId) {
        if (p.typ === 'user' && (q.buyerId || q.buyerType))
          throw new BizException('VALIDATION_FAILED', 400, {
            reason: 'BUYER_FILTER_NOT_AVAILABLE',
          });
        await this.access.billing.authorize(tx, p, q.orgId);
        if (p.typ === 'user') await this.access.billing.entitlement(tx, q.orgId);
      }
      const all = await tx.matchingRequest.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.category ? { categoryCode: q.category } : {}),
          ...(q.buyerId ? { buyerId: q.buyerId } : {}),
          ...(q.buyerType ? { buyerType: q.buyerType } : {}),
          ...(q.orgId || personalInbox
            ? { status: { in: ['OPEN', 'EVALUATING'] }, expiresAt: { gt: new Date() } }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
      });
      const rows: { r: MatchingRequest; buyer: boolean; reveal: boolean }[] = [];
      for (const r of all) {
        if (
          q.q &&
          !JSON.stringify([r.categoryCode, r.fields, r.displayName])
            .toLowerCase()
            .includes(q.q.toLowerCase())
        )
          continue;
        const buyer = await this.access.owns(tx, p, r.buyerType, r.buyerId);
        if (q.orgId) {
          if (!buyer && (await this.access.orgMatches(tx, r, q.orgId)))
            rows.push({ r, buyer: false, reveal: !r.anonymous });
        } else if (personalInbox) {
          if (!buyer && r.audience === 'ALL') rows.push({ r, buyer: false, reveal: !r.anonymous });
        } else if (buyer) rows.push({ r, buyer: true, reveal: true });
      }
      return pageResult(
        await Promise.all(
          rows
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((x) => this.requestView(tx, x.r, x.buyer, x.reveal)),
        ),
        rows.length,
        q,
      );
    });
  }
  saveRequest(
    p: Principal,
    input: MatchingRequestInputDto | MatchingRequestPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const old = id ? await tx.matchingRequest.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as MatchingRequestPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      if (old && old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      const v = { ...old, ...input } as unknown as MatchingRequestInputDto;
      if (
        old &&
        (old.buyerType !== v.buyerType ||
          old.buyerId !== v.buyerId ||
          old.categoryCode !== v.categoryCode)
      )
        throw new BizException('VALIDATION_FAILED');
      await this.access.buyer(tx, p, v.buyerType, v.buyerId, true);
      const template = await tx.rfqTemplate.findUnique({ where: { categoryCode: v.categoryCode } });
      if (!template?.enabled) throw new BizException('NOT_FOUND');
      if (template.version !== v.templateVersion)
        throw new BizException('VERSION_CONFLICT', 409, {
          reason: 'TEMPLATE_CHANGED',
          version: template.version,
        });
      rfqAnswers(
        template.fields as unknown as RfqFieldDto[],
        template.requiredAttachments as string[],
        v.fields,
      );
      if (
        v.quantity < 1 ||
        v.quantity > 2147483647 ||
        new Date(v.deliveryDate).toISOString().slice(0, 10) < businessDate() ||
        (v.budgetMin ?? 0) > (v.budgetMax ?? 2147483647)
      )
        throw new BizException('VALIDATION_FAILED');
      for (const amount of [v.budgetMin, v.budgetMax]) if (amount != null) checkedAmount(amount);
      await this.currency(tx, v.currency);
      if (!(await tx.region.count({ where: { code: v.regionCode, enabled: true } })))
        throw new BizException('NOT_FOUND');
      const selected = [...new Set(v.selectedOrgIds ?? [])];
      if (
        (v.audience === 'SELECTED' && !selected.length) ||
        (v.audience !== 'SELECTED' && selected.length)
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        selected.length !==
        (await tx.organization.count({
          where: {
            id: { in: selected },
            deletedAt: null,
            mergedIntoId: null,
            claimStatus: 'CLAIMED',
          },
        }))
      )
        throw new BizException('NOT_FOUND');
      if (v.eventId && !(await tx.event.count({ where: { id: v.eventId, deletedAt: null } })))
        throw new BizException('NOT_FOUND');
      const checklistItem = v.checklistItemId
        ? await checklistRequest(
            tx,
            v.checklistItemId,
            v.buyerType,
            v.buyerId,
            v.categoryCode,
            v.eventId,
            old?.id,
          )
        : null;
      if (old?.checklistItemId && v.checklistItemId !== old.checklistItemId)
        throw new BizException('INVALID_STATE_TRANSITION');
      await this.filesReady(tx, p, requestFileIds(v), old ? requestFileIds(old) : []);
      const ttl = (
        await this.access.policies.forScope(tx, 'matching.requestTtlDays', {
          scopeType: 'CATEGORY',
          scopeId: v.categoryCode,
        })
      ).value.number!;
      const data = {
        buyerType: v.buyerType,
        buyerId: v.buyerId,
        categoryCode: v.categoryCode,
        templateVersion: template.version,
        templateSnapshot: {
          fields: template.fields,
          requiredAttachments: template.requiredAttachments,
        },
        fields: v.fields as unknown as Prisma.InputJsonValue,
        quantity: v.quantity,
        deliveryDate: new Date(new Date(v.deliveryDate).toISOString().slice(0, 10) + 'T00:00:00Z'),
        budgetMin: v.budgetMin,
        budgetMax: v.budgetMax,
        currency: v.currency,
        regionCode: v.regionCode,
        attachments: v.attachments,
        audience: v.audience,
        selectedOrgIds: selected,
        anonymous: v.anonymous,
        displayName: v.displayName?.trim() ? schoolName(v.displayName) : null,
        eventId: checklistItem?.checklist.eventId ?? v.eventId,
        checklistItemId: v.checklistItemId,
        expiresAt: new Date(Date.now() + ttl * 86400000),
      };
      const row = old
        ? await tx.matchingRequest.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.matchingRequest.create({ data: { ...data, id: ulid(), createdBy: p.id } });
      if (checklistItem && !checklistItem.requestId)
        await tx.seasonChecklistItem.update({
          where: { id: checklistItem.id },
          data: { requestId: row.id, version: { increment: 1 } },
        });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.request_save',
        'matching_requests',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version },
      );
      return this.requestView(tx, row, true, true);
    });
  }
  async notifyParty(
    tx: GraphTx,
    type: string,
    id: string,
    key: string,
    title: string,
    body: string,
    link: string,
  ) {
    const users = new Set<string>();
    if (type === 'PERSON') {
      const person = await tx.person.findUnique({ where: { id } });
      if (person?.userId) users.add(person.userId);
    } else {
      const roles =
        type === 'ORG'
          ? ['ORG_ADMIN']
          : type === 'TEAM'
            ? ['TEAM_ADMIN', 'TEAM_COACH']
            : ['SCHOOL_ADMIN'];
      for (const r of await tx.scopeRole.findMany({
        where: { ...activeRoles(), scopeType: type, scopeId: id, role: { in: roles } },
        select: { userId: true },
      }))
        if (r.userId) users.add(r.userId);
      if (type === 'ORG')
        for (const r of await tx.orgMember.findMany({
          where: { orgId: id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
          select: { userId: true },
        }))
          users.add(r.userId);
      if (type === 'TEAM') {
        const t = await tx.team.findUnique({ where: { id } });
        if (t?.schoolId)
          for (const r of await tx.scopeRole.findMany({
            where: {
              ...activeRoles(),
              scopeType: 'SCHOOL',
              scopeId: t.schoolId,
              role: 'SCHOOL_ADMIN',
            },
            select: { userId: true },
          }))
            if (r.userId) users.add(r.userId);
      }
    }
    for (const userId of users)
      if (!(await tx.notification.count({ where: { userId, key, link } })))
        await schoolNotice(tx, userId, key, title, body, link);
  }
  requestAction(
    p: Principal,
    id: string,
    version: number,
    action: 'publish' | 'close' | 'cancel',
    actor: AuditActor,
    reason?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const r = await tx.matchingRequest.findUnique({ where: { id } });
      if (!r) throw new BizException('NOT_FOUND');
      await this.access.buyer(tx, p, r.buyerType, r.buyerId, action === 'publish');
      if (r.version !== version) throw new BizException('VERSION_CONFLICT');
      if (action === 'publish') {
        if (r.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
        const template = await tx.rfqTemplate.findUnique({
          where: { categoryCode: r.categoryCode },
        });
        if (!template?.enabled || template.version !== r.templateVersion)
          throw new BizException('VERSION_CONFLICT', 409, { reason: 'TEMPLATE_CHANGED' });
        if (r.deliveryDate.toISOString().slice(0, 10) < businessDate())
          throw new BizException('VALIDATION_FAILED');
        const ttl = (
          await this.access.policies.forScope(tx, 'matching.requestTtlDays', {
            scopeType: 'CATEGORY',
            scopeId: r.categoryCode,
          })
        ).value.number!;
        const row = await tx.matchingRequest.update({
          where: { id },
          data: {
            status: 'OPEN',
            publishedAt: new Date(),
            expiresAt: new Date(Date.now() + ttl * 86400000),
            version: { increment: 1 },
          },
        });
        for (const org of await tx.organization.findMany({
          where: {
            status: 'PUBLISHED',
            claimStatus: 'CLAIMED',
            deletedAt: null,
            mergedIntoId: null,
          },
          select: { id: true },
        }))
          if (await this.access.orgMatches(tx, row, org.id))
            await this.notifyParty(
              tx,
              'ORG',
              org.id,
              'request_matched',
              '收到新的匹配需求',
              '在机构中心查看规格、交期和报价。',
              '/learn/requests/' + id,
            );
        await recordActivity(tx, {
          type: 'request_published',
          userId: p.typ === 'user' ? p.id : undefined,
          targetType: 'REQUEST',
          targetId: id,
          ...(r.buyerType === 'TEAM' ? { teamId: r.buyerId } : {}),
          dedupeKey: id,
        });
      } else {
        if (
          terminalRequest(r.status) ||
          (action === 'close' && (r.status !== 'OPEN' || r.expiresAt <= new Date()))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (!reason?.trim()) throw new BizException('VALIDATION_FAILED');
        await tx.matchingRequest.update({
          where: { id },
          data: {
            status: action === 'close' ? 'EVALUATING' : 'CANCELLED',
            closeReason: schoolName(reason),
            version: { increment: 1 },
          },
        });
        if (action === 'cancel')
          await tx.matchingQuote.updateMany({
            where: { requestId: id, status: { in: ['SUBMITTED', 'SHORTLISTED'] } },
            data: { status: 'DECLINED', version: { increment: 1 } },
          });
      }
      const row = await tx.matchingRequest.findUniqueOrThrow({ where: { id } });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.request_' + action,
        'matching_requests',
        id,
        { status: r.status },
        { status: row.status },
        reason,
      );
      return this.requestView(tx, row, true, true);
    });
  }
  quotes(p: Principal, q: MatchingQueryDto, requestId?: string, id?: string) {
    return this.access.run(p, false, async (tx) => {
      if (id) {
        const { q: row } = await this.access.quote(tx, p, id);
        return this.quoteView(tx, row);
      }
      requestId ??= q.requestId;
      if (requestId) await this.access.request(tx, p, requestId);
      if (q.orgId) await this.access.billing.authorize(tx, p, q.orgId);
      const rows = await tx.matchingQuote.findMany({
        where: {
          ...(requestId ? { requestId } : {}),
          ...(q.orgId ? { providerType: 'ORG', providerId: q.orgId } : {}),
          ...(q.status ? { status: q.status } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: { request: true },
      });
      const visible: MatchingQuote[] = [];
      for (const row of rows)
        if (
          (await this.access.owns(tx, p, row.request.buyerType, row.request.buyerId)) ||
          (await this.access.owns(tx, p, row.providerType, row.providerId))
        )
          visible.push(row);
      return pageResult(
        await Promise.all(
          visible
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((r) => this.quoteView(tx, r)),
        ),
        visible.length,
        q,
      );
    });
  }
  saveQuote(
    p: Principal,
    input: MatchingQuoteInputDto | MatchingQuotePatchDto,
    actor: AuditActor,
    requestId?: string,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const old = id ? (await this.access.quote(tx, p, id)).q : null;
      if (old && old.version !== (input as MatchingQuotePatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const r = await tx.matchingRequest.findUnique({
        where: { id: old?.requestId ?? requestId! },
      });
      if (!r) throw new BizException('NOT_FOUND');
      if (
        !['OPEN', 'EVALUATING'].includes(r.status) ||
        r.expiresAt <= new Date() ||
        (!old && r.status !== 'OPEN') ||
        (old && !['SUBMITTED', 'SHORTLISTED', 'WITHDRAWN'].includes(old.status))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const v = { ...old, ...input } as unknown as MatchingQuoteInputDto;
      if (old && (old.providerType !== v.providerType || old.providerId !== v.providerId))
        throw new BizException('VALIDATION_FAILED');
      await this.access.provider(tx, p, v.providerType, v.providerId, r, !old);
      if (p.typ === 'user' && (await this.access.owns(tx, p, r.buyerType, r.buyerId)))
        throw new BizException('FORBIDDEN');
      if (
        old &&
        p.typ === 'user' &&
        v.providerType === 'ORG' &&
        !(await this.access.orgMatches(tx, r, v.providerId))
      )
        throw new BizException('FORBIDDEN');
      if (
        v.currency !== r.currency ||
        v.leadTimeDays > 3650 ||
        new Date(v.validUntil) <= new Date() ||
        new Date(v.validUntil) > r.expiresAt
      )
        throw new BizException('VALIDATION_FAILED');
      checkedAmount(v.amount);
      await this.currency(tx, v.currency);
      await this.filesReady(tx, p, v.attachments, (old?.attachments as string[]) ?? []);
      if (
        !old &&
        (await tx.matchingQuote.count({
          where: { requestId: r.id, providerType: v.providerType, providerId: v.providerId },
        }))
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'QUOTE_EXISTS' });
      const data = {
        providerType: v.providerType,
        providerId: v.providerId,
        amount: v.amount,
        currency: v.currency,
        leadTimeDays: v.leadTimeDays,
        sampleOffered: v.sampleOffered,
        notes: v.notes?.trim() || null,
        attachments: v.attachments,
        validUntil: new Date(v.validUntil),
        status: 'SUBMITTED',
      };
      const row = old
        ? await tx.matchingQuote.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.matchingQuote.create({
            data: { ...data, id: ulid(), requestId: r.id, createdBy: p.id },
          });
      await recordActivity(tx, {
        type: 'quote_submitted',
        userId: p.typ === 'user' ? p.id : undefined,
        targetType: 'QUOTE',
        targetId: row.id,
        dedupeKey: row.id,
      });
      await this.notifyParty(
        tx,
        r.buyerType,
        r.buyerId,
        'request_matched',
        '需求收到报价',
        '进入比价表查看报价与沟通。',
        '/learn/requests/' + r.id,
      );
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.quote_save',
        'matching_quotes',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version },
      );
      return this.quoteView(tx, row);
    });
  }
  quoteAction(p: Principal, id: string, version: number, withdraw: boolean, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const { q, r, buyer, provider } = await this.access.quote(tx, p, id);
      if (withdraw ? !provider : !buyer) throw new BizException('FORBIDDEN');
      if (q.version !== version) throw new BizException('VERSION_CONFLICT');
      if (!quoteCurrent(q) || terminalRequest(r.status) || r.expiresAt <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.matchingQuote.update({
        where: { id },
        data: { status: withdraw ? 'WITHDRAWN' : 'SHORTLISTED', version: { increment: 1 } },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        withdraw ? 'matching.quote_withdraw' : 'matching.quote_shortlist',
        'matching_quotes',
        id,
        { status: q.status },
        { status: row.status },
      );
      return this.quoteView(tx, row);
    });
  }
  async comparison(p: Principal, id: string, format: 'pdf' | 'xlsx') {
    const data = await this.access.run(p, false, async (tx) => {
      const r = await tx.matchingRequest.findUnique({ where: { id } });
      if (!r) throw new BizException('NOT_FOUND');
      await this.access.buyer(tx, p, r.buyerType, r.buyerId);
      const rows = await tx.matchingQuote.findMany({
        where: { requestId: id },
        orderBy: [{ amount: 'asc' }, { createdAt: 'asc' }],
      });
      const category = await tx.orgCategory.findUnique({ where: { code: r.categoryCode } }),
        currency = await tx.currency.findUniqueOrThrow({ where: { code: r.currency } });
      return {
        r,
        categoryName: category ? nameOf(category.name) : r.categoryCode,
        exponent: currency.exponent,
        quotes: await Promise.all(rows.map((q) => this.quoteView(tx, q))),
      };
    });
    const time = exportTime(new Date()),
      headers = [
        '导出时间（北京时间）',
        '需求编号',
        '服务方',
        '金额',
        '币种',
        '交期天数',
        '样品',
        '有效期',
        '状态',
        '说明',
      ];
    const rows = data.quotes.map((q) => [
      time,
      id,
      q.providerName,
      q.amount / 10 ** data.exponent,
      q.currency,
      q.leadTimeDays,
      q.sampleOffered ? '是' : '否',
      q.validUntil,
      q.status,
      q.notes ?? '',
    ]);
    if (format === 'xlsx') return workbook(headers, rows);
    return comparisonPdf('需求比价单', [
      `品类：${data.categoryName}`,
      `导出：${time}（北京时间）`,
      `需求：${id}`,
      `数量：${data.r.quantity} / 交付：${data.r.deliveryDate.toISOString().slice(0, 10)}`,
      ...data.quotes.flatMap((q, i) => [
        '',
        `${i + 1}. ${q.providerName} / ${q.status}`,
        `报价：${q.amount / 10 ** data.exponent} ${q.currency} / 交期：${q.leadTimeDays} 天`,
        `样品：${q.sampleOffered ? '是' : '否'} / 有效期：${exportTime(new Date(q.validUntil))}（北京时间）`,
        q.notes ?? '',
      ]),
    ]);
  }
  file(p: Principal, type: 'request' | 'quote' | 'deal', id: string, fileId: string) {
    return this.access.run(p, false, async (tx) => {
      const ids =
        type === 'request'
          ? requestFileIds((await this.access.request(tx, p, id)).r)
          : type === 'quote'
            ? ((await this.access.quote(tx, p, id)).q.attachments as string[])
            : ((await this.access.deal(tx, p, id)).d.attachmentIds as string[]);
      if (!ids.includes(fileId)) throw new BizException('NOT_FOUND');
      const f = await tx.file.findFirst({
        where: { id: fileId, purpose: 'MATCHING_ATTACHMENT', bucket: 'PRIVATE', status: 'READY' },
      });
      if (!f) throw new BizException('NOT_FOUND');
      return {
        id: f.id,
        url: await this.providers.storage.signGetUrl('PRIVATE', f.objectKey, 300),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      };
    });
  }
  async expire(now = new Date()) {
    return this.access.graph.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const ids = (
        await tx.matchingRequest.findMany({
          where: { status: { in: ['OPEN', 'EVALUATING'] }, expiresAt: { lte: now } },
          select: { id: true },
        })
      ).map((r) => r.id);
      const requests = await tx.matchingRequest.updateMany({
        where: { id: { in: ids } },
        data: { status: 'EXPIRED', closeReason: '到期未成交', version: { increment: 1 } },
      });
      const quotes = await tx.matchingQuote.updateMany({
        where: {
          status: { in: ['SUBMITTED', 'SHORTLISTED'] },
          OR: [{ requestId: { in: ids } }, { validUntil: { lte: now } }],
        },
        data: { status: 'EXPIRED', version: { increment: 1 } },
      });
      return { requests: requests.count, quotes: quotes.count };
    });
  }
}
