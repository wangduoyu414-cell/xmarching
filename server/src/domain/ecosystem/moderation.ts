import { recordActivity } from './activity-facts';
import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import {
  Comment,
  Opportunity,
  CommunityPost,
  DealReview,
  ModerationCase,
  Prisma,
  User,
} from '../../generated/prisma/client';
import { CommunityProviders } from '../../infra/community-providers';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { CommunityAccess } from './community-access';
import { communityText, cooldownReview, resultsMention } from './community-rules';
import { discussionEvents } from './results-rules';
import { certifiedCommunityUser, isEffectiveSpaceModerator } from './community-scope';
import { GraphTx } from './graph-access';
import {
  AppealInputDto,
  ModerationDecisionInputDto,
  ModerationKeywordInputDto,
  ModerationKeywordPatchDto,
  ModeratorCasesQueryDto,
} from './moderation.dto';
import { EcosystemOperations } from './operations';
import {
  advanceModerationDependents,
  advanceOpenTaskVersions,
  advancePendingAppealVersions,
} from './task-versions';
import { policyMinor } from './policies';
import { liveDisplayName, schoolNotice, schoolRecord } from './school-access';
import { PlanDecisionDto, PlanListQueryDto } from './shared.dto';

export type ModerationSubject = {
  type: string;
  id: string;
  version: number;
  body: string;
  status: string;
  authorUserId: string | null;
  spaceId?: string;
  fileIds?: string[];
};
export const postSubject = (p: CommunityPost): ModerationSubject => ({
  type: 'POST',
  id: p.id,
  version: p.version,
  body: [p.title, p.body].filter(Boolean).join('\n'),
  status: p.status,
  authorUserId: p.authorUserId,
  spaceId: p.spaceId,
  fileIds: p.fileIds as string[],
});
export const commentSubject = (c: Comment, spaceId?: string): ModerationSubject => ({
  type: 'COMMENT',
  id: c.id,
  version: c.version,
  body: c.body,
  status: c.status,
  authorUserId: c.authorUserId,
  spaceId,
});
const systemActor: AuditActor = { adminId: '', ip: 'system', ua: 'community.safety' };
export const reviewSubject = (r: DealReview, reply = false): ModerationSubject => ({
  type: reply ? 'REVIEW_REPLY' : 'REVIEW',
  id: r.id,
  version: reply ? r.replyVersion : r.version,
  body: reply ? (r.reply ?? '') : r.text,
  status: reply ? (r.replyStatus ?? 'PENDING_REVIEW') : r.status,
  authorUserId: reply ? r.repliedBy : r.reviewerUserId,
});

function opportunityStatus(status: string) {
  if (status === 'OPEN') return 'PUBLISHED';
  return ['CLOSED', 'EXPIRED'].includes(status) ? 'REMOVED' : status;
}

export const opportunitySubject = (o: Opportunity): ModerationSubject => ({
  type: 'OPPORTUNITY',
  id: o.id,
  version: o.version,
  body: [o.title, o.description, o.requirements, o.compensation].filter(Boolean).join('\n'),
  status: opportunityStatus(o.status),
  authorUserId: o.createdBy,
});

function appealableCase(c: ModerationCase) {
  return c.status !== 'SUPERSEDED' && c.decision !== 'APPROVE';
}

function canAppealTarget(c: ModerationCase, targetStatus: string | undefined) {
  return (
    appealableCase(c) &&
    !!targetStatus &&
    (!!c.decision || targetStatus === 'HIDDEN' || targetStatus === 'REMOVED')
  );
}

type AuthorCaseInfo = {
  post?: Pick<CommunityPost, 'version' | 'authorUserId' | 'fileIds' | 'status'>;
  targetStatus?: string;
  appealStatus?: string;
  sanctions: Prisma.SanctionGetPayload<object>[];
};

export type ModerationAuthorUser = Pick<User, 'nickname' | 'birthDate' | 'isMinor'> & {
  status?: string;
};

/** Moderator-facing author identity for a case. No author id means no author; a missing
 * account still gets an entry (name reads as disabled, not a minor), and a non-ACTIVE
 * account keeps its `isMinor` from `policyMinor()`. */
export function moderationCaseAuthor(
  authorUserId: string | null | undefined,
  user: ModerationAuthorUser | null | undefined,
): { userId: string; name: string; isMinor: boolean } | null {
  if (!authorUserId) return null;
  return {
    userId: authorUserId,
    name: liveDisplayName(user),
    isMinor: user ? policyMinor(user) : false,
  };
}

/** Batch-load every author on a page in one query (status included so disabled accounts
 * can be told apart from missing ones). */
export async function loadModerationAuthors(
  tx: GraphTx,
  ids: Iterable<string | null | undefined>,
): Promise<Map<string, ModerationAuthorUser & { id: string }>> {
  const unique = [...new Set([...ids].filter((id): id is string => !!id))];
  if (!unique.length) return new Map();
  const rows = await tx.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, nickname: true, birthDate: true, isMinor: true, status: true },
  });
  return new Map(rows.map((u) => [u.id, u]));
}

