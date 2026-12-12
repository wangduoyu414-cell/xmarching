import { Injectable, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { Claim, ClaimIntent, Verification, Prisma } from '../../generated/prisma/client';
import { Env } from '../../config/env';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { encrypt, decrypt } from '../../common/crypto';
import { pageResult } from '../../common/pagination';
import { Locale, resolveText } from '../../common/i18n';
import { workbook, exportTime } from '../../common/exports';
import { lockConfiguration } from '../site/configuration';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { GraphAccess, GraphTx } from './graph-access';
import { GraphCatalog } from './graph-catalog';
import { EcosystemOperations } from './operations';
import { EcosystemPolicies, policyMinor } from './policies';
import { schoolRecord, schoolName, schoolNotice } from './school-access';
import { parseInstant } from './identity';
import { recordActivity } from './activity-facts';
import { grantClaim, revokeClaimGrant, registrationClaimMatch } from './claim-grants';
import {
  ClaimInputDto,
  ClaimIntentInputDto,
  ClaimRevokeDto,
  VerificationApplicationInputDto,
  VerificationReviewDto,
} from './claims.dto';
import { PlanDecisionDto, PlanListQueryDto } from './shared.dto';

import { verificationStatus } from './verification-state';
const reason = (value?: string) => {
  if (!value?.trim()) throw new BizException('VALIDATION_FAILED', 400, { field: 'reason' });
  return value.trim();
};
@Injectable()
export class EcosystemClaims implements OnModuleInit {
  constructor(
    private readonly access: GraphAccess,
    private readonly catalog: GraphCatalog,
    private readonly files: Files,
    private readonly ops: EcosystemOperations,
    private readonly policies: EcosystemPolicies,
    private readonly env: Env,
  ) {}
  onModuleInit() {
    for (const kind of ['CLAIM', 'VERIFICATION'] as const)
      this.ops.register(kind, kind, {
        permission: 'ecosystem_claims:write',
        actions: ['DONE'],
        apply: async (tx, task, input, actor) => {
          if (!input.decision || input.decision === 'HIDE')
            throw new BizException('VALIDATION_FAILED');
          const row =
            kind === 'CLAIM'
              ? await tx.claim.findUniqueOrThrow({ where: { id: task.refId } })
              : await tx.verification.findUniqueOrThrow({ where: { id: task.refId } });
          const decision = { decision: input.decision, reason: input.reason, version: row.version };
          if (kind === 'CLAIM') await this.reviewClaimTx(tx, task.refId, decision, actor, false);
          else await this.reviewVerificationTx(tx, task.refId, decision, actor, false);
        },
      });
  }
  private run<T>(p: Principal, fn: (tx: GraphTx) => Promise<T>, write = true) {
    return this.access.run(p, fn, 'ecosystem_claims', write, 'claims');
  }
  private claimView(row: Claim) {
    return {
      ...schoolRecord(row),
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      claimantId: row.claimantId,
      evidenceFileIds: row.evidenceFileIds,
      ...(row.evidenceTextCipher
        ? { evidenceText: decrypt(row.evidenceTextCipher, this.env) }
        : {}),
      status: row.status,
      ...(row.reviewedAt ? { reviewedAt: row.reviewedAt.toISOString() } : {}),
      ...(row.reason ? { reason: row.reason } : {}),
    };
  }
  private verificationView(row: Verification) {
    return {
      ...schoolRecord(row),
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      applicantId: row.applicantId,
      type: row.type,
      evidenceFileIds: row.evidenceFileIds,
      ...(row.evidenceTextCipher
        ? { evidenceText: decrypt(row.evidenceTextCipher, this.env) }
        : {}),
      status: verificationStatus(row),
      ...(row.reviewedAt ? { reviewedAt: row.reviewedAt.toISOString() } : {}),
      ...(row.validTo ? { validTo: row.validTo.toISOString() } : {}),
      ...(row.rejectReason ? { rejectReason: row.rejectReason } : {}),
    };
  }
  private intentView(row: ClaimIntent) {
    return {
      ...schoolRecord(row),
      teamName: row.teamName,
      ...(row.teamId ? { teamId: row.teamId } : {}),
      contactName: row.contactName,
      contactPhone: decrypt(row.contactPhoneCipher, this.env),
      persona: row.persona,
      handled: row.handled,
    };
  }
  private async labels(
    tx: GraphTx,
    type: string,
    id: string,
    applicantId: string,
    lang = 'zh-CN',
    locales: Locale[] = [],
  ) {
    const user = await tx.user.findUnique({ where: { id: applicantId } });
    let value: unknown;
    if (type === 'TEAM') value = (await tx.team.findUnique({ where: { id } }))?.name;
    else if (type === 'ORG') value = (await tx.organization.findUnique({ where: { id } }))?.name;
    else if (type === 'PERSON') {
      const person = await tx.person.findUnique({ where: { id } });
      value = person
        ? { 'zh-CN': person.displayName, ...(person.names as Record<string, string> | null) }
        : null;
    } else if (type === 'CREDIT') value = (await tx.credit.findUnique({ where: { id } }))?.nameText;
    else value = user?.nickname;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const names = value as Record<string, string>;
      value =
        resolveText(names, lang, locales).value || names.en || Object.values(names).find(Boolean);
    }
    return {
      subjectLabel: typeof value === 'string' ? value : '档案',
      applicantName: user?.nickname ?? '已注销用户',
    };
  }
  private async evidence(
    tx: GraphTx,
    p: Principal,
    input: ClaimInputDto | VerificationApplicationInputDto,
  ) {
    if (
      input.evidenceFileIds.length > 10 ||
      new Set(input.evidenceFileIds).size !== input.evidenceFileIds.length
    )
      throw new BizException('VALIDATION_FAILED');
    for (const id of input.evidenceFileIds) {
      const file = await this.files.reference(tx, p, id, ['VERIFICATION_EVIDENCE']);
      if (file.bucket !== 'PRIVATE') throw new BizException('FORBIDDEN');
    }
    return {
      evidenceFileIds: input.evidenceFileIds,
      evidenceTextCipher: input.evidenceText?.trim()
        ? encrypt(input.evidenceText.trim(), this.env)
        : null,
    };
  }
  private async target(tx: GraphTx, type: string, id: string) {
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new BizException('VALIDATION_FAILED');
    const row =
      type === 'TEAM'
        ? await tx.team.findFirst({ where: { id, deletedAt: null, mergedIntoId: null } })
        : type === 'PERSON'
          ? await tx.person.findFirst({ where: { id, deletedAt: null, mergedIntoId: null } })
          : type === 'ORG'
            ? await tx.organization.findFirst({
                where: { id, deletedAt: null, mergedIntoId: null },
              })
            : type === 'CREDIT'
              ? await tx.credit.findUnique({ where: { id } })
              : type === 'USER'
                ? await tx.user.findFirst({ where: { id, status: 'ACTIVE' } })
                : null;
    if (!row) throw new BizException('NOT_FOUND');
  }
  async createClaim(p: Principal, input: ClaimInputDto, actor: AuditActor) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    const result = await this.run(p, async (tx) => {
      await this.target(tx, input.subjectType, input.subjectId);
      const evidence = await this.evidence(tx, p, input);
      const old = await tx.claim.findFirst({
        where: {
          claimantId: p.id,
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          status: { in: ['PENDING', 'APPROVED', 'DISPUTED'] },
        },
      });
      if (old) return old;
      const competing = await tx.claim.findFirst({
        where: { subjectType: input.subjectType, subjectId: input.subjectId, status: 'APPROVED' },
      });
      const row = await tx.claim.create({
        data: {
          id: ulid(),
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          claimantId: p.id,
          ...evidence,
          status: competing ? 'DISPUTED' : 'PENDING',
        },
      });
      const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
      const auto =
        !competing &&
        input.subjectType === 'TEAM' &&
        !policyMinor(user) &&
        (await this.ops.automationEnabled('claim.autoApprove', tx)) &&
        (await this.policies.forDomain(tx, 'claim.autoApprove', p.id)).value.choice ===
          'REGISTRATION' &&
        (
          await tx.registration.findMany({
            where: {
              teamId: input.subjectId,
              approvedAt: { not: null },
              status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] },
            },
          })
        ).some((r) => registrationClaimMatch(user, r));
      await this.access.log(tx, p, actor, 'claim.create', 'claims', row.id, null, row);
      if (auto) return this.approveClaim(tx, row, actor, 'claim.autoApprove');
      if (!evidence.evidenceTextCipher && !evidence.evidenceFileIds.length)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'evidenceText' });
      await this.ops.enqueue(tx, {
        source: 'CLAIM',
        refType: 'CLAIM',
        refId: row.id,
        title: '档案认领：' + row.subjectType,
        priority: competing ? 3 : 2,
      });
      return row;
    });
    await this.refreshClaim(result);
    return this.claimView(result);
  }
  private async approveClaim(tx: GraphTx, old: Claim, actor: AuditActor, autoRuleKey?: string) {
    await lockAccount(tx, old.claimantId, { active: true });
    await this.target(tx, old.subjectType, old.subjectId);
    const grant = await grantClaim(tx, old, actor.adminId);
    const row = await tx.claim.update({
      where: { id: old.id },
      data: {
        status: 'APPROVED',
        activeSubjectKey: old.subjectType + ':' + old.subjectId,
        autoRuleKey,
        grant,
        reviewerId: autoRuleKey ? null : actor.adminId,
        reviewedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (autoRuleKey)
      await this.access.log(
        tx,
        { id: old.claimantId, typ: 'user' } as Principal,
        actor,
        'claim.auto_approve',
        'claims',
        row.id,
        old,
        row,
      );
    await recordActivity(tx, {
      type: 'claim_approved',
      userId: old.claimantId,
      targetType: old.subjectType,
      targetId: old.subjectId,
      ...(old.subjectType === 'TEAM' ? { teamId: old.subjectId } : {}),
      dedupeKey: row.id,
    });
    await schoolNotice(
      tx,
      old.claimantId,
      'claim_result',
      '档案认领已通过',
      old.subjectType === 'TEAM'
        ? '你已获得乐团管理权限，请再指定一位管理员。'
        : '认领已通过，可以管理对应档案。',
      '/learn/claim',
    );
    return row;
  }
  async reviewClaimTx(
    tx: GraphTx,
    id: string,
    input: PlanDecisionDto,
    actor: AuditActor,
    close = true,
  ) {
    const old = await tx.claim.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (!['PENDING', 'DISPUTED'].includes(old.status))
      throw new BizException('INVALID_STATE_TRANSITION');
    const row =
      input.decision === 'APPROVE'
        ? await this.approveClaim(tx, old, actor)
        : await tx.claim.update({
            where: { id },
            data: {
              status: 'REJECTED',
              reason: reason(input.reason),
              reviewerId: actor.adminId,
              reviewedAt: new Date(),
              version: { increment: 1 },
            },
          });
    await this.access.log(
      tx,
      { id: actor.adminId, typ: 'admin' } as Principal,
      actor,
      'claim.review',
      'claims',
      id,
      old,
      row,
      input.reason,
    );
    if (close)
      await this.ops.completeFromDomain(
        tx,
        'CLAIM',
        'CLAIM',
        id,
        actor,
        (input.reason ?? '认领已审核').slice(0, 200),
      );
    if (input.decision === 'REJECT')
      await schoolNotice(
        tx,
        old.claimantId,
        'claim_result',
        '档案认领未通过',
        '请查看认领进度中的审核说明。',
        '/learn/claim',
      );
    return row;
  }
  private async refreshClaim(row: Claim) {
    if (row.subjectType === 'PERSON' || row.subjectType === 'ORG')
      await this.catalog.searchChanged(
        row.subjectType === 'PERSON' ? 'people' : 'orgs',
        row.subjectId,
      );
  }
  async reviewClaim(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    const row = await this.run(p, (tx) => this.reviewClaimTx(tx, id, input, actor));
    await this.refreshClaim(row);
    return this.claimView(row);
  }
  async withdraw(p: Principal, id: string, input: ClaimRevokeDto, actor: AuditActor) {
    const row = await this.run(p, async (tx) => {
      const old = await tx.claim.findUnique({ where: { id } });
      if (!old || (p.typ === 'user' && old.claimantId !== p.id))
        throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['PENDING', 'DISPUTED', ...(p.typ === 'admin' ? ['APPROVED'] : [])].includes(old.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      const note = reason(input.reason);
      if (old.status === 'APPROVED') await revokeClaimGrant(tx, old);
      const saved = await tx.claim.update({
        where: { id },
        data: {
          status: 'WITHDRAWN',
          activeSubjectKey: null,
          reason: note,
          reviewedAt: new Date(),
          reviewerId: p.typ === 'admin' ? p.id : null,
          version: { increment: 1 },
        },
      });
      await this.access.log(tx, p, actor, 'claim.withdraw', 'claims', id, old, saved, note);
      await this.ops.completeFromDomain(
        tx,
        'CLAIM',
        'CLAIM',
        id,
        { ...actor, adminId: p.typ === 'admin' ? p.id : null },
        note.slice(0, 200),
      );
      await schoolNotice(
        tx,
        old.claimantId,
        'claim_result',
        '档案认领已撤回',
        '请查看认领进度中的处理说明。',
        '/learn/claim',
      );
      return saved;
    });
    await this.refreshClaim(row);
    return this.claimView(row);
  }
  private async verificationSubject(
    tx: GraphTx,
    userId: string,
    input: Pick<VerificationApplicationInputDto, 'subjectType' | 'subjectId' | 'type'>,
  ) {
    await this.target(tx, input.subjectType, input.subjectId);
    const p = { id: userId, typ: 'user' } as Principal;
    if (
      input.type === 'ORG_LICENSE'
        ? input.subjectType !== 'ORG'
        : input.type === 'TEAM_OFFICIAL'
          ? input.subjectType !== 'TEAM'
          : !['USER', 'PERSON'].includes(input.subjectType)
    )
      throw new BizException('VALIDATION_FAILED');
    if (input.subjectType === 'USER' && input.subjectId !== userId)
      throw new BizException('FORBIDDEN');
    if (
      input.subjectType === 'PERSON' &&
      !(await tx.person.count({ where: { id: input.subjectId, userId } }))
    )
      throw new BizException('FORBIDDEN');
    if (input.subjectType === 'TEAM') await this.access.manageTeam(tx, p, input.subjectId);
    if (input.subjectType === 'ORG' && !(await this.access.orgAllowed(tx, p, input.subjectId)))
      throw new BizException('FORBIDDEN');
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (input.type !== 'REAL_NAME' && policyMinor(user))
      throw new BizException('POLICY_DENIED', 403, { reason: 'VERIFICATION_ADULT_REQUIRED' });
  }
  async createVerification(
    p: Principal,
    input: VerificationApplicationInputDto,
    actor: AuditActor,
  ) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      await this.verificationSubject(tx, p.id, input);
      if (!input.evidenceText?.trim() && !input.evidenceFileIds.length)
        throw new BizException('VALIDATION_FAILED');
      const evidence = await this.evidence(tx, p, input);
      const old = await tx.verification.findFirst({
        where: {
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          type: input.type,
          applicantId: p.id,
          status: { in: ['PENDING', 'APPROVED'] },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
        },
      });
      if (old) return this.verificationView(old);
      const row = await tx.verification.create({
        data: {
          id: ulid(),
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          type: input.type,
          applicantId: p.id,
          ...evidence,
        },
      });
      await this.ops.enqueue(tx, {
        source: 'VERIFICATION',
        refType: 'VERIFICATION',
        refId: row.id,
        title: '认证申请：' + row.type,
        priority: 2,
      });
      await this.access.log(
        tx,
        p,
        actor,
        'verification.create',
        'verifications',
        row.id,
        null,
        row,
      );
      return this.verificationView(row);
    });
  }
  async reviewVerificationTx(
    tx: GraphTx,
    id: string,
    input: VerificationReviewDto,
    actor: AuditActor,
    close = true,
  ) {
    const old = await tx.verification.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
    await lockAccount(tx, old.applicantId, { active: true });
    if (input.decision === 'APPROVE')
      await this.verificationSubject(tx, old.applicantId, old as VerificationApplicationInputDto);
    const validTo = input.validTo ? parseInstant(input.validTo) : null;
    if (validTo && validTo <= new Date()) throw new BizException('VALIDATION_FAILED');
    const row = await tx.verification.update({
      where: { id },
      data: {
        status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        validTo,
        rejectReason: input.decision === 'REJECT' ? reason(input.reason) : null,
        reviewerId: actor.adminId,
        reviewedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (input.decision === 'APPROVE' && ['TEACHER', 'EXPERT', 'JUDGE'].includes(row.type)) {
      const primary = !(await tx.userPersona.count({
        where: { userId: row.applicantId, primary: true, status: { not: 'REVOKED' } },
      }));
      await tx.userPersona.upsert({
        where: { userId_persona: { userId: row.applicantId, persona: row.type } },
        create: {
          id: ulid(),
          userId: row.applicantId,
          persona: row.type,
          status: 'VERIFIED',
          verificationId: row.id,
          primary,
        },
        update: { status: 'VERIFIED', verificationId: row.id, version: { increment: 1 } },
      });
    }
    await this.access.log(
      tx,
      { id: actor.adminId, typ: 'admin' } as Principal,
      actor,
      'verification.review',
      'verifications',
      id,
      old,
      row,
      input.reason,
    );
    if (close)
      await this.ops.completeFromDomain(
        tx,
        'VERIFICATION',
        'VERIFICATION',
        id,
        actor,
        (input.reason ?? '认证已审核').slice(0, 200),
      );
    await schoolNotice(
      tx,
      old.applicantId,
      'verification_result',
      input.decision === 'APPROVE' ? '认证申请已通过' : '认证申请未通过',
      '请查看认证进度。',
      '/learn/me',
    );
    return row;
  }
  async reviewVerification(
    p: Principal,
    id: string,
    input: VerificationReviewDto,
    actor: AuditActor,
  ) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.verificationView(
      await this.run(p, (tx) => this.reviewVerificationTx(tx, id, input, actor)),
    );
  }
  async revokeVerification(p: Principal, id: string, input: ClaimRevokeDto, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      const old = await tx.verification.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['APPROVED', 'EXPIRED'].includes(old.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.verification.update({
        where: { id },
        data: {
          status: 'REVOKED',
          rejectReason: reason(input.reason),
          reviewerId: p.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await tx.userPersona.updateMany({
        where: { verificationId: id },
        data: { status: 'SELF_DECLARED', verificationId: null, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'verification.revoke',
        'verifications',
        id,
        old,
        row,
        input.reason,
      );
      await schoolNotice(
        tx,
        old.applicantId,
        'verification_result',
        '认证已撤销',
        '请查看认证进度中的处理说明。',
        '/learn/me',
      );
      return this.verificationView(row);
    });
  }
  async list(
    p: Principal,
    kind: 'claims' | 'verifications' | 'intents',
    q: PlanListQueryDto,
    lang = 'zh-CN',
  ) {
    return this.run(
      p,
      async (tx) => {
        const page = {
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ createdAt: 'desc' as const }, { id: 'asc' as const }],
        };
        if (kind === 'claims') {
          const where = {
            ...(p.typ === 'user' ? { claimantId: p.id } : {}),
            ...(q.status ? { status: q.status } : {}),
          };
          const [rows, total, locales] = await Promise.all([
            tx.claim.findMany({ where, ...page }),
            tx.claim.count({ where }),
            tx.locale.findMany(),
          ]);
          return pageResult(
            await Promise.all(
              rows.map(async (r) => {
                const labels = await this.labels(
                  tx,
                  r.subjectType,
                  r.subjectId,
                  r.claimantId,
                  lang,
                  locales,
                );
                return {
                  ...this.claimView(r),
                  subjectLabel: labels.subjectLabel,
                  ...(p.typ === 'admin' ? { applicantName: labels.applicantName } : {}),
                };
              }),
            ),
            total,
            q,
          );
        }
        if (kind === 'verifications') {
          const where: Prisma.VerificationWhereInput = {
            ...(p.typ === 'user' ? { applicantId: p.id } : {}),
            ...(q.category ? { type: q.category } : {}),
          };
          if (q.status === 'EXPIRED')
            where.OR = [
              { status: 'EXPIRED' },
              { status: 'APPROVED', validTo: { lte: new Date() } },
            ];
          else if (q.status) {
            where.status = q.status;
            if (q.status === 'APPROVED')
              where.OR = [{ validTo: null }, { validTo: { gt: new Date() } }];
          }
          const [rows, total] = await Promise.all([
            tx.verification.findMany({ where, ...page }),
            tx.verification.count({ where }),
          ]);
          return pageResult(
            await Promise.all(
              rows.map(async (r) => ({
                ...this.verificationView(r),
                ...(p.typ === 'admin'
                  ? await this.labels(tx, r.subjectType, r.subjectId, r.applicantId)
                  : {}),
              })),
            ),
            total,
            q,
          );
        }
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        const where = {
          ...(q.q ? { teamName: { contains: q.q } } : {}),
          ...(q.status ? { handled: q.status === 'HANDLED' } : {}),
        };
        const [rows, total] = await Promise.all([
          tx.claimIntent.findMany({ where, ...page }),
          tx.claimIntent.count({ where }),
        ]);
        return pageResult(
          rows.map((r) => this.intentView(r)),
          total,
          q,
        );
      },
      false,
    );
  }
  async detail(p: Principal, kind: 'claims' | 'verifications' | 'intents', id: string) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(
      p,
      async (tx) => {
        if (kind === 'claims') {
          const row = await tx.claim.findUnique({ where: { id } });
          if (!row) throw new BizException('NOT_FOUND');
          return {
            ...this.claimView(row),
            ...(await this.labels(tx, row.subjectType, row.subjectId, row.claimantId)),
          };
        }
        if (kind === 'verifications') {
          const row = await tx.verification.findUnique({ where: { id } });
          if (!row) throw new BizException('NOT_FOUND');
          return {
            ...this.verificationView(row),
            ...(await this.labels(tx, row.subjectType, row.subjectId, row.applicantId)),
          };
        }
        const row = await tx.claimIntent.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        return this.intentView(row);
      },
      false,
    );
  }
  async createIntent(input: ClaimIntentInputDto) {
    return this.access.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      if (
        !(await tx.featureFlag.count({
          where: { key: { in: ['claims', 'yearbook'] }, enabled: true },
        }))
      )
        throw new BizException('FEATURE_DISABLED');
      if (input.teamId) await this.target(tx, 'TEAM', input.teamId);
      if (!/^[+0-9 ()-]{6,30}$/.test(input.contactPhone.trim()))
        throw new BizException('VALIDATION_FAILED');
      const row = await tx.claimIntent.create({
        data: {
          id: ulid(),
          teamName: schoolName(input.teamName),
          teamId: input.teamId,
          contactName: schoolName(input.contactName),
          contactPhoneCipher: encrypt(input.contactPhone.trim(), this.env),
          persona: schoolName(input.persona),
        },
      });
      return this.intentView(row);
    });
  }
  async handleIntent(p: Principal, id: string, note: string, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      const old = await tx.claimIntent.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.handled) return this.intentView(old);
      const row = await tx.claimIntent.update({
        where: { id },
        data: {
          handled: true,
          handledBy: p.id,
          handledAt: new Date(),
          handleReason: reason(note),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'claim_intent.handle',
        'claim_intents',
        id,
        old,
        row,
        note,
      );
      return this.intentView(row);
    });
  }
  async exportIntents(p: Principal, q: PlanListQueryDto, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(
      p,
      async (tx) => {
        const where = {
          ...(q.q ? { teamName: { contains: q.q } } : {}),
          ...(q.status ? { handled: q.status === 'HANDLED' } : {}),
        };
        if ((await tx.claimIntent.count({ where })) > 10000)
          throw new BizException('VALIDATION_FAILED', 400, { reason: '请筛选到一万条以内再导出' });
        const rows = await tx.claimIntent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: 10000,
        });
        await this.access.log(tx, p, actor, 'claim_intent.export', 'claim_intents', '', null, {
          count: rows.length,
        });
        return workbook(
          ['乐团', '联系人', '联系电话', '身份', '已处理', '登记时间（北京）'],
          rows.map((r) => [
            r.teamName,
            r.contactName,
            decrypt(r.contactPhoneCipher, this.env),
            r.persona,
            r.handled ? '是' : '否',
            exportTime(r.createdAt),
          ]),
        );
      },
      false,
    );
  }
}
