import { opportunityConsentTarget } from './opportunity-rules';
import { HomeworkRecordingAccess } from '../courses/homework-recording-access';
import { LearningOrders, PurchaseConsent } from '../courses/learning-orders';
import { Prisma } from '../../generated/prisma/client';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { GuardianBinding, GuardianRequest, User } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { SchoolAccess, SchoolTx, schoolRecord, schoolNotice } from './school-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { analyticsEnabled, recordActivity } from './activity-facts';
import {
  GuardianBindInputDto,
  GuardianInvitationInputDto,
  GuardianRequestDto,
  GuardianBindingDto,
  GuardianConsentInputDto,
  GuardianChildDto,
} from './schools.dto';
import { PlanListQueryDto } from './shared.dto';
import { beijingDay } from '../courses/checkin-rules';
export function guardianReportWeek(now = new Date()) {
  const today = new Date(+now + 8 * 3600000);
  const day = (today.getUTCDay() + 6) % 7;
  const end = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - day) - 8 * 3600000,
  );
  const start = new Date(+end - 7 * 86400000);
  return { start, end, weekFrom: beijingDay(start), weekTo: beijingDay(new Date(+end - 1)) };
}
export function guardianAdult(user: Pick<User, 'isMinor' | 'birthDate'>, now = new Date()) {
  return !policyMinor(user, now);
}
export const guardianRequestView = (r: GuardianRequest): GuardianRequestDto => ({
  id: r.id,
  version: r.version,
  bindingId: r.bindingId,
  responderUserId: r.responderUserId,
  childUserId: r.childUserId,
  guardianUserId: r.guardianUserId,
  kind: r.kind as GuardianRequestDto['kind'],
  ...(r.targetId ? { targetId: r.targetId } : {}),
  ...(r.targetVersion ? { targetVersion: r.targetVersion } : {}),
  summary: r.summary,
  ...(r.purchase ? { purchase: r.purchase as unknown as PurchaseConsent } : {}),
  status: ((r.status === 'PENDING' ||
    (r.kind === 'HOMEWORK_RECORDING' && r.status === 'APPROVED')) &&
  r.expiresAt <= new Date()
    ? 'EXPIRED'
    : r.status) as GuardianRequestDto['status'],
  expiresAt: r.expiresAt.toISOString(),
});
export const guardianBindingView = (r: GuardianBinding): GuardianBindingDto => ({
  ...schoolRecord(r),
  childUserId: r.childUserId,
  guardianUserId: r.guardianUserId,
  relationship: r.relationship,
  status: r.status as GuardianBindingDto['status'],
  ...(r.boundAt ? { boundAt: r.boundAt.toISOString() } : {}),
});
const consentSummaries = {
  PURCHASE: '确认本次学堂套餐开通',
  OPPORTUNITY: '同意孩子投递此机会，并向发布方提供本次投递资料',
  ONBOARDING: '同意孩子使用学堂并处理必要的学习信息',
  CAMERA: '同意孩子使用摄像头跟练功能',
  RAW_AUDIO: '同意孩子上传原始练习录音',
  HOMEWORK_RECORDING: '同意本次作业录音或视频提交',
};
@Injectable()
export class Guardians {
  constructor(
    private readonly learning: LearningOrders,
    private readonly homework: HomeworkRecordingAccess,
    private readonly access: SchoolAccess,
    private readonly policies: EcosystemPolicies,
  ) {}
  private async config(tx: SchoolTx) {
    const row = await tx.policySetting.findUnique({
      where: {
        key_scopeType_scopeId: {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          key: 'guardian.requests',
        },
      },
    });
    const fields = (row?.value as { fields?: { key: string; value: string }[] } | undefined)
      ?.fields ?? [
      { key: 'invitationMinutes', value: '15' },
      { key: 'requestHours', value: '168' },
      { key: 'maxGuardians', value: '2' },
    ];
    return Object.fromEntries(fields.map((f) => [f.key, Number(f.value)]));
  }
  async invitation(p: Principal, input: GuardianInvitationInputDto) {
    return this.access.run(p, async (tx) => {
      const user = await lockAccount(tx, p.id, { active: true });
      if ((input.inviteeRole === 'CHILD') !== guardianAdult(user))
        throw new BizException('GUARDIAN_AGE_INVALID', 403);
      const config = await this.config(tx),
        code = randomBytes(32).toString('base64url'),
        expiresAt = new Date(Date.now() + config.invitationMinutes * 60000);
      await tx.guardianInvitation.updateMany({
        where: { issuerUserId: p.id, inviteeRole: input.inviteeRole, usedAt: null },
        data: { usedAt: new Date() },
      });
      const row = await tx.guardianInvitation.create({
        data: {
          id: ulid(),
          issuerUserId: p.id,
          inviteeRole: input.inviteeRole,
          codeHash: sha256(code),
          expiresAt,
        },
      });
      return {
        id: row.id,
        code,
        expiresAt: expiresAt.toISOString(),
        inviteeRole: input.inviteeRole,
        issuerUserId: p.id,
      };
    });
  }
  private async participants(tx: SchoolTx, childUserId: string, guardianUserId: string) {
    if (childUserId === guardianUserId) throw new BizException('FORBIDDEN');
    for (const id of [childUserId, guardianUserId].sort())
      await lockAccount(tx, id, { active: true });
    const child = await tx.user.findUniqueOrThrow({ where: { id: childUserId } }),
      guardian = await tx.user.findUniqueOrThrow({ where: { id: guardianUserId } });
    if (!guardianAdult(guardian) || !policyMinor(child))
      throw new BizException('GUARDIAN_AGE_INVALID', 403);
    return { child, guardian };
  }
  async bind(p: Principal, input: GuardianBindInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const invitation = await tx.guardianInvitation.findUnique({
        where: { codeHash: sha256(input.invitationCode) },
      });
      if (!invitation || invitation.usedAt || invitation.expiresAt <= new Date())
        throw new BizException('GUARDIAN_INVITATION_INVALID', 404);
      const childId = invitation.inviteeRole === 'GUARDIAN' ? invitation.issuerUserId : p.id,
        guardianId = invitation.inviteeRole === 'GUARDIAN' ? p.id : invitation.issuerUserId;
      if (input.childUserId !== childId || p.id === invitation.issuerUserId)
        throw new BizException('GUARDIAN_INVITATION_INVALID', 404);
      const relationship = input.relationship.trim();
      if (!relationship || relationship.length > 50) throw new BizException('VALIDATION_FAILED');
      const { child, guardian } = await this.participants(tx, childId, guardianId);
      const config = await this.config(tx);
      const prior = await tx.guardianBinding.findUnique({
        where: { childUserId_guardianUserId: { childUserId: childId, guardianUserId: guardianId } },
      });
      if (prior?.status === 'APPROVED') throw new BizException('INVALID_STATE_TRANSITION');
      const bindings = await tx.guardianBinding.findMany({
        where: { childUserId: childId, status: { in: ['PENDING', 'APPROVED'] } },
      });
      let count = 0;
      for (const b of bindings) {
        const pending =
          b.status === 'PENDING' &&
          (await tx.guardianRequest.count({
            where: {
              bindingId: b.id,
              kind: 'BIND',
              status: 'PENDING',
              expiresAt: { gt: new Date() },
            },
          }));
        if (b.status === 'APPROVED' || pending) {
          if (b.id !== prior?.id) count++;
        } else
          await tx.guardianBinding.update({
            where: { id: b.id },
            data: { status: 'REVOKED', version: { increment: 1 } },
          });
      }
      if (count >= config.maxGuardians) throw new BizException('GUARDIAN_LIMIT_REACHED', 409);
      const binding = await tx.guardianBinding.upsert({
        where: { childUserId_guardianUserId: { childUserId: childId, guardianUserId: guardianId } },
        create: { id: ulid(), childUserId: childId, guardianUserId: guardianId, relationship },
        update: { status: 'PENDING', boundAt: null, relationship, version: { increment: 1 } },
      });
      await tx.guardianRequest.updateMany({
        where: { bindingId: binding.id, status: 'PENDING', kind: 'BIND' },
        data: { status: 'REVOKED', version: { increment: 1 } },
      });
      const row = await tx.guardianRequest.create({
        data: {
          id: ulid(),
          bindingId: binding.id,
          childUserId: childId,
          guardianUserId: guardianId,
          responderUserId: invitation.issuerUserId,
          kind: 'BIND',
          summary: `孩子${child.nickname}申请与家长${guardian.nickname}（${relationship}）绑定。请当面核对，确认后按设置开放学习报告。`,
          expiresAt: new Date(Date.now() + config.requestHours * 3600000),
        },
      });
      await tx.guardianInvitation.update({
        where: { id: invitation.id },
        data: { usedAt: new Date() },
      });
      await schoolNotice(
        tx,
        row.responderUserId,
        'guardian_consent',
        '监护绑定待确认',
        '请核对对方身份后确认监护关系。',
        row.responderUserId === childId ? '/learn/me#guardian' : '/learn/children',
      );
      await this.access.log(
        tx,
        p,
        actor,
        'guardian.bind_requested',
        'guardian_bindings',
        binding.id,
        null,
        { childUserId: childId, guardianUserId: guardianId, status: 'PENDING' },
      );
      return guardianRequestView(row);
    });
  }
  async children(p: Principal) {
    return this.access.run(
      p,
      async (tx) => {
        const guardian = await lockAccount(tx, p.id, { active: true });
        if (!guardianAdult(guardian)) throw new BizException('GUARDIAN_AGE_INVALID', 403);
        const rows = await tx.guardianBinding.findMany({
          where: { guardianUserId: p.id, status: { in: ['PENDING', 'APPROVED'] } },
          orderBy: { createdAt: 'asc' },
        });
        const result: GuardianChildDto[] = [];
        for (const row of rows) {
          const child = await tx.user.findFirst({
            where: { id: row.childUserId, status: 'ACTIVE' },
          });
          if (!child || !policyMinor(child)) continue;
          if (
            row.status === 'PENDING' &&
            !(await tx.guardianRequest.count({
              where: {
                bindingId: row.id,
                kind: 'BIND',
                status: 'PENDING',
                expiresAt: { gt: new Date() },
              },
            }))
          )
            continue;
          result.push({
            id: child.id,
            bindingId: row.id,
            version: row.version,
            nickname: row.status === 'APPROVED' ? child.nickname : '待双方确认',
            relationship: row.relationship,
            status: row.status as GuardianChildDto['status'],
            ...(row.boundAt ? { boundAt: row.boundAt.toISOString() } : {}),
          });
        }
        return result;
      },
      false,
    );
  }
  async bindings(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const where =
          p.typ === 'admin'
            ? { ...(q.status ? { status: q.status } : {}) }
            : { OR: [{ childUserId: p.id }, { guardianUserId: p.id }] };
        if (q.status && !['PENDING', 'APPROVED', 'REVOKED'].includes(q.status))
          throw new BizException('VALIDATION_FAILED');
        return pageResult(
          (
            await tx.guardianBinding.findMany({
              where,
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
              orderBy: { createdAt: 'desc' },
            })
          ).map(guardianBindingView),
          await tx.guardianBinding.count({ where }),
          q,
        );
      },
      false,
    );
  }
  async requests(p: Principal) {
    return this.access.run(
      p,
      async (tx) => {
        const rows = await tx.guardianRequest.findMany({
          where: { OR: [{ childUserId: p.id }, { guardianUserId: p.id }] },
          take: 100,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const ids = rows.filter((r) => r.kind === 'PURCHASE').map((r) => r.id);
        // A cancelled order still consumed its once-only purchase approval.
        const orders = ids.length
          ? await tx.learnOrder.findMany({
              where: { guardianConsentId: { in: ids } },
              select: { guardianConsentId: true },
            })
          : [];
        const consumed = new Set(orders.map((r) => r.guardianConsentId));
        return rows.map((r) => ({
          ...guardianRequestView(r),
          ...(r.kind === 'PURCHASE' ? { consumed: consumed.has(r.id) } : {}),
        }));
      },
      false,
    );
  }
  private async binding(tx: SchoolTx, childId: string, guardianId: string) {
    await this.participants(tx, childId, guardianId);
    const row = await tx.guardianBinding.findUnique({
      where: { childUserId_guardianUserId: { childUserId: childId, guardianUserId: guardianId } },
    });
    if (row?.status !== 'APPROVED') throw new BizException('FORBIDDEN');
    return row;
  }
  async consent(p: Principal, input: GuardianConsentInputDto) {
    return this.access.run(p, async (tx) => {
      const binding = await this.binding(tx, p.id, input.guardianUserId);
      await this.consentPolicy(tx, p.id, input.kind);
      if ((input.kind === 'PURCHASE') !== !!input.purchase)
        throw new BizException('VALIDATION_FAILED');
      if (
        !['OPPORTUNITY', 'HOMEWORK_RECORDING'].includes(input.kind) &&
        (input.targetId || input.targetVersion)
      )
        throw new BizException('VALIDATION_FAILED');
      const recording =
        input.kind === 'HOMEWORK_RECORDING'
          ? await this.homework.recordingTarget(tx, p.id, input.targetId, input.targetVersion)
          : null;
      if (recording?.existing) {
        if (recording.existing.bindingId !== binding.id)
          throw new BizException('INVALID_STATE_TRANSITION');
        return guardianRequestView(recording.existing);
      }
      const opportunity =
        input.kind === 'OPPORTUNITY'
          ? await opportunityConsentTarget(tx, p.id, input.targetId, input.targetVersion)
          : null;
      if (
        opportunity &&
        (await this.policies.forDomain(tx, 'opportunity.apply', p.id)).value.choice === 'OFF'
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'opportunity.apply' });
      const purchase = input.purchase
        ? await this.learning.purchaseContext(tx, input.purchase)
        : undefined;
      if (purchase) await this.learning.access.feature(tx, 'learning');
      const existing = await tx.guardianRequest.findFirst({
        where: {
          bindingId: binding.id,
          kind: input.kind,
          ...(opportunity ? { targetId: opportunity.id, targetVersion: opportunity.version } : {}),
          ...(recording ? { targetId: recording.h.id, targetVersion: recording.h.version } : {}),
          ...(purchase
            ? {
                targetId: purchase.packageId,
                purchase: { equals: purchase as unknown as Prisma.InputJsonValue },
              }
            : {}),
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
      });
      if (existing) return guardianRequestView(existing);
      const config = await this.config(tx);
      const currency = purchase
        ? await tx.currency.findUniqueOrThrow({ where: { code: purchase.currency } })
        : null;
      const row = await tx.guardianRequest.create({
        data: {
          id: ulid(),
          bindingId: binding.id,
          childUserId: p.id,
          guardianUserId: input.guardianUserId,
          responderUserId: input.guardianUserId,
          kind: input.kind,
          targetId: recording?.h.id ?? opportunity?.id ?? purchase?.packageId,
          targetVersion: recording?.h.version ?? opportunity?.version,
          purchase: purchase as unknown as Prisma.InputJsonValue | undefined,
          summary: recording
            ? recording.summary
            : purchase
              ? `确认开通「${purchase.packageName.slice(0, 60)}」${purchase.months} 个月，${purchase.currency} ${(purchase.amount / 10 ** currency!.exponent).toFixed(currency!.exponent)}`
              : opportunity
                ? `同意投递「${opportunity.title.slice(0, 65)}」，向发布方提供本次履历、留言和附件`
                : consentSummaries[input.kind],
          expiresAt: new Date(
            Math.min(
              recording?.h.dueAt.getTime() ?? Infinity,
              Date.now() + config.requestHours * 3600000,
            ),
          ),
        },
      });
      await schoolNotice(
        tx,
        row.guardianUserId,
        'guardian_consent',
        '孩子的同意请求',
        row.summary,
        '/learn/children',
      );
      return guardianRequestView(row);
    });
  }
  private async consentPolicy(tx: SchoolTx, childId: string, kind: string) {
    if (!['CAMERA', 'RAW_AUDIO'].includes(kind)) return;
    const key = kind === 'CAMERA' ? 'camera.followAlong' : 'assessment.audio';
    const value = (await this.policies.forDomain(tx, key, childId)).value;
    if (value.fields?.find((f) => f.key === 'enabled')?.value !== 'true')
      throw new BizException('POLICY_DENIED', 403, { key });
    // Consent records permission only. Domain operations still enforce all policy fields and feature flags.
  }
  async decide(p: Principal, id: string, approve: boolean, reason: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const old = await tx.guardianRequest.findUnique({ where: { id } });
      if (!old || old.responderUserId !== p.id) throw new BizException('NOT_FOUND');
      if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
      if (old.expiresAt <= new Date()) throw new BizException('GUARDIAN_REQUEST_EXPIRED', 409);
      await this.participants(tx, old.childUserId, old.guardianUserId);
      const binding = await tx.guardianBinding.findUniqueOrThrow({ where: { id: old.bindingId } });
      if (binding.status !== (old.kind === 'BIND' ? 'PENDING' : 'APPROVED'))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!approve && !reason.trim()) throw new BizException('VALIDATION_FAILED');
      const recording =
        old.kind === 'HOMEWORK_RECORDING'
          ? await this.homework.recordingTarget(
              tx,
              old.childUserId,
              old.targetId ?? undefined,
              old.targetVersion ?? undefined,
              approve ? 'APPROVE' : 'REJECT',
              old.id,
            )
          : null;
      if (recording && !approve)
        await this.homework.chooseOffline(tx, recording.h, old.childUserId);
      if (approve) {
        if (old.kind === 'OPPORTUNITY') {
          await opportunityConsentTarget(
            tx,
            old.childUserId,
            old.targetId ?? undefined,
            old.targetVersion ?? undefined,
          );
          if (
            (await this.policies.forDomain(tx, 'opportunity.apply', old.childUserId)).value
              .choice === 'OFF'
          )
            throw new BizException('POLICY_DENIED', 403, { key: 'opportunity.apply' });
        }
        if (old.kind === 'BIND') {
          const config = await this.config(tx);
          if (
            (await tx.guardianBinding.count({
              where: { childUserId: old.childUserId, status: 'APPROVED' },
            })) >= config.maxGuardians
          )
            throw new BizException('GUARDIAN_LIMIT_REACHED', 409);
        } else await this.consentPolicy(tx, old.childUserId, old.kind);
      }
      const row = await tx.guardianRequest.update({
        where: { id },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          decidedAt: new Date(),
          reason: reason.trim(),
          version: { increment: 1 },
        },
      });
      if (old.kind === 'BIND') {
        await tx.guardianBinding.update({
          where: { id: binding.id },
          data: {
            status: approve ? 'APPROVED' : 'REVOKED',
            boundAt: approve ? new Date() : null,
            version: { increment: 1 },
          },
        });
        if (approve && (await analyticsEnabled(tx)))
          await recordActivity(tx, {
            type: 'guardian_bound',
            userId: old.childUserId,
            targetType: 'GUARDIAN_BINDING',
            targetId: binding.id,
            dedupeKey: String(row.version),
          });
      }
      if (old.kind === 'ONBOARDING' && approve)
        await tx.user.update({
          where: { id: old.childUserId },
          data: { guardianConsentAt: new Date() },
        });
      for (const userId of new Set([old.childUserId, old.guardianUserId]))
        await schoolNotice(
          tx,
          userId,
          'guardian_consent_result',
          '监护请求已处理',
          recording
            ? approve
              ? '本次作业录制已同意，请在有效期内提交。'
              : '本次作业已改为线下示范，可以继续跟练，无需上传。'
            : approve
              ? '请求已同意。'
              : '请求已拒绝。',
          userId === old.childUserId
            ? recording
              ? '/learn/homework/' + recording.h.id
              : '/learn/me#guardian'
            : '/learn/children',
        );
      await this.access.log(
        tx,
        p,
        actor,
        'guardian.request_decided',
        'guardian_requests',
        id,
        { status: old.status },
        { status: row.status, kind: row.kind },
        reason,
      );
      return guardianRequestView(row);
    });
  }
  async revoke(p: Principal, id: string, reason: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
      const row = await tx.guardianBinding.findUnique({ where: { id } });
      if (!row || (p.typ !== 'admin' && ![row.childUserId, row.guardianUserId].includes(p.id)))
        throw new BizException('NOT_FOUND');
      for (const userId of [row.childUserId, row.guardianUserId].sort())
        await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
      if (row.status === 'REVOKED') return { ok: true };
      await tx.guardianBinding.update({
        where: { id },
        data: { status: 'REVOKED', version: { increment: 1 } },
      });
      await this.homework.revokeCollectedRecordings(tx, id);
      await tx.guardianRequest.updateMany({
        where: { bindingId: id, status: { in: ['PENDING', 'APPROVED'] } },
        data: { status: 'REVOKED', version: { increment: 1 } },
      });
      const remaining = await tx.guardianBinding.findMany({
        where: { childUserId: row.childUserId, status: 'APPROVED' },
      });
      const activeParents = await tx.user.findMany({
        where: { id: { in: remaining.map((b) => b.guardianUserId) }, status: 'ACTIVE' },
        select: { id: true },
      });
      const validIds = remaining
        .filter((b) => activeParents.some((u) => u.id === b.guardianUserId))
        .map((b) => b.id);
      const consent = await tx.guardianRequest.findFirst({
        where: { bindingId: { in: validIds }, kind: 'ONBOARDING', status: 'APPROVED' },
        orderBy: { decidedAt: 'desc' },
      });
      await tx.user.updateMany({
        where: { id: row.childUserId, status: { not: 'DELETED' } },
        data: { guardianConsentAt: consent?.decidedAt ?? null },
      });
      for (const userId of [row.childUserId, row.guardianUserId])
        await schoolNotice(
          tx,
          userId,
          'guardian_binding_revoked',
          '监护绑定已解除',
          '学习报告和该绑定下的同意权限已收回。',
          userId === row.childUserId ? '/learn/me#guardian' : '/learn/children',
        );
      await this.access.log(
        tx,
        p,
        actor,
        'guardian.revoke',
        'guardian_bindings',
        id,
        { status: row.status },
        { status: 'REVOKED' },
        reason,
      );
      return { ok: true };
    });
  }
  async weekly(p: Principal, childId: string) {
    return this.access.run(
      p,
      async (tx) => {
        await this.binding(tx, childId, p.id);
        const value = (await this.policies.forDomain(tx, 'guardian.visibility', childId)).value;
        if (value.fields?.find((f) => f.key === 'learningReport')?.value !== 'true')
          throw new BizException('POLICY_DENIED', 403, { key: 'guardian.visibility' });
        const now = new Date();
        const { start, end, weekFrom, weekTo } = guardianReportWeek(now);
        const measured = await analyticsEnabled(tx);
        const learning = !!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))
          ?.enabled;
        const completions = measured
          ? await tx.activityEvent.findMany({
              where: {
                userId: childId,
                type: 'lesson_completed',
                origin: 'SERVER',
                at: { gte: start, lt: end },
              },
              select: { targetId: true },
            })
          : [];
        const [checkIns, homeworkSubmitted, reviews] = learning
          ? await Promise.all([
              tx.checkIn.count({
                where: { userId: childId, date: { gte: weekFrom, lte: weekTo } },
              }),
              tx.homeworkSubmission.count({
                where: { userId: childId, submittedAt: { gte: start, lt: end } },
              }),
              // Audit timestamps distinguish grading from later transcoding/retention updates.
              // Never substitute this week's edited feedback for the previous week's text.
              tx.$queryRaw<{ reviewed: bigint; body: string | null; at: Date | null }[]>`
                WITH feedback AS (
                  SELECT s.homework_id, c.id, c.created_at AS at, c.body
                  FROM homework_submissions s JOIN comments c
                    ON c.target_type='HOMEWORK_SUBMISSION' AND c.target_id=s.id
                  WHERE s.user_id=${childId} AND s.retain_until>${now} AND s.recording_revoked_at IS NULL
                    AND c.status='PUBLISHED' AND c.visibility IN ('TEAM','PARTIES')
                    AND c.clinic_session_id IS NULL
                    AND c.created_at>=${start} AND c.created_at<${end}
                  UNION ALL
                  SELECT s.homework_id, a.id, a.created_at AS at,
                    CASE WHEN a.action='homework.return' THEN s.return_reason
                      WHEN NOT EXISTS (
                        SELECT 1 FROM audit_logs later
                        WHERE later.resource_type='homework_submissions' AND later.resource_id=s.id
                          AND later.action IN ('homework.grade','homework.recheck') AND later.created_at>=${end}
                      ) THEN s.feedback ELSE NULL END AS body
                  FROM homework_submissions s JOIN audit_logs a
                    ON a.resource_type='homework_submissions' AND a.resource_id=s.id
                  WHERE s.user_id=${childId} AND s.retain_until>${now} AND s.recording_revoked_at IS NULL
                    AND a.action IN ('homework.grade','homework.return','homework.recheck')
                    AND a.created_at>=${start} AND a.created_at<${end}
                )
                SELECT COUNT(DISTINCT homework_id) AS reviewed,
                  (SELECT body FROM feedback ORDER BY at DESC, id DESC LIMIT 1) AS body,
                  (SELECT at FROM feedback ORDER BY at DESC, id DESC LIMIT 1) AS at
                FROM feedback
              `,
            ])
          : [0, 0, []];
        const review = reviews[0];
        const feedback = review?.body?.trim().replace(/\s+/g, ' ');
        const latestFeedback = feedback
          ? Array.from(feedback).slice(0, 119).join('') +
            (Array.from(feedback).length > 119 ? '…' : '')
          : null;
        const teacherReviewSummary = learning
          ? {
              reviewedHomework: Number(review?.reviewed ?? 0),
              latestFeedback,
              latestReviewedAt: review?.at?.toISOString() ?? null,
            }
          : null;
        return {
          childUserId: childId,
          weekFrom,
          weekTo,
          // Playback stores the last position, not time spent during a calendar week.
          studyMinutes: 0,
          checkIns,
          completedLessons: new Set(completions.map((e) => e.targetId).filter(Boolean)).size,
          homeworkSubmitted,
          teacherReviewSummary,
          availableMetrics: [
            ...(measured ? ['completedLessons'] : []),
            ...(learning ? ['checkIns', 'homeworkSubmitted'] : []),
          ],
          summary:
            '上一个完整周（北京时间周一至周日）。' +
            (teacherReviewSummary
              ? `打卡 ${checkIns} 次，交作业 ${homeworkSubmitted} 次，老师点评 ${teacherReviewSummary.reviewedHomework} 份作业。` +
                (latestFeedback ? `最近点评：${latestFeedback}` : '')
              : measured
                ? '可查看已记录的课时完成；学堂统计未开放。'
                : '暂无可用的学习统计。'),
        };
      },
      false,
    );
  }
  /** Domain-only authorization hook for later purchase/camera/opportunity modules. */
  async hasConsent(tx: SchoolTx, childUserId: string, kind: string, targetId?: string) {
    // Recording access is checked against live scope, policy, target version and deadline by HomeworkService.
    if (kind === 'HOMEWORK_RECORDING') return false;
    const requests = await tx.guardianRequest.findMany({
      where: { childUserId, kind, status: 'APPROVED', targetId: targetId ?? null },
    });
    for (const r of requests) {
      const binding = await tx.guardianBinding.findUnique({ where: { id: r.bindingId } }),
        guardian = await tx.user.findFirst({ where: { id: r.guardianUserId, status: 'ACTIVE' } });
      if (binding?.status === 'APPROVED' && guardian && guardianAdult(guardian)) return true;
    }
    return false;
  }
}