/** Report counts for a page of cases in one grouped query, qualified or not. */
export async function loadModerationReportCounts(
  tx: GraphTx,
  caseIds: Iterable<string>,
): Promise<Map<string, number>> {
  const unique = [...new Set([...caseIds].filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await tx.communityReport.groupBy({
    by: ['caseId'],
    where: { caseId: { in: unique } },
    _count: true,
  });
  return new Map(rows.map((r) => [r.caseId, r._count]));
}

export function moderatorCaseWhere(
  spaceId: string,
  moderatorUserId: string,
  q: { status?: string; escalated?: boolean },
) {
  return {
    scopeId: spaceId,
    authorUserId: { not: moderatorUserId },
    status: q.status ?? 'OPEN',
    ...(q.escalated === true
      ? { escalatedAt: { not: null } }
      : q.escalated === false
        ? { escalatedAt: null }
        : {}),
  };
}

@Injectable()
export class CommunityModeration implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly access: CommunityAccess,
    private readonly ops: EcosystemOperations,
    private readonly jobs: Jobs,
    private readonly providers: CommunityProviders,
    private readonly files: Providers,
  ) {}
  onModuleInit() {
    this.jobs.register('community.safety', () => this.scanPending());
    this.ops.register('MODERATION', 'MODERATION_CASE', {
      permission: 'ecosystem_moderation:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        if (input.decision !== 'APPROVE' && input.decision !== 'HIDE')
          throw new BizException('VALIDATION_FAILED');
        const c = await tx.moderationCase.findUniqueOrThrow({ where: { id: task.refId } });
        await this.decideTx(
          tx,
          c.id,
          {
            version: c.version,
            decision: input.decision,
            reason: input.reason ?? '运营审核',
          },
          actor,
          false,
        );
      },
    });
    this.ops.register('MODERATION', 'COMMUNITY_APPEAL', {
      permission: 'ecosystem_moderation:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        if (!input.decision || input.decision === 'HIDE')
          throw new BizException('VALIDATION_FAILED');
        const a = await tx.communityAppeal.findUniqueOrThrow({ where: { id: task.refId } });
        await this.reviewAppealTx(
          tx,
          a.id,
          { version: a.version, decision: input.decision, reason: input.reason },
          actor,
          false,
        );
      },
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('community.safety', 60000);
  }
  async contribution(
    tx: GraphTx,
    userId: string,
    kind: string,
    points: number,
    refType: string,
    refId: string,
  ) {
    await tx.contributionLedger.upsert({
      where: { userId_kind_refType_refId: { userId, kind, refType, refId } },
      create: { id: ulid(), userId, kind, points, refType, refId },
      update: { points },
    });
  }
  async subject(tx: GraphTx, type: string, id: string): Promise<ModerationSubject> {
    if (type === 'OPPORTUNITY') {
      const o = await tx.opportunity.findUnique({ where: { id } });
      if (!o) throw new BizException('NOT_FOUND');
      return opportunitySubject(o);
    }
    if (type === 'REVIEW' || type === 'REVIEW_REPLY') {
      const row = await tx.dealReview.findUnique({ where: { id } });
      if (row && (type === 'REVIEW' || row.reply))
        return reviewSubject(row, type === 'REVIEW_REPLY');
      throw new BizException('NOT_FOUND');
    }
    if (type === 'POST') {
      const row = await tx.communityPost.findUnique({ where: { id } });
      if (row) return postSubject(row);
    } else if (type === 'COMMENT') {
      const row = await tx.comment.findUnique({ where: { id } });
      if (row)
        return commentSubject(
          row,
          row.targetType === 'POST'
            ? (await tx.communityPost.findUnique({ where: { id: row.targetId } }))?.spaceId
            : undefined,
        );
    } else if (type === 'SHOW' || type === 'WORK' || type === 'ORG') {
      const row =
        type === 'SHOW'
          ? await tx.show.findUnique({ where: { id } })
          : type === 'WORK'
            ? await tx.work.findUnique({ where: { id } })
            : await tx.organization.findUnique({ where: { id } });
      if (row && !row.deletedAt)
        return {
          type,
          id,
          version: row.version,
          body: JSON.stringify('title' in row ? row.title : row.name),
          status: row.status,
          authorUserId: null,
        };
    } else if (type === 'USER') {
      const row = await tx.user.findUnique({ where: { id } });
      if (row?.status === 'ACTIVE')
        return { type, id, version: 0, body: row.nickname, status: 'PUBLISHED', authorUserId: id };
    }
    throw new BizException('NOT_FOUND');
  }
  async setStatus(tx: GraphTx, target: ModerationSubject, status: string) {
    if (target.type === 'USER') return target.version;
    const data = { status, version: { increment: 1 } };
    let version: number;
    if (target.type === 'OPPORTUNITY') {
      const old = await tx.opportunity.findUniqueOrThrow({ where: { id: target.id } });
      if (
        status === 'PUBLISHED' &&
        (old.deadline <= new Date() || ['CLOSED', 'EXPIRED', 'REMOVED'].includes(old.status))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const o = await tx.opportunity.update({
        where: { id: target.id },
        data: {
          status:
            status === 'PUBLISHED' ? 'OPEN' : status === 'REMOVED' ? 'REMOVED' : 'PENDING_REVIEW',
          version: { increment: 1 },
        },
      });
      if (status === 'PUBLISHED')
        await recordActivity(tx, {
          type: 'opportunity_published',
          userId: o.createdBy ?? undefined,
          targetType: 'OPPORTUNITY',
          targetId: o.id,
          dedupeKey: String(o.version),
        });
      return o.version;
    }
    if (target.type === 'POST') {
      const p = await tx.communityPost.update({ where: { id: target.id }, data });
      version = p.version;
      if (status !== 'PUBLISHED') {
        await tx.communityPost.updateMany({
          where: { acceptedAnswerId: p.id },
          data: { acceptedAnswerId: null, version: { increment: 1 } },
        });
        await tx.contributionLedger.deleteMany({
          where: {
            refType: 'POST',
            refId: p.id,
            kind: { in: ['POST_PUBLISHED', 'ANSWER_ACCEPTED'] },
          },
        });
        await tx.learningCredit.deleteMany({ where: { source: 'ANSWER', refId: p.id } });
        if (p.acceptedAnswerId) {
          await tx.contributionLedger.deleteMany({
            where: { kind: 'ANSWER_ACCEPTED', refType: 'POST', refId: p.acceptedAnswerId },
          });
          await tx.learningCredit.deleteMany({
            where: { source: 'ANSWER', refId: p.acceptedAnswerId },
          });
          await tx.communityPost.update({ where: { id: p.id }, data: { acceptedAnswerId: null } });
        }
      } else {
        const config = await this.access.config(tx);
        await this.contribution(
          tx,
          p.authorUserId,
          'POST_PUBLISHED',
          config.postPoints,
          'POST',
          p.id,
        );
      }
    } else if (target.type === 'REVIEW')
      version = (await tx.dealReview.update({ where: { id: target.id }, data })).version;
    else if (target.type === 'REVIEW_REPLY')
      version = (
        await tx.dealReview.update({
          where: { id: target.id },
          data: { replyStatus: status, replyVersion: { increment: 1 } },
        })
      ).replyVersion;
    else if (target.type === 'COMMENT')
      version = (await tx.comment.update({ where: { id: target.id }, data })).version;
    else if (target.type === 'SHOW')
      version = (await tx.show.update({ where: { id: target.id }, data })).version;
    else if (target.type === 'ORG')
      version = (await tx.organization.update({ where: { id: target.id }, data })).version;
    else
      version = (
        await tx.work.update({
          where: { id: target.id },
          data: { ...data, status: status === 'PUBLISHED' ? 'PUBLISHED' : 'OFFLINE' },
        })
      ).version;
    return version;
  }
  async discardPending(tx: GraphTx, target: ModerationSubject, actor: AuditActor) {
    const old = await tx.moderationCase.findMany({
      where: { targetType: target.type, targetId: target.id, status: 'OPEN' },
    });
    await advancePendingAppealVersions(
      tx,
      old.map((c) => c.id),
    );
    for (const c of old) {
      await tx.moderationCase.update({
        where: { id: c.id },
        data: { status: 'SUPERSEDED', version: { increment: 1 } },
      });
      await this.ops.completeFromDomain(
        tx,
        'MODERATION',
        'MODERATION_CASE',
        c.id,
        { ...actor, adminId: actor.adminId === target.authorUserId ? null : actor.adminId || null },
        '内容已更新',
      );
    }
  }
  async open(
    tx: GraphTx,
    target: ModerationSubject,
    trigger: string,
    requiresHuman: boolean,
    actor: AuditActor,
  ) {
    await this.discardPending(tx, target, actor);
    const row = await tx.moderationCase.create({
      data: {
        id: ulid(),
        targetType: target.type,
        targetId: target.id,
        targetVersion: target.version,
        authorUserId: target.authorUserId,
        scopeId: target.spaceId,
        original: target.body,
        trigger,
        requiresHuman,
        slaDueAt: new Date(Date.now() + 24 * 3600000),
      },
    });
    const task = await this.ops.enqueue(tx, {
      source: 'MODERATION',
      refType: 'MODERATION_CASE',
      refId: row.id,
      title: target.type === 'OPPORTUNITY' ? '机会审核' : '社区内容审核',
      priority: requiresHuman ? 2 : 1,
      ownerScopeType: target.spaceId ? 'SPACE' : 'PLATFORM',
      ownerScopeId: target.spaceId ?? 'PLATFORM',
    });
    return tx.moderationCase.update({ where: { id: row.id }, data: { slaDueAt: task.slaDueAt } });
  }
  async prepare(
    tx: GraphTx,
    target: ModerationSubject,
    actor: AuditActor,
    brand = false,
    eventId?: string,
  ) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: target.authorUserId! } });
    const space = target.spaceId
      ? await tx.space.findUniqueOrThrow({ where: { id: target.spaceId } })
      : null;
    const trust = (await tx.trustLevel.findUnique({ where: { userId: user.id } }))?.level ?? 0;
    const threshold = (
      await this.access.policies.forDomain(
        tx,
        'moderation.preReviewBelowTrust',
        user.id,
        space ? { scopeType: 'SPACE', scopeId: space.id } : undefined,
      )
    ).value.number!;
    const keywords = await tx.moderationKeyword.findMany({ where: { enabled: true } });
    const comparisonText = target.body.normalize('NFKC').toLowerCase();
    const keyword = keywords
      .filter((k) => comparisonText.includes(k.term.normalize('NFKC').toLowerCase()))
      .sort((a) => (a.action === 'HIDE' ? -1 : 1))[0];
    let trigger = keyword
      ? 'KEYWORD'
      : brand
        ? 'RULE'
        : policyMinor(user) || (space && ['SCHOOL', 'TEAM', 'SECTION', 'CAMP'].includes(space.kind))
          ? 'MINOR_AUDIENCE'
          : trust < threshold || (space && space.tier !== 'PUBLIC' && trust < 2)
            ? 'NEW_USER'
            : 'MACHINE';
    if ((await tx.featureFlag.findUnique({ where: { key: 'season' } }))?.enabled) {
      const events = await discussionEvents(tx, target.type, target.id, target.spaceId, eventId);
      for (const event of events) {
        if (!(await tx.eventResult.count({ where: { eventId: event.id, published: true } })))
          continue;
        if (
          policyMinor(user) &&
          resultsMention(target.body, (event.judgeNames ?? []) as string[]) &&
          !(await this.access.policies.forDomain(tx, 'results.minorPosting', user.id)).value.boolean
        )
          throw new BizException('POLICY_DENIED', 403, { key: 'results.minorPosting' });
        const hours = (
          await this.access.policies.forScope(tx, 'results.cooldownHours', {
            scopeType: 'EVENT',
            scopeId: event.id,
          })
        ).value.number!;
        if (
          cooldownReview(
            target.body,
            event.resultsPublishedAt,
            hours,
            new Date(),
            (event.judgeNames ?? []) as string[],
          )
        ) {
          const rule = (
            await this.access.policies.forDomain(tx, 'results.cooldownPosters', user.id, {
              scopeType: 'EVENT',
              scopeId: event.id,
            })
          ).value.choice;
          const realName = await tx.verification.count({
            where: {
              applicantId: user.id,
              subjectType: { in: ['USER', 'PERSON'] },
              type: 'REAL_NAME',
              status: 'APPROVED',
              OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
            },
          });
          if (
            policyMinor(user) ||
            rule === 'OFF' ||
            (rule === 'VERIFIED_TRUST_1' && (trust < 1 || !realName))
          )
            throw new BizException('POLICY_DENIED', 403, { key: 'results.cooldownPosters' });
          trigger = 'RESULTS_COOLDOWN';
        }
      }
    }
    const immediate = trigger === 'MACHINE' && !!space && space.tier !== 'PUBLIC' && trust >= 2;
    const status =
      keyword?.action === 'HIDE' ? 'HIDDEN' : immediate ? 'PUBLISHED' : 'PENDING_REVIEW';
    const version = await this.setStatus(tx, target, status);
    return this.open(tx, { ...target, version, status }, trigger, trigger !== 'MACHINE', actor);
  }
  async scanPending() {
    const db = this.access.access.db.client;
    const feature = async (tx: GraphTx, type: string, id: string) =>
      ['REVIEW', 'REVIEW_REPLY', 'OPPORTUNITY'].includes(type) ||
      (type === 'COMMENT' &&
        ['QUOTE', 'APPLICATION'].includes(
          (await tx.comment.findUnique({ where: { id } }))?.targetType ?? '',
        ))
        ? 'matching'
        : 'community';
    if (
      !(await db.featureFlag.count({
        where: { key: { in: ['community', 'matching'] }, enabled: true },
      }))
    )
      return;
    const matching = !!(await db.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled;
    const community = !!(await db.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled;
    const quoteComments = (
      await db.comment.findMany({
        where: { targetType: { in: ['QUOTE', 'APPLICATION'] } },
        select: { id: true },
      })
    ).map((c) => c.id);
    const matchingCases = {
      OR: [
        { targetType: { in: ['REVIEW', 'REVIEW_REPLY', 'OPPORTUNITY'] } },
        { targetType: 'COMMENT', targetId: { in: quoteComments } },
      ],
    };
    const rows = await db.moderationCase.findMany({
      where: {
        status: 'OPEN',
        machineVerdict: null,
        ...(matching && community ? {} : matching ? matchingCases : { NOT: matchingCases }),
      },
      orderBy: { createdAt: 'asc' },
      take: 30,
    });
    for (const row of rows) {
      const key = await feature(db, row.targetType, row.targetId);
      if (!(await db.featureFlag.findUnique({ where: { key } }))?.enabled) continue;
      const target = await this.subject(db, row.targetType, row.targetId);
      const result = await this.providers.safety.inspect({
        requestId: row.id,
        text: row.original.normalize('NFKC'),
        imageIds: target.fileIds ?? [],
      });
      if (result.pending) continue;
      await db.$transaction(async (tx) => {
        await lockConfiguration(tx);
        if (!(await tx.featureFlag.findUnique({ where: { key } }))?.enabled) return;
        const current = await tx.moderationCase.findUniqueOrThrow({ where: { id: row.id } });
        const subject = await this.subject(tx, row.targetType, row.targetId);
        if (
          current.status !== 'OPEN' ||
          current.version !== row.version ||
          subject.version !== current.targetVersion
        )
          return;
        if (result.verdict !== 'PASS' || current.requiresHuman)
          await advanceModerationDependents(tx, [row.id]);
        const c = await tx.moderationCase.update({
          where: { id: row.id },
          data: {
            machineVerdict: result.provider + ':' + result.verdict,
            version: { increment: 1 },
            ...(result.verdict !== 'PASS' ? { requiresHuman: true } : {}),
          },
        });
        if (result.verdict === 'BLOCK' && subject.status !== 'HIDDEN') {
          const v = await this.setStatus(tx, subject, 'HIDDEN');
          await tx.moderationCase.update({ where: { id: c.id }, data: { targetVersion: v } });
        } else if (result.verdict === 'PASS' && !c.requiresHuman) {
          await this.decideTx(
            tx,
            c.id,
            {
              decision: 'APPROVE',
              reason: result.provider === 'MOCK' ? '模拟内容安全检测通过' : '内容安全检测通过',
              version: c.version,
            },
            systemActor,
          );
        }
      });
    }
  }
  async decideTx(
    tx: GraphTx,
    id: string,
    input: ModerationDecisionInputDto,
    actor: AuditActor,
    complete = true,
    principal?: Principal,
  ) {
    const c = await tx.moderationCase.findUnique({ where: { id } });
    if (!c) throw new BizException('NOT_FOUND');
    if (c.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (c.status !== 'OPEN') throw new BizException('INVALID_STATE_TRANSITION');
    const target = await this.subject(tx, c.targetType, c.targetId);
    if (target.version !== c.targetVersion || target.status === 'REMOVED')
      throw new BizException('VERSION_CONFLICT');
    const reason = communityText(input.reason);
    if (input.decision === 'ESCALATE') {
      await advanceModerationDependents(tx, [c.id]);
      return tx.moderationCase.update({
        where: { id },
        data: {
          requiresHuman: true,
          reason,
          escalatedAt: new Date(),
          escalatedBy: principal?.id ?? (actor.adminId || null),
          version: { increment: 1 },
        },
      });
    }
    if (
      input.decision === 'APPROVE' &&
      c.authorUserId &&
      !(await tx.user.count({ where: { id: c.authorUserId, status: 'ACTIVE' } }))
    )
      throw new BizException('INVALID_STATE_TRANSITION');
    await advancePendingAppealVersions(tx, [c.id]);
    const version = await this.setStatus(
      tx,
      target,
      input.decision === 'APPROVE'
        ? 'PUBLISHED'
        : input.decision === 'REMOVE'
          ? 'REMOVED'
          : 'HIDDEN',
    );
    const row = await tx.moderationCase.update({
      where: { id },
      data: {
        status: 'DECIDED',
        decision: input.decision,
        reason,
        decidedBy: actor.adminId || null,
        decidedAt: new Date(),
        targetVersion: version,
        version: { increment: 1 },
      },
    });
    if (c.authorUserId && ['WARN', 'MUTE', 'BAN'].includes(input.decision)) {
      const config = await this.access.config(tx);
      const until = input.until
        ? new Date(input.until)
        : input.decision === 'MUTE'
          ? new Date(Date.now() + config.muteHours * 3600000)
          : null;
      if (until && until <= new Date()) throw new BizException('VALIDATION_FAILED');
      await tx.sanction.create({
        data: {
          id: ulid(),
          userId: c.authorUserId,
          level: input.decision,
          scopeType: c.scopeId && input.decision !== 'BAN' ? 'SPACE' : 'PLATFORM',
          scopeId: c.scopeId && input.decision !== 'BAN' ? c.scopeId : 'PLATFORM',
          until,
          reason,
          caseId: id,
        },
      });
    }
    const reports = await tx.communityReport.findMany({ where: { caseId: id } });
    await tx.communityReport.updateMany({
      where: { caseId: id },
      data: { valid: input.decision !== 'APPROVE', version: { increment: 1 } },
    });
    const config = await this.access.config(tx);
    if (input.decision !== 'APPROVE') {
      if (c.authorUserId)
        await this.contribution(
          tx,
          c.authorUserId,
          'VIOLATION',
          -config.violationPoints,
          'CASE',
          id,
        );
      for (const report of reports)
        await this.contribution(
          tx,
          report.reporterUserId,
          'VALID_REPORT',
          config.reportPoints,
          'CASE',
          id,
        );
    }
    if (c.authorUserId)
      await schoolNotice(
        tx,
        c.authorUserId,
        'moderation_result',
        '社区内容审核结果',
        '你的内容已完成审核，可查看结果或提交申诉。',
        '/learn/me/moderation',
      );
    await this.access.access.log(
      tx,
      principal ??
        ({
          typ: actor.adminId ? 'admin' : 'user',
          id: actor.adminId || c.authorUserId || 'SYSTEM',
        } as Principal),
      actor,
      'moderation.decide',
      'moderation_cases',
      id,
      { version: c.version },
      { version: row.version, decision: row.decision },
      reason,
    );
    if (complete)
      await this.ops.completeFromDomain(
        tx,
        'MODERATION',
        'MODERATION_CASE',
        id,
        { ...actor, adminId: principal?.typ === 'user' ? null : actor.adminId || null },
        reason,
      );
    return row;
  }
  decide(p: Principal, id: string, input: ModerationDecisionInputDto, actor: AuditActor) {
    return this.access.run(
      p,
      true,
      async (tx) => this.moderatorCaseView(tx, await this.decideTx(tx, id, input, actor)),
      true,
    );
  }
  private async moderator(tx: GraphTx, p: Principal, spaceId: string) {
    if (p.typ !== 'user' || !(await certifiedCommunityUser(tx, p.id)))
      throw new BizException('FORBIDDEN');
    const space = await this.access.space(tx, p, spaceId);
    if (!(await isEffectiveSpaceModerator(tx, p.id, space))) throw new BizException('FORBIDDEN');
  }
  moderatorCases(p: Principal, spaceId: string, q: ModeratorCasesQueryDto) {
    return this.access.run(p, false, async (tx) => {
      await this.moderator(tx, p, spaceId);
      const where = moderatorCaseWhere(spaceId, p.id, q);
      const rows = await tx.moderationCase.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: { createdAt: 'asc' },
      });
      return pageResult(
        await this.moderatorCaseViews(tx, rows, true),
        await tx.moderationCase.count({ where }),
        q,
      );
    });
  }
  moderatorDecide(
    p: Principal,
    spaceId: string,
    id: string,
    input: ModerationDecisionInputDto,
    actor: AuditActor,
  ) {
    return this.access.run(p, true, async (tx) => {
      await this.moderator(tx, p, spaceId);
      const c = await tx.moderationCase.findFirst({
        where: { id, scopeId: spaceId, authorUserId: { not: p.id } },
      });
      if (!c) throw new BizException('NOT_FOUND');
      if (!['APPROVE', 'HIDE', 'ESCALATE'].includes(input.decision))
        throw new BizException('FORBIDDEN');
      return this.moderatorCaseView(tx, await this.decideTx(tx, id, input, actor, true, p), true);
    });
  }
  private async authorCaseViews(tx: GraphTx, rows: ModerationCase[], userId: string) {
    if (!rows.length) return [];
    const ids = (type: string) => [
      ...new Set(rows.filter((c) => c.targetType === type).map((c) => c.targetId)),
    ];
    const postIds = ids('POST');
    const posts = postIds.length
      ? await tx.communityPost.findMany({
          where: { id: { in: postIds } },
          select: { id: true, version: true, status: true, authorUserId: true, fileIds: true },
        })
      : [];
    const byId = new Map(posts.map((post) => [post.id, post]));
    const statuses = new Map<string, string>();
    const collect = (type: string, targets: { id: string; status: string }[]) => {
      for (const t of targets) statuses.set(type + ':' + t.id, t.status);
    };
    const select = { id: true, status: true } as const;
    for (const type of new Set(rows.map((c) => c.targetType))) {
      const where = { id: { in: ids(type) } };
      if (type === 'COMMENT') collect(type, await tx.comment.findMany({ where, select }));
      if (type === 'REVIEW') collect(type, await tx.dealReview.findMany({ where, select }));
      if (type === 'REVIEW_REPLY') {
        const replies = await tx.dealReview.findMany({
          where: { ...where, reply: { not: null }, NOT: { reply: '' } },
          select: { id: true, replyStatus: true },
        });
        collect(
          type,
          replies.map((r) => ({ id: r.id, status: r.replyStatus ?? 'PENDING_REVIEW' })),
        );
      }
      if (type === 'OPPORTUNITY') {
        const opportunities = await tx.opportunity.findMany({ where, select });
        collect(
          type,
          opportunities.map((o) => ({ id: o.id, status: opportunityStatus(o.status) })),
        );
      }
      if (type === 'USER') {
        const users = await tx.user.findMany({
          where: { ...where, status: 'ACTIVE' },
          select: { id: true },
        });
        collect(
          type,
          users.map((u) => ({ id: u.id, status: 'PUBLISHED' })),
        );
      }
      const catalog = { where: { ...where, deletedAt: null }, select };
      if (type === 'SHOW') collect(type, await tx.show.findMany(catalog));
      if (type === 'WORK') collect(type, await tx.work.findMany(catalog));
      if (type === 'ORG') collect(type, await tx.organization.findMany(catalog));
    }
    const appeals = await tx.communityAppeal.findMany({
      where: { caseId: { in: rows.map((r) => r.id) } },
      select: { caseId: true, status: true },
    });
    const appealStatuses = new Map(appeals.map((a) => [a.caseId, a.status]));
    const sanctions = await tx.sanction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return Promise.all(
      rows.map((c) => {
        const post = c.targetType === 'POST' ? byId.get(c.targetId) : undefined;
        return this.caseView(tx, c, false, {
          post,
          targetStatus: post?.status ?? statuses.get(c.targetType + ':' + c.targetId),
          appealStatus: appealStatuses.get(c.id),
          sanctions,
        });
      }),
    );
  }
  private async caseView(
    tx: GraphTx,
    c: ModerationCase,
    scopeOnly = false,
    author?: AuthorCaseInfo,
  ) {
    const post = author
      ? author.post
      : c.targetType === 'POST'
        ? await tx.communityPost.findUnique({ where: { id: c.targetId } })
        : null;
    const rows =
      post && post.version === c.targetVersion && (post.fileIds as string[]).length
        ? await tx.file.findMany({
            where: {
              id: { in: post.fileIds as string[] },
              ownerType: 'USER',
              ownerId: post.authorUserId,
              status: 'READY',
              bucket: 'PRIVATE',
              purpose: 'COMMUNITY_IMAGE',
            },
          })
        : [];
    const images = await Promise.all(
      rows.map(async (f) => ({
        id: f.id,
        url: await this.files.storage.signGetUrl('PRIVATE', f.objectKey, 60),
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      })),
    );
    const appealStatus = author
      ? author.appealStatus
      : (
          await tx.communityAppeal.findUnique({
            where: { caseId: c.id },
            select: { status: true },
          })
        )?.status;
    const sanctions = author
      ? author.sanctions
      : c.authorUserId
        ? await tx.sanction.findMany({
            where: {
              userId: c.authorUserId,
              ...(scopeOnly ? { scopeType: 'SPACE', scopeId: c.scopeId ?? '' } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 10,
          })
        : [];
    return {
      id: c.id,
      targetType: c.targetType,
      targetId: c.targetId,
      targetVersion: c.targetVersion,
      original: c.original,
      images,
      status: c.status,
      trigger: c.trigger,
      requiresHuman: c.requiresHuman,
      ...(c.authorUserId ? { authorUserId: c.authorUserId } : {}),
      ...(c.reason ? { reason: c.reason } : {}),
      ...(c.machineVerdict ? { machineVerdict: c.machineVerdict } : {}),
      ...(c.decision ? { decision: c.decision } : {}),
      ...(c.decidedBy ? { decidedBy: c.decidedBy } : {}),
      ...(c.decidedAt ? { decidedAt: c.decidedAt.toISOString() } : {}),
      slaDueAt: c.slaDueAt.toISOString(),
      createdAt: c.createdAt.toISOString(),
      version: c.version,
      ...(appealStatus ? { appealStatus } : {}),
      ...(author
        ? { canAppeal: appealStatus === undefined && canAppealTarget(c, author.targetStatus) }
        : {}),
      authorSanctions: sanctions.map((s) => this.sanctionView(s)),
    };
  }
  async moderatorCaseView(
    tx: GraphTx,
    c: ModerationCase,
    scopeOnly = false,
    extras?: {
      authors: Map<string, ModerationAuthorUser & { id: string }>;
      reportCounts: Map<string, number>;
    },
  ) {
    const base = await this.caseView(tx, c, scopeOnly);
    const authors = extras?.authors ?? (await loadModerationAuthors(tx, [c.authorUserId]));
    const reportCounts = extras?.reportCounts ?? (await loadModerationReportCounts(tx, [c.id]));
    return {
      ...base,
      author: moderationCaseAuthor(c.authorUserId, authors.get(c.authorUserId ?? '')),
      reportCount: reportCounts.get(c.id) ?? 0,
      escalatedAt: c.escalatedAt ? c.escalatedAt.toISOString() : null,
    };
  }
  async moderatorCaseViews(tx: GraphTx, rows: ModerationCase[], scopeOnly = false) {
    const authors = await loadModerationAuthors(
      tx,
      rows.map((c) => c.authorUserId),
    );
    const reportCounts = await loadModerationReportCounts(
      tx,
      rows.map((c) => c.id),
    );
    return Promise.all(
      rows.map((c) => this.moderatorCaseView(tx, c, scopeOnly, { authors, reportCounts })),
    );
  }
  sanctionView(s: Prisma.SanctionGetPayload<object>) {
    return {
      id: s.id,
      userId: s.userId,
      level: s.level,
      scopeType: s.scopeType,
      scopeId: s.scopeId,
      ...(s.until ? { until: s.until.toISOString() } : {}),
      ...(s.revokedAt ? { revokedAt: s.revokedAt.toISOString() } : {}),
      version: s.version,
      active: !s.revokedAt && (!s.until || s.until > new Date()),
      reason: s.reason,
      caseId: s.caseId,
    };
  }
  async appealView(tx: GraphTx, a: Prisma.CommunityAppealGetPayload<object>) {
    const rows = await tx.file.findMany({
      where: {
        id: { in: a.evidenceFileIds as string[] },
        ownerType: 'USER',
        ownerId: a.userId,
        bucket: 'PRIVATE',
        status: 'READY',
        purpose: { in: ['COMMUNITY_IMAGE', 'MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT'] },
      },
    });
    const evidence = await Promise.all(
      rows.map(async (f) => ({
        id: f.id,
        url: await this.files.storage.signGetUrl('PRIVATE', f.objectKey, 60),
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      })),
    );
    return {
      id: a.id,
      caseId: a.caseId,
      userId: a.userId,
      text: a.text,
      status: a.status,
      version: a.version,
      evidence,
      ...(a.decisionReason ? { decisionReason: a.decisionReason } : {}),
      createdAt: a.createdAt.toISOString(),
    };
  }
  private async selfServiceFeature() {
    return (
      await this.access.access.db.client.featureFlag.findUnique({ where: { key: 'community' } })
    )?.enabled
      ? 'community'
      : 'matching';
  }
  private async advanceOpenCaseForAppeal(tx: GraphTx, c: ModerationCase) {
    if (c.status !== 'OPEN') return;
    await tx.moderationCase.update({
      where: { id: c.id },
      data: { version: { increment: 1 } },
    });
    await advanceOpenTaskVersions(tx, 'MODERATION', 'MODERATION_CASE', [c.id]);
  }
  async appeal(p: Principal, id: string, input: AppealInputDto, actor: AuditActor) {
    return this.access.run(
      p,
      true,
      async (tx) => {
        const c = await tx.moderationCase.findUnique({ where: { id } });
        if (!c || c.authorUserId !== p.id || p.typ !== 'user') throw new BizException('NOT_FOUND');
        if (!appealableCase(c)) throw new BizException('INVALID_STATE_TRANSITION');
        const target = await this.subject(tx, c.targetType, c.targetId);
        if (!canAppealTarget(c, target.status)) throw new BizException('INVALID_STATE_TRANSITION');
        for (const fileId of input.evidenceFileIds ?? []) {
          if (
            !(await tx.file.count({
              where: {
                id: fileId,
                ownerType: 'USER',
                ownerId: p.id,
                bucket: 'PRIVATE',
                status: 'READY',
                purpose: {
                  in: ['COMMUNITY_IMAGE', 'MATCHING_ATTACHMENT', 'OPPORTUNITY_ATTACHMENT'],
                },
              },
            }))
          )
            throw new BizException('FORBIDDEN');
        }
        if (await tx.communityAppeal.count({ where: { caseId: id } }))
          throw new BizException('INVALID_STATE_TRANSITION');
        await this.advanceOpenCaseForAppeal(tx, c);
        const row = await tx.communityAppeal.create({
          data: {
            id: ulid(),
            caseId: c.id,
            userId: p.id,
            text: communityText(input.text),
            evidenceFileIds: input.evidenceFileIds ?? [],
          },
        });
        await this.ops.enqueue(tx, {
          source: 'MODERATION',
          refType: 'COMMUNITY_APPEAL',
          refId: row.id,
          title: '社区申诉',
          priority: 3,
        });
        await this.access.access.log(
          tx,
          p,
          actor,
          'moderation.appeal',
          'community_appeals',
          row.id,
          null,
          { caseId: id },
        );
        return this.appealView(tx, row);
      },
      false,
      await this.selfServiceFeature(),
    );
  }
  async reviewAppealTx(
    tx: GraphTx,
    id: string,
    input: PlanDecisionDto,
    actor: AuditActor,
    complete = true,
  ) {
    const a = await tx.communityAppeal.findUnique({ where: { id } });
    if (!a) throw new BizException('NOT_FOUND');
    if (a.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (a.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
    const reason = communityText(input.reason ?? '');
    const c = await tx.moderationCase.findUniqueOrThrow({ where: { id: a.caseId } });
    if (input.decision === 'APPROVE') {
      const target = await this.subject(tx, c.targetType, c.targetId);
      if (target.version !== c.targetVersion || c.status === 'SUPERSEDED')
        throw new BizException('VERSION_CONFLICT');
      if (!(await tx.user.count({ where: { id: a.userId, status: 'ACTIVE' } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      const v = await this.setStatus(tx, target, 'PUBLISHED');
      await tx.moderationCase.update({
        where: { id: c.id },
        data: {
          status: 'DECIDED',
          decision: 'APPROVE',
          reason,
          decidedBy: actor.adminId || null,
          decidedAt: new Date(),
          targetVersion: v,
          version: { increment: 1 },
        },
      });
      await tx.sanction.updateMany({
        where: { caseId: c.id, revokedAt: null },
        data: { revokedAt: new Date(), version: { increment: 1 } },
      });
      await tx.communityReport.updateMany({
        where: { caseId: c.id },
        data: { valid: false, version: { increment: 1 } },
      });
      await tx.contributionLedger.deleteMany({ where: { refType: 'CASE', refId: c.id } });
      await this.ops.completeFromDomain(tx, 'MODERATION', 'MODERATION_CASE', c.id, actor, reason);
    } else await this.advanceOpenCaseForAppeal(tx, c);
    const row = await tx.communityAppeal.update({
      where: { id },
      data: {
        status: input.decision === 'APPROVE' ? 'OVERTURNED' : 'UPHELD',
        decisionReason: reason,
        decidedBy: actor.adminId || null,
        version: { increment: 1 },
      },
    });
    await schoolNotice(
      tx,
      a.userId,
      'moderation_result',
      '社区申诉结果',
      '你的申诉已有处理结果。',
      '/learn/me/moderation',
    );
    if (complete)
      await this.ops.completeFromDomain(tx, 'MODERATION', 'COMMUNITY_APPEAL', id, actor, reason);
    await this.access.access.log(
      tx,
      { typ: 'admin', id: actor.adminId! } as Principal,
      actor,
      'moderation.appeal_review',
      'community_appeals',
      id,
      { status: a.status },
      { status: row.status },
      reason,
    );
    return row;
  }
  reviewAppeal(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.access.run(
      p,
      true,
      async (tx) => this.appealView(tx, await this.reviewAppealTx(tx, id, input, actor)),
      true,
    );
  }
  async list(
    p: Principal,
    kind: 'cases' | 'reports' | 'sanctions' | 'appeals' | 'keywords',
    q: PlanListQueryDto,
  ) {
    return this.access.run(
      p,
      false,
      async (tx) => {
        const paging = {
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: { createdAt: 'desc' as const },
        };
        if (kind === 'cases') {
          const where = {
            status: q.status,
            targetType: q.targetType,
            targetId: q.targetId,
            ...(p.typ === 'user' ? { authorUserId: p.id } : {}),
          };
          const rows = await tx.moderationCase.findMany({ where, ...paging });
          return pageResult(
            p.typ === 'admin'
              ? await this.moderatorCaseViews(tx, rows)
              : await this.authorCaseViews(tx, rows, p.id),
            await tx.moderationCase.count({ where }),
            q,
          );
        }
        if (kind === 'sanctions') {
          const where = {
            ...(p.typ === 'user' ? { userId: p.id } : {}),
            ...(q.status === 'ACTIVE'
              ? { revokedAt: null, OR: [{ until: null }, { until: { gt: new Date() } }] }
              : {}),
          };
          return pageResult(
            (await tx.sanction.findMany({ where, ...paging })).map((r) => this.sanctionView(r)),
            await tx.sanction.count({ where }),
            q,
          );
        }
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        if (kind === 'appeals') {
          const where = { status: q.status };
          return pageResult(
            await Promise.all(
              (await tx.communityAppeal.findMany({ where, ...paging })).map((r) =>
                this.appealView(tx, r),
              ),
            ),
            await tx.communityAppeal.count({ where }),
            q,
          );
        }
        if (kind === 'keywords') {
          const where = { ...(q.q ? { term: { contains: q.q } } : {}) };
          return pageResult(
            (await tx.moderationKeyword.findMany({ where, ...paging })).map((r) => ({
              ...schoolRecord(r),
              term: r.term,
              action: r.action,
              enabled: r.enabled,
            })),
            await tx.moderationKeyword.count({ where }),
            q,
          );
        }
        const where = { targetType: q.targetType, targetId: q.targetId };
        return pageResult(
          (await tx.communityReport.findMany({ where, ...paging })).map((r) => this.reportView(r)),
          await tx.communityReport.count({ where }),
          q,
        );
      },
      true,
      await this.selfServiceFeature(),
    );
  }
  reportView(r: Prisma.CommunityReportGetPayload<object>) {
    return {
      ...schoolRecord(r),
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason,
      ...(r.detail ? { detail: r.detail } : {}),
      caseId: r.caseId,
      ...(r.valid === null ? {} : { valid: r.valid }),
    };
  }
  async detail(
    p: Principal,
    kind: 'cases' | 'reports' | 'sanctions' | 'appeals' | 'keywords',
    id: string,
  ) {
    return this.access.run(
      p,
      false,
      async (tx) => {
        if (kind === 'cases') {
          const row = await tx.moderationCase.findUnique({ where: { id } });
          if (!row || (p.typ === 'user' && row.authorUserId !== p.id))
            throw new BizException('NOT_FOUND');
          return p.typ === 'admin'
            ? this.moderatorCaseView(tx, row)
            : (await this.authorCaseViews(tx, [row], p.id))[0];
        }
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        if (kind === 'sanctions')
          return this.sanctionView(await tx.sanction.findUniqueOrThrow({ where: { id } }));
        if (kind === 'appeals')
          return this.appealView(tx, await tx.communityAppeal.findUniqueOrThrow({ where: { id } }));
        if (kind === 'reports')
          return this.reportView(await tx.communityReport.findUniqueOrThrow({ where: { id } }));
        const r = await tx.moderationKeyword.findUniqueOrThrow({ where: { id } });
        return { ...schoolRecord(r), term: r.term, action: r.action, enabled: r.enabled };
      },
      true,
      await this.selfServiceFeature(),
    );
  }
  keyword(
    p: Principal,
    input: ModerationKeywordInputDto | ModerationKeywordPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(
      p,
      true,
      async (tx) => {
        const old = id ? await tx.moderationKeyword.findUnique({ where: { id } }) : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        if (old && old.version !== (input as ModerationKeywordPatchDto).version)
          throw new BizException('VERSION_CONFLICT');
        const data = {
          term: communityText(input.term ?? old!.term, 200),
          action: input.action ?? old!.action,
          enabled: input.enabled ?? old!.enabled,
        };
        if (
          await tx.moderationKeyword.count({
            where: { term: data.term, ...(id ? { id: { not: id } } : {}) },
          })
        )
          throw new BizException('VALIDATION_FAILED');
        const row = old
          ? await tx.moderationKeyword.update({
              where: { id },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx.moderationKeyword.create({ data: { ...data, id: ulid() } });
        await this.access.access.log(
          tx,
          p,
          actor,
          'moderation.keyword_save',
          'moderation_keywords',
          row.id,
          old,
          row,
        );
        return { ...schoolRecord(row), ...data };
      },
      true,
    );
  }
  removeKeyword(p: Principal, id: string, actor: AuditActor) {
    return this.access.run(
      p,
      true,
      async (tx) => {
        const old = await tx.moderationKeyword.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        await tx.moderationKeyword.delete({ where: { id } });
        await this.access.access.log(
          tx,
          p,
          actor,
          'moderation.keyword_delete',
          'moderation_keywords',
          id,
          old,
          null,
        );
        return { ok: true };
      },
      true,
    );
  }
  revoke(p: Principal, id: string, reason: string, actor: AuditActor) {
    return this.access.run(
      p,
      true,
      async (tx) => {
        const old = await tx.sanction.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        if (old.revokedAt) throw new BizException('INVALID_STATE_TRANSITION');
        await advancePendingAppealVersions(tx, [old.caseId]);
        await tx.sanction.update({
          where: { id },
          data: { revokedAt: new Date(), version: { increment: 1 } },
        });
        await this.access.access.log(
          tx,
          p,
          actor,
          'moderation.sanction_revoke',
          'community_sanctions',
          id,
          old,
          { revoked: true },
          communityText(reason),
        );
        return this.sanctionView(await tx.sanction.findUniqueOrThrow({ where: { id } }));
      },
      true,
    );
  }
  stats(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      false,
      async (tx) => {
        const year = q.year ?? new Date(Date.now() + 8 * 3600000).getUTCFullYear();
        const quarter = q.category
          ? Number(q.category)
          : Math.floor(new Date(Date.now() + 8 * 3600000).getUTCMonth() / 3) + 1;
        if (year < 2000 || year > 2200 || ![1, 2, 3, 4].includes(quarter))
          throw new BizException('VALIDATION_FAILED');
        const createdAt = {
          gte: new Date(Date.UTC(year, (quarter - 1) * 3, 1) - 8 * 3600000),
          lt: new Date(Date.UTC(year, quarter * 3, 1) - 8 * 3600000),
        };
        const [openCases, overdueCases, reports, upheldAppeals, activeSanctions] =
          await Promise.all([
            tx.moderationCase.count({ where: { status: 'OPEN', createdAt } }),
            tx.moderationCase.count({
              where: { status: 'OPEN', slaDueAt: { lt: new Date() }, createdAt },
            }),
            tx.communityReport.count({ where: { createdAt } }),
            tx.communityAppeal.count({ where: { status: 'UPHELD', createdAt } }),
            tx.sanction.count({
              where: { revokedAt: null, OR: [{ until: null }, { until: { gt: new Date() } }] },
            }),
          ]);
        return { openCases, overdueCases, reports, upheldAppeals, activeSanctions };
      },
      true,
    );
  }
}
