import { Injectable } from '@nestjs/common';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { GuardianRequest, Homework } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { currentMemberWhere } from '../ecosystem/activity-facts';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
import { schoolNotice } from '../ecosystem/school-access';

type RecordingRules = { enabled: boolean; viewers: string; retentionDays: number };
export const userKey = (homeworkId: string, userId: string) => sha256(homeworkId + ':' + userId);
export const homeworkLearners = ['MEMBER', 'SECTION_LEADER', 'LEADER'];

@Injectable()
export class HomeworkRecordingAccess {
  constructor(
    private readonly access: GraphAccess,
    private readonly policies: EcosystemPolicies,
  ) {}
  async rules(tx: GraphTx, h: Pick<Homework, 'scopeType' | 'scopeId'>) {
    const policy = await this.policies.forScope(
      tx,
      'homework.video',
      h.scopeType === 'CAMP'
        ? { scopeType: 'PLATFORM', scopeId: 'PLATFORM' }
        : { scopeType: 'TEAM', scopeId: h.scopeId },
    );
    const values = Object.fromEntries(policy.value.fields!.map((r) => [r.key, r.value]));
    return {
      enabled: values.enabled === 'true',
      retentionDays: Number(values.retentionDays),
      viewers: String(values.viewers),
    };
  }
  async managed(tx: GraphTx, p: Principal, h: Pick<Homework, 'scopeType' | 'scopeId'>) {
    if (h.scopeType === 'CAMP') return this.access.campAllowed(tx, p, h.scopeId);
    return this.access.teamAllowed(tx, p, h.scopeId);
  }
  async member(tx: GraphTx, userId: string, h: Homework, submitting = false) {
    if (h.scopeType === 'CAMP') return this.access.campMember(tx, userId, h.scopeId);
    const team = await this.access.team(tx, h.scopeId);
    if (
      team.schoolId &&
      !(await tx.school.count({ where: { id: team.schoolId, status: 'ACTIVE' } }))
    )
      return false;
    return !!(await tx.teamMember.count({
      where: {
        ...currentMemberWhere(userId),
        ...(submitting ? { role: { in: homeworkLearners } } : {}),
        teamId: h.scopeId,
        ...(h.scopeType === 'SECTION' ? { sectionCode: h.sectionCode } : {}),
      },
    }));
  }
  private recordingSummary(h: Homework, rules: RecordingRules) {
    const audience = rules.viewers === 'TEAM' ? '本次作业范围内成员和老师' : '有管理权限的老师';
    const title = Array.from(h.title.replace(/\s+/g, ' ')).slice(0, 48).join('');
    return (
      '「' +
      title +
      '」仅供本次作业点评。有效期内可交' +
      (h.kind === 'AUDIO' ? '录音' : '视频') +
      '，退回后最多重交一次。' +
      audience +
      '可见，每份保留' +
      rules.retentionDays +
      '天。拒绝后改为线下示范，仍可跟练。'
    );
  }

  async offlineDemo(tx: GraphTx, homeworkId: string, userId: string) {
    return tx.homeworkOfflineDemo.findUnique({
      where: { homeworkId_userKey: { homeworkId, userKey: userKey(homeworkId, userId) } },
    });
  }

