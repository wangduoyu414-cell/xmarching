import { CompanionSources } from './companion-sources';
import { Opportunities } from './opportunities';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Comment, Prisma, Space } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { HomeworkService } from '../courses/homework';
import { recordActivity } from './activity-facts';
import { Community } from './community';
import { Clinics } from './clinics';
import { communityAnchor, communityText } from './community-rules';
import { certifiedCommunityUser, spaceMembership } from './community-scope';
import {
  CommunityCommentInputDto,
  CommunityCommentPatchDto,
  CommunityCommentQueryDto,
  ReactionInputDto,
} from './community.dto';
import { GraphTx } from './graph-access';
import { CommunityModeration, commentSubject } from './moderation';
import { CommunityReportInputDto } from './moderation.dto';
import { schoolRecord } from './school-access';
import { MatchingAccess } from './matching-access';
import { MatchingDeals } from './matching-deals';
import { advanceModerationDependents } from './task-versions';

type Target = {
  authorUserId: string | null;
  space?: Space;
  teamId?: string;
  visibility: string;
  version: number;
  status: string;
};
@Injectable()
export class CommunityInteractions {
  constructor(
    private readonly community: Community,
    private readonly moderation: CommunityModeration,
    private readonly homework: HomeworkService,
    private readonly clinics: Clinics,
    private readonly matching: MatchingAccess,
    private readonly deals: MatchingDeals,
    private readonly opportunities: Opportunities,
    private readonly sources: CompanionSources,
  ) {}
  private get access() {
    return this.community.access;
  }
  async target(
    tx: GraphTx,
    p: Principal | undefined,
    type: string,
    id: string,
    write = false,
  ): Promise<Target> {
    if (type === 'APPLICATION') return this.opportunities.context(tx, p, id, write);
    if (type === 'OPPORTUNITY') {
      const o = await this.opportunities.row(tx, p, id);
      return {
        authorUserId: o.createdBy,
        visibility: 'PUBLIC',
        status: o.status === 'OPEN' ? 'PUBLISHED' : o.status,
        version: o.version,
      };
    }
    if (type === 'QUOTE') return this.matching.quoteContext(tx, p, id, write);
    if (type === 'REVIEW' || type === 'REVIEW_REPLY')
      return this.deals.reviewContext(tx, p, id, type === 'REVIEW_REPLY');
    if (type === 'POST') {
      const r = await this.access.post(tx, p, id),
        space = await this.access.space(tx, p, r.spaceId);
      if (write && r.status !== 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
      return {
        authorUserId: r.authorUserId,
        space,
        visibility: r.visibility,
        status: r.status,
        version: r.version,
      };
    }
    if (type === 'COMMENT') {
      const c = await tx.comment.findUnique({ where: { id } });
      if (!c || !(await this.commentAllowed(tx, p, c))) throw new BizException('NOT_FOUND');
      if (write && c.status !== 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
      const target = c.clinicSessionId
        ? await this.clinics.context(tx, p, c.clinicSessionId, c.targetId)
        : await this.target(tx, p, c.targetType, c.targetId);
      return {
        teamId: target.teamId,
        visibility: target.visibility,
        ...('space' in target ? { space: target.space } : {}),
        authorUserId: c.authorUserId,
        status: c.status,
        version: c.version,
      };
    }
    if (type === 'HOMEWORK_SUBMISSION') {
      if (!p) throw new BizException('NOT_FOUND');
      await this.access.access.feature(tx, 'learning');
      const { s, h } = await this.homework.submission(tx, p, id, write);
      return {
        authorUserId: s.userId,
        ...(h.scopeType === 'TEAM' ? { teamId: h.scopeId } : {}),
        visibility: 'TEAM',
        status: 'PUBLISHED',
        version: s.version,
      };
    }
    if (
      ['SHOW', 'WORK', 'ORG'].includes(type) &&
      (await this.community.targetExists(tx, type, id))
    ) {
      const row =
        type === 'SHOW'
          ? await tx.show.findUniqueOrThrow({ where: { id } })
          : type === 'WORK'
            ? await tx.work.findUniqueOrThrow({ where: { id } })
            : await tx.organization.findUniqueOrThrow({ where: { id } });
      return {
        authorUserId: null,
        teamId: 'teamId' in row ? (row.teamId ?? undefined) : undefined,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        version: row.version,
      };
    }
    if (type === 'USER') {
      const person = await tx.person.findFirst({
        where: {
          userId: id,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          deletedAt: null,
          mergedIntoId: null,
        },
      });
      if (person && (await this.access.access.personPublic(tx, person)))
        return { authorUserId: id, visibility: 'PUBLIC', status: 'PUBLISHED', version: 0 };
    }
    if (type === 'CARD') {
      await this.access.access.feature(tx, 'knowledge');
      const card = await tx.knowledgeCard.findUnique({ where: { id } });
      if (card && (await this.sources.cardSource(tx, card)))
        return {
          authorUserId: null,
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
          version: card.version,
        };
    }
    throw new BizException('NOT_FOUND');
  }
  private async teamMember(tx: GraphTx, p: Principal | undefined, teamId?: string) {
    if (!p || !teamId) return false;
    if (p.typ === 'admin' || (await this.access.access.teamAllowed(tx, p, teamId))) return true;
    const s = { scopeType: 'TEAM', scopeId: teamId, id: '', kind: 'TEAM' } as Space;
    return spaceMembership(tx, s, p.id);
  }
  private async commentAllowed(tx: GraphTx, p: Principal | undefined, c: Comment) {
    if (c.status !== 'PUBLISHED' && p?.typ !== 'admin' && c.authorUserId !== p?.id) return false;
    if (c.status === 'REMOVED') return p?.typ === 'admin';
    if (
      c.authorUserId &&
      !(await tx.user.count({ where: { id: c.authorUserId, status: 'ACTIVE' } }))
    )
      return false;
    if (c.clinicSessionId) {
      if (c.targetType !== 'WORK') return false;
      const submission = await tx.clinicSubmission.findUnique({
        where: { sessionId_workId: { sessionId: c.clinicSessionId, workId: c.targetId } },
        include: { session: true },
      });
      return !!submission && (await this.clinics.allowed(tx, p, submission));
    }
    const target = await this.target(tx, p, c.targetType, c.targetId);
    if (['HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION'].includes(c.targetType)) return !!p;
    if (p?.typ === 'admin' || c.authorUserId === p?.id) return true;
    if (c.visibility === 'PUBLIC') return target.visibility === 'PUBLIC';
    if (c.visibility === 'TEAM')
      return target.space
        ? !!p && (await spaceMembership(tx, target.space, p.id))
        : this.teamMember(tx, p, target.teamId);
    return false;
  }
  private async view(tx: GraphTx, p: Principal | undefined, c: Comment) {
    const mc =
      c.authorUserId === p?.id || p?.typ === 'admin'
        ? await tx.moderationCase.findFirst({
            where: { targetType: 'COMMENT', targetId: c.id, status: { not: 'SUPERSEDED' } },
            orderBy: { createdAt: 'desc' },
          })
        : null;
    const { matchingSide, ...raw } = c.personaSnapshot as Prisma.JsonObject;
    let anonymousBuyer = false;
    if (c.targetType === 'QUOTE' && p?.typ === 'user') {
      const { q, r, buyer } = await this.matching.quote(tx, p, c.targetId);
      anonymousBuyer =
        r.anonymous && q.status !== 'AWARDED' && !buyer && matchingSide !== 'PROVIDER';
    }

    return {
      ...schoolRecord(c),
      targetType: c.targetType,
      targetId: c.targetId,
      ...(c.parentId ? { parentId: c.parentId } : {}),
      body: c.body,
      ...(c.anchor ? { anchor: c.anchor } : {}),
      skillTags: c.skillTags,
      visibility: c.visibility,
      ...(c.clinicSessionId ? { clinicSessionId: c.clinicSessionId } : {}),
      authorUserId: anonymousBuyer ? null : c.authorUserId,
      personaSnapshot: anonymousBuyer
        ? {
            userId: 'ANONYMOUS',
            persona: 'BUYER',
            verificationStatus: 'VERIFIED',
            displayName: '匿名需求方',
            scopeRoles: [],
            capturedAt: c.createdAt.toISOString(),
          }
        : raw.userId
          ? raw
          : {
              userId: 'PLATFORM',
              persona: 'TEACHER',
              verificationStatus: 'VERIFIED',
              displayName: '平台老师',
              scopeRoles: [],
              capturedAt: c.createdAt.toISOString(),
            },
      status: c.status,
      ...(mc ? { moderationCaseId: mc.id } : {}),
    };
  }
  comments(p: Principal | undefined, q: CommunityCommentQueryDto) {
    return this.access.run(
      p,
      false,
      async (tx) => {
        if (!q.targetType || !q.targetId) throw new BizException('VALIDATION_FAILED');
        if (q.clinicSessionId) {
          if (q.targetType !== 'WORK') throw new BizException('VALIDATION_FAILED');
          await this.clinics.context(tx, p, q.clinicSessionId, q.targetId);
          const rows = await tx.comment.findMany({
            where: {
              targetType: 'WORK',
              targetId: q.targetId,
              clinicSessionId: q.clinicSessionId,
              ...(q.skillTag ? { skillTags: { array_contains: [q.skillTag] } } : {}),
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          });
          const visible: Comment[] = [];
          for (const row of rows) if (await this.commentAllowed(tx, p, row)) visible.push(row);
          return pageResult(
            await Promise.all(
              visible
                .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
                .map((row) => this.view(tx, p, row)),
            ),
            visible.length,
            q,
          );
        }
        const target = await this.target(tx, p, q.targetType, q.targetId);
        const canTeam =
          ['HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION'].includes(q.targetType) ||
          (target.space
            ? !!p && (await spaceMembership(tx, target.space, p.id))
            : await this.teamMember(tx, p, target.teamId));
        const where: Prisma.CommentWhereInput = {
          targetType: q.targetType,
          targetId: q.targetId,
          clinicSessionId: null,
          ...(p?.typ === 'admin'
            ? {}
            : {
                AND: [
                  {
                    OR: [
                      { status: 'PUBLISHED' },
                      ...(p ? [{ authorUserId: p.id, status: { not: 'REMOVED' } }] : []),
                    ],
                  },
                  {
                    OR: [
                      ...(target.visibility === 'PUBLIC' ? [{ visibility: 'PUBLIC' }] : []),
                      ...(canTeam
                        ? [
                            {
                              visibility: {
                                in: ['HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION'].includes(
                                  q.targetType,
                                )
                                  ? ['TEAM', 'PARTIES']
                                  : ['TEAM'],
                              },
                            },
                          ]
                        : []),
                      ...(p ? [{ authorUserId: p.id }] : []),
                    ],
                  },
                ],
              }),
        };
        const rows = await tx.comment.findMany({
          where,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
        const visible: Comment[] = [];
        for (const c of rows) if (await this.commentAllowed(tx, p, c)) visible.push(c);
        return pageResult(
          await Promise.all(visible.map((c) => this.view(tx, p, c))),
          await tx.comment.count({ where }),
          q,
        );
      },
      false,
      ['QUOTE', 'APPLICATION'].includes(q.targetType ?? '') ? 'matching' : 'community',
    );
  }
  async comment(
    p: Principal,
    input: CommunityCommentInputDto | CommunityCommentPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const feature =
      ['QUOTE', 'APPLICATION'].includes(input.targetType ?? '') ||
      (id &&
        ['QUOTE', 'APPLICATION'].includes(
          (await this.access.access.db.client.comment.findUnique({ where: { id } }))?.targetType ??
            '',
        ))
        ? 'matching'
        : 'community';
    return this.access.run(
      p,
      true,
      async (tx) => {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        const old = id ? await tx.comment.findUnique({ where: { id } }) : null;
        if (id && (!old || old.authorUserId !== p.id || !(await this.commentAllowed(tx, p, old))))
          throw new BizException('NOT_FOUND');
        if (old && old.version !== (input as CommunityCommentPatchDto).version)
          throw new BizException('VERSION_CONFLICT');
        if (old && !['PUBLISHED', 'PENDING_REVIEW'].includes(old.status))
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          old &&
          ['targetType', 'targetId', 'parentId', 'clinicSessionId'].some(
            (k) =>
              input[k as keyof typeof input] !== undefined &&
              input[k as keyof typeof input] !== old[k as keyof Comment],
          )
        )
          throw new BizException('VALIDATION_FAILED');
        const merged = { ...old, ...input } as CommunityCommentInputDto;
        const target: Target = merged.clinicSessionId
          ? await this.clinics.commentTarget(tx, p, merged)
          : await this.target(tx, p, merged.targetType, merged.targetId, true);
        if (target.space) await this.access.writeSpace(tx, p, target.space);
        else {
          await this.access.unsanctioned(tx, p.id);
          const choice = (await this.access.policies.forDomain(tx, 'community.publicPost', p.id))
            .value.choice;
          if (
            choice !== 'ON' &&
            !['HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION'].includes(merged.targetType) &&
            !merged.clinicSessionId
          )
            throw new BizException('POLICY_DENIED', 403, { key: 'community.publicPost' });
        }
        if (target.authorUserId)
          await this.access.replyTo(tx, p, target.authorUserId, target.space);
        if (merged.parentId) {
          const parent = await tx.comment.findUnique({ where: { id: merged.parentId } });
          if (
            !parent ||
            parent.targetType !== merged.targetType ||
            parent.targetId !== merged.targetId ||
            (parent.clinicSessionId ?? null) !== (merged.clinicSessionId ?? null) ||
            parent.status !== 'PUBLISHED' ||
            !(await this.commentAllowed(tx, p, parent)) ||
            parent.visibility !== merged.visibility
          )
            throw new BizException('NOT_FOUND');
          if (parent.authorUserId)
            await this.access.replyTo(tx, p, parent.authorUserId, target.space);
        }
        if (
          merged.clinicSessionId ||
          (merged.visibility === 'PARTIES' &&
            ['HOMEWORK_SUBMISSION', 'QUOTE', 'APPLICATION'].includes(merged.targetType))
        ) {
          /* Same parties as the original homework review. */
        } else if (
          merged.visibility === 'PUBLIC'
            ? target.visibility !== 'PUBLIC'
            : merged.visibility === 'TEAM'
              ? merged.targetType !== 'HOMEWORK_SUBMISSION' &&
                !(target.space
                  ? await spaceMembership(tx, target.space, p.id)
                  : await this.teamMember(tx, p, target.teamId))
              : true
        )
          throw new BizException('FORBIDDEN');
        communityAnchor(merged.anchor);
        const tags = [...new Set(merged.skillTags ?? [])];
        if (tags.length !== (await tx.skillNode.count({ where: { code: { in: tags } } })))
          throw new BizException('VALIDATION_FAILED');
        let snapshot = (await this.access.snapshot(tx, p)) as unknown as Prisma.InputJsonObject;
        if (merged.targetType === 'QUOTE') {
          const previous = old?.personaSnapshot as Prisma.JsonObject | undefined;
          const { buyer } = await this.matching.quote(tx, p, merged.targetId);
          snapshot = {
            ...snapshot,
            matchingSide: previous?.matchingSide ?? (buyer ? 'BUYER' : 'PROVIDER'),
          };
        }
        const data = {
          targetType: merged.targetType,
          targetId: merged.targetId,
          parentId: merged.parentId ?? null,
          body: communityText(merged.body),
          anchor: merged.anchor
            ? (merged.anchor as unknown as Prisma.InputJsonObject)
            : Prisma.DbNull,
          skillTags: tags,
          visibility: merged.visibility,
          clinicSessionId: merged.clinicSessionId ?? null,
          personaSnapshot: snapshot,
          status: 'PENDING_REVIEW',
        };
        let row = old
          ? await tx.comment.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
          : await tx.comment.create({ data: { ...data, id: ulid(), authorUserId: p.id } });
        await this.moderation.prepare(tx, commentSubject(row, target.space?.id), actor);
        row = await tx.comment.findUniqueOrThrow({ where: { id: row.id } });
        await recordActivity(tx, {
          type: 'comment_created',
          userId: p.id,
          targetType: 'COMMENT',
          targetId: row.id,
          dedupeKey: row.id,
        });
        await this.access.access.log(
          tx,
          p,
          actor,
          'community.comment_save',
          'comments',
          row.id,
          old ? { version: old.version } : null,
          { version: row.version, status: row.status },
        );
        return this.view(tx, p, row);
      },
      false,
      feature,
    );
  }
  async removeComment(p: Principal, id: string, actor: AuditActor) {
    const feature = ['QUOTE', 'APPLICATION'].includes(
      (await this.access.access.db.client.comment.findUnique({ where: { id } }))?.targetType ?? '',
    )
      ? 'matching'
      : 'community';
    return this.access.run(
      p,
      true,
      async (tx) => {
        const row = await tx.comment.findUnique({ where: { id } });
        if (
          !row ||
          p.typ !== 'user' ||
          row.authorUserId !== p.id ||
          !(await this.commentAllowed(tx, p, row))
        )
          throw new BizException('NOT_FOUND');
        await this.moderation.discardPending(tx, commentSubject(row), actor);
        await this.moderation.setStatus(tx, commentSubject(row), 'REMOVED');
        await this.access.access.log(
          tx,
          p,
          actor,
          'community.comment_remove',
          'comments',
          id,
          { status: row.status },
          { status: 'REMOVED' },
        );
        return { ok: true };
      },
      false,
      feature,
    );
  }
  react(p: Principal, input: ReactionInputDto, remove: boolean, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const target = await this.target(tx, p, input.targetType, input.targetId, !remove);
      if (!remove) {
        await this.access.unsanctioned(tx, p.id, target.space?.id);
        if (target.authorUserId === p.id) throw new BizException('FORBIDDEN');
        if (input.kind === 'EXPERT_ENDORSE' && !(await certifiedCommunityUser(tx, p.id, true)))
          throw new BizException('FORBIDDEN');
      }
      const key = { ...input, userId: p.id };
      const old = await tx.reaction.findUnique({ where: { targetType_targetId_userId_kind: key } });
      let row = old;
      if (remove && old) {
        await tx.reaction.delete({ where: { id: old.id } });
        await tx.contributionLedger.deleteMany({ where: { refType: 'REACTION', refId: old.id } });
      } else if (!remove && !old) {
        row = await tx.reaction.create({ data: { ...key, id: ulid() } });
        if (target.authorUserId && input.kind !== 'LIKE') {
          const config = await this.access.config(tx);
          await this.moderation.contribution(
            tx,
            target.authorUserId,
            input.kind === 'USEFUL' ? 'USEFUL_RECEIVED' : 'EXPERT_ENDORSED',
            input.kind === 'USEFUL' ? config.usefulPoints : config.expertPoints,
            'REACTION',
            row.id,
          );
        }
        if (input.kind === 'USEFUL')
          await recordActivity(tx, {
            type: 'useful_given',
            userId: p.id,
            targetType: input.targetType,
            targetId: input.targetId,
            dedupeKey: row.id,
          });
      }
      const count = await tx.reaction.count({
        where: { targetType: input.targetType, targetId: input.targetId, kind: input.kind },
      });
      if (input.targetType === 'POST') {
        if (input.kind === 'USEFUL')
          await tx.communityPost.update({
            where: { id: input.targetId },
            data: { usefulCount: count },
          });
        if (input.kind === 'EXPERT_ENDORSE') {
          const endorsement = await tx.reaction.findFirst({
            where: { targetType: 'POST', targetId: input.targetId, kind: input.kind },
            orderBy: { createdAt: 'asc' },
          });
          await tx.communityPost.update({
            where: { id: input.targetId },
            data: {
              expertCheckedBy: endorsement?.userId ?? null,
              expertCheckedAt: endorsement?.createdAt ?? null,
            },
          });
        }
      }
      if ((!remove && !old) || (remove && old))
        await this.access.access.log(
          tx,
          p,
          actor,
          'community.reaction',
          'community_reactions',
          row?.id ?? input.targetId,
          null,
          { kind: input.kind, active: !remove },
        );
      return {
        targetType: input.targetType,
        targetId: input.targetId,
        kind: input.kind,
        count,
        active: !remove,
      };
    });
  }
  async report(p: Principal, input: CommunityReportInputDto, actor: AuditActor) {
    const feature =
      ['REVIEW', 'REVIEW_REPLY', 'OPPORTUNITY'].includes(input.targetType) ||
      (input.targetType === 'COMMENT' &&
        ['QUOTE', 'APPLICATION'].includes(
          (await this.access.access.db.client.comment.findUnique({ where: { id: input.targetId } }))
            ?.targetType ?? '',
        ))
        ? 'matching'
        : 'community';
    return this.access.run(
      p,
      true,
      async (tx) => {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        const key = {
          targetType: input.targetType,
          targetId: input.targetId,
          reporterUserId: p.id,
        };
        const old = await tx.communityReport.findUnique({
          where: { targetType_targetId_reporterUserId: key },
        });
        if (old) return this.moderation.reportView(old);
        const target = await this.target(tx, p, input.targetType, input.targetId, true);
        if (target.authorUserId === p.id) throw new BizException('FORBIDDEN');
        await this.access.unsanctioned(tx, p.id, target.space?.id);
        const existing = await tx.moderationCase.findFirst({
          where: { targetType: input.targetType, targetId: input.targetId, status: 'OPEN' },
        });
        const subject = await this.moderation.subject(tx, input.targetType, input.targetId);
        const c = existing ?? (await this.moderation.open(tx, subject, 'REPORT', true, actor));
        if (existing) await advanceModerationDependents(tx, [c.id]);
        const qualified =
          ((await tx.trustLevel.findUnique({ where: { userId: p.id } }))?.level ?? 0) >= 2;
        const row = await tx.communityReport.create({
          data: {
            ...key,
            id: ulid(),
            reason: communityText(input.reason, 200),
            detail: input.detail ? communityText(input.detail) : null,
            caseId: c.id,
            qualified,
          },
        });
        const threshold = (
          await this.access.policies.forDomain(tx, 'moderation.autoHideReports', p.id)
        ).value.number!;
        const rule = await tx.automationRule.findUnique({
          where: { key: 'moderation.autoHideReports' },
        });
        const autoHide =
          rule?.enabled === true &&
          subject.status === 'PUBLISHED' &&
          (await tx.communityReport.count({
            where: { caseId: c.id, qualified: true, OR: [{ valid: null }, { valid: true }] },
          })) >= threshold;
        if (existing || autoHide) {
          const hidden = autoHide
            ? {
                targetVersion: await this.moderation.setStatus(tx, subject, 'HIDDEN'),
                requiresHuman: true,
              }
            : {};
          await tx.moderationCase.update({
            where: { id: c.id },
            data: { ...hidden, version: { increment: 1 } },
          });
        }
        await recordActivity(tx, {
          type: 'report_created',
          userId: p.id,
          targetType: input.targetType,
          targetId: input.targetId,
          dedupeKey: row.id,
        });
        await this.access.access.log(
          tx,
          p,
          actor,
          'community.report',
          'community_reports',
          row.id,
          null,
          { caseId: c.id },
        );
        return this.moderation.reportView(row);
      },
      false,
      feature,
    );
  }
}