  async recordingChoice(
    tx: GraphTx,
    h: Homework,
    userId: string,
    rules?: RecordingRules,
  ): Promise<{ status?: string; request?: GuardianRequest }> {
    if (h.kind === 'CHECKIN' || !h.requiresRecordingConsent) return {};
    const demo = await this.offlineDemo(tx, h.id, userId);
    if (demo) return { status: demo.confirmedAt ? 'OFFLINE_DONE' : 'OFFLINE' };
    const student = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!policyMinor(student)) return {};
    const policy = rules ?? (await this.rules(tx, h));
    const required = { status: 'REQUIRED' };
    if (
      !policy.enabled ||
      policy.viewers === 'PRIVATE' ||
      !(await tx.featureFlag.findUnique({ where: { key: 'schools' } }))?.enabled
    )
      return required;
    const request = await tx.guardianRequest.findFirst({
      where: {
        kind: 'HOMEWORK_RECORDING',
        childUserId: userId,
        targetId: h.id,
        targetVersion: h.version,
        status: { in: ['PENDING', 'APPROVED'] },
        expiresAt: { gt: new Date() },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    // A policy change must never silently expand the audience or retention the family saw.
    if (!request || request.summary !== this.recordingSummary(h, policy)) return required;
    const binding = await tx.guardianBinding.findFirst({
      where: {
        id: request.bindingId,
        childUserId: userId,
        guardianUserId: request.guardianUserId,
        status: 'APPROVED',
      },
    });
    const guardian =
      binding &&
      (await tx.user.findFirst({ where: { id: binding.guardianUserId, status: 'ACTIVE' } }));
    if (!guardian || policyMinor(guardian)) return required;
    return { status: request.status, request };
  }

  invalidateRecordingRequests(tx: GraphTx, homeworkId: string, childUserId?: string) {
    return tx.guardianRequest.updateMany({
      where: {
        kind: 'HOMEWORK_RECORDING',
        targetId: homeworkId,
        childUserId,
        status: { in: ['PENDING', 'APPROVED'] },
      },
      data: { status: 'REVOKED', version: { increment: 1 } },
    });
  }

  /** Explicit binding withdrawal stops linked collections, without changing retention or attempts. */
  async revokeCollectedRecordings(tx: GraphTx, bindingId: string) {
    const requests = await tx.guardianRequest.findMany({
      where: { bindingId, kind: 'HOMEWORK_RECORDING' },
      select: { id: true },
    });
    if (requests.length) {
      const where = {
        recordingConsentId: { in: requests.map((request) => request.id) },
        recordingRevokedAt: null,
      };
      const data = { recordingRevokedAt: new Date() };
      await tx.homeworkSubmission.updateMany({
        where,
        data,
      });
      await tx.homeworkExpiredAttempt.updateMany({ where, data });
    }
  }

  // Called inside the family transaction as well as the student's offline choice. Lock the
  // assignment while checking its current scope, attempt limit and the single active request.
  async recordingTarget(
    tx: GraphTx,
    childUserId: string,
    id?: string,
    version?: number,
    action: 'REQUEST' | 'APPROVE' | 'REJECT' | 'OFFLINE' = 'REQUEST',
    requestId?: string,
  ) {
    if (!id || !version) throw new BizException('VALIDATION_FAILED');
    await this.access.feature(tx, 'learning');
    await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
    const h = await this.row(tx, id);
    if (
      !h.requiresRecordingConsent ||
      h.kind === 'CHECKIN' ||
      !(await this.member(tx, childUserId, h, true)) ||
      (h.scopeType === 'CAMP' && !(await this.access.campMember(tx, childUserId, h.scopeId, true)))
    )
      throw new BizException('NOT_FOUND');
    if (h.version !== version) throw new BizException('VERSION_CONFLICT');
    if (h.status !== 'OPEN' || h.dueAt <= new Date())
      throw new BizException('INVALID_STATE_TRANSITION');
    await this.requireOpenAttempt(tx, h.id, childUserId);
    const rules = await this.rules(tx, h);
    if (
      (action === 'REQUEST' || action === 'APPROVE') &&
      (!rules.enabled || rules.viewers === 'PRIVATE')
    )
      throw new BizException('POLICY_DENIED', 403, { key: 'homework.video' });
    const choice = await this.recordingChoice(tx, h, childUserId, rules);
    if (!choice.status || choice.status.startsWith('OFFLINE') || choice.status === 'APPROVED')
      throw new BizException('INVALID_STATE_TRANSITION');
    if (action === 'APPROVE' && choice.request?.id !== requestId)
      throw new BizException('VERSION_CONFLICT');
    if (action === 'OFFLINE' && choice.status !== 'REQUIRED')
      throw new BizException('INVALID_STATE_TRANSITION');
    if ((action === 'REQUEST' || action === 'OFFLINE') && !choice.request)
      await this.invalidateRecordingRequests(tx, h.id, childUserId);
    return { h, existing: choice.request, summary: this.recordingSummary(h, rules) };
  }

  async chooseOffline(tx: GraphTx, h: Homework, childUserId: string) {
    await tx.homeworkOfflineDemo.create({
      data: { homeworkId: h.id, userKey: userKey(h.id, childUserId) },
    });
    if (
      h.creatorType === 'user' &&
      h.createdBy !== childUserId &&
      (await this.managed(tx, { typ: 'user', id: h.createdBy, sessionId: '', permissions: [] }, h))
    ) {
      await schoolNotice(
        tx,
        h.createdBy,
        'homework_offline',
        '有作业需要线下核对',
        '请在作业详情中查看线下示范名单。',
        '/learn/teach/homework/' + h.id,
      );
    }
  }

  async expiredAttempt(tx: GraphTx, homeworkId: string, userId: string) {
    return tx.homeworkExpiredAttempt.findFirst({
      where: { homeworkId, userKey: userKey(homeworkId, userId) },
      orderBy: { attempt: 'desc' },
    });
  }

  async row(tx: GraphTx, id: string) {
    const h = await tx.homework.findUnique({ where: { id } });
    if (!h) throw new BizException('NOT_FOUND');
    return h;
  }

  async submissionAccess(tx: GraphTx, p: Principal, id: string) {
    // Match family withdrawal's user-before-assignment lock order. An approved read must not
    // create a new collection after withdrawal has already marked the existing collections.
    if (p.typ === 'user') await tx.$queryRaw`SELECT id FROM users WHERE id=${p.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
    const h = await this.row(tx, id);
    if (p.typ !== 'user' || !(await this.member(tx, p.id, h, true)))
      throw new BizException('FORBIDDEN');
    if (h.scopeType === 'CAMP' && !(await this.access.campMember(tx, p.id, h.scopeId, true)))
      throw new BizException('FORBIDDEN');
    if (h.status !== 'OPEN' || h.dueAt <= new Date())
      throw new BizException('INVALID_STATE_TRANSITION');
    return h;
  }

  async requireRecording(tx: GraphTx, h: Homework, userId: string, rules: RecordingRules) {
    if (!rules.enabled) throw new BizException('FORBIDDEN');
    const choice = await this.recordingChoice(tx, h, userId, rules);
    if (choice.status && choice.status !== 'APPROVED')
      throw new BizException('POLICY_DENIED', 403, {
        key: 'homework.video',
        reason: choice.status,
      });
    return choice.request?.id ?? null;
  }

  async feedback(tx: GraphTx, p: Principal, id: string, mime: string) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    if (!mime.startsWith('audio/')) throw new BizException('FILE_TYPE_NOT_ALLOWED');
    await this.access.feature(tx, 'learning');
    await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
    const h = await this.row(tx, id);
    if (!(await this.managed(tx, p, h))) throw new BizException('FORBIDDEN');
    if (h.kind !== 'CHECKIN') {
      const rules = await this.rules(tx, h);
      if (!rules.enabled || rules.viewers === 'PRIVATE') throw new BizException('FORBIDDEN');
    }
    return h.id;
  }
  async upload(tx: GraphTx, p: Principal, id: string, mime: string) {
    await this.access.feature(tx, 'learning');
    const h = await this.submissionAccess(tx, p, id);
    await this.requireOpenAttempt(tx, h.id, p.id);
    if (h.kind === 'CHECKIN' || !mime.startsWith(h.kind === 'VIDEO' ? 'video/' : 'audio/'))
      throw new BizException('FILE_TYPE_NOT_ALLOWED');
    await this.requireRecording(tx, h, p.id, await this.rules(tx, h));
    return h.id;
  }
  private async requireOpenAttempt(tx: GraphTx, id: string, userId: string) {
    const prior = await tx.homeworkSubmission.findFirst({
      where: { homeworkId: id, userId },
      orderBy: { attempt: 'desc' },
    });
    const expired =
      !prior || prior.attempt === 1 ? await this.expiredAttempt(tx, id, userId) : null;
    const latest = expired && (!prior || expired.attempt > prior.attempt) ? expired : prior;
    if (latest && (latest.status !== 'RETURNED' || latest.attempt !== 1))
      throw new BizException('INVALID_STATE_TRANSITION');
  }
}
