import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { resumeSources } from './resume-sources';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { requestLocale, resolveText } from '../../common/i18n';
import { Opportunity, OpportunityApplication, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';
import { MatchingAccess } from './matching-access';
import { CommunityModeration, opportunitySubject } from './moderation';
import { policyMinor } from './policies';
import { activeRoles } from './identity';
import { recordActivity } from './activity-facts';
import { schoolRecord, schoolNotice, schoolName, memberDisplayName } from './school-access';
import { PlanDecisionDto } from './shared.dto';
import {
  OpportunityQueryDto,
  OpportunityResumeInputDto,
  OpportunityInputDto,
  OpportunityPatchDto,
  OpportunityApplicationInputDto,
  ApplicationPatchDto,
} from './matching.dto';
import {
  applicationTransition,
  applicationView,
  educationalOpportunity,
  equipmentOpportunity,
  minorOpportunity,
  opportunityDates,
  opportunityTeams,
  validOpportunityConsent,
} from './opportunity-rules';
import { ResumeItemDto } from './graph.dto';

export const opportunityView = (o: Opportunity) => ({
  ...schoolRecord(o),
  posterType: o.posterType,
  posterId: o.posterId,
  type: o.type,
  title: o.title,
  description: o.description,
  requirements: o.requirements,
  regionCode: o.regionCode,
  startsAt: o.startsAt.toISOString(),
  endsAt: o.endsAt.toISOString(),
  deadline: o.deadline.toISOString(),
  ...(o.compensation ? { compensation: o.compensation } : {}),
  acceptsMinors: o.acceptsMinors,
  needsGuardianConsent: o.needsGuardianConsent,
  commercial: !educationalOpportunity(o.type),
  status: o.status === 'OPEN' && o.deadline <= new Date() ? 'EXPIRED' : o.status,
});
@Injectable()
export class Opportunities implements OnApplicationBootstrap {
  constructor(
    readonly access: MatchingAccess,
    private readonly moderation: CommunityModeration,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
  ) {
    jobs.register('opportunities.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('opportunities.expire', 300000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.graph.run(p, fn, 'ecosystem_matching', write, 'matching');
  }
  async owner(
    tx: GraphTx,
    p: Principal,
    o: Pick<Opportunity, 'posterType' | 'posterId'>,
    publish = false,
  ) {
    if (p.typ === 'admin') return;
    await this.access.adult(tx, p);
    if (
      !['TEAM', 'ORG'].includes(o.posterType) ||
      !(await this.access.owns(tx, p, o.posterType, o.posterId))
    )
      throw new BizException('FORBIDDEN');
    if (publish && o.posterType === 'ORG') {
      await this.access.graph.feature(tx, 'organizations');
      const org = await tx.organization.findUniqueOrThrow({ where: { id: o.posterId } });
      if (
        org.status !== 'PUBLISHED' ||
        org.claimStatus !== 'CLAIMED' ||
        !(await this.access.billing.entitlement(tx, org.id)).publishOpportunities
      )
        throw new BizException('MEMBERSHIP_REQUIRED', 403);
    }
  }
  async managedWhere(tx: GraphTx, p: Principal): Promise<Prisma.OpportunityWhereInput> {
    if (p.typ === 'admin') return {};
    await this.access.adult(tx, p);
    const roles = await tx.scopeRole.findMany({ where: { ...activeRoles(), userId: p.id } });
    const schools = await tx.school.findMany({
      where: {
        id: {
          in: roles
            .filter((r) => r.scopeType === 'SCHOOL' && r.role === 'SCHOOL_ADMIN')
            .map((r) => r.scopeId),
        },
        status: 'ACTIVE',
        mergedIntoId: null,
      },
      select: { id: true },
    });
    const teams = await tx.team.findMany({
      where: {
        deletedAt: null,
        mergedIntoId: null,
        OR: [
          {
            id: {
              in: roles
                .filter(
                  (r) => r.scopeType === 'TEAM' && ['TEAM_ADMIN', 'TEAM_COACH'].includes(r.role),
                )
                .map((r) => r.scopeId),
            },
          },
          { schoolId: { in: schools.map((r) => r.id) } },
        ],
      },
      select: { id: true },
    });
    const members = await tx.orgMember.findMany({
      where: { userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
    });
    const orgs = await tx.organization.findMany({
      where: {
        deletedAt: null,
        mergedIntoId: null,
        id: {
          in: [
            ...members.map((r) => r.orgId),
            ...roles
              .filter((r) => r.scopeType === 'ORG' && r.role === 'ORG_ADMIN')
              .map((r) => r.scopeId),
          ],
        },
      },
      select: { id: true },
    });
    return {
      OR: [
        { posterType: 'TEAM', posterId: { in: teams.map((r) => r.id) } },
        { posterType: 'ORG', posterId: { in: orgs.map((r) => r.id) } },
      ],
    };
  }
  async publicWhere(tx: GraphTx, p?: Principal): Promise<Prisma.OpportunityWhereInput> {
    const base = { status: 'OPEN', deadline: { gt: new Date() } };
    if (!p) return { ...base, type: { in: ['BAND_RECRUIT', 'AUDITION_CAMP'] } };
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    return policyMinor(user)
      ? {
          ...base,
          type: { in: ['BAND_RECRUIT', 'AUDITION_CAMP'] },
          acceptsMinors: true,
          posterType: 'TEAM',
          posterId: { in: await opportunityTeams(tx, p.id) },
        }
      : base;
  }
  private async view(tx: GraphTx, row: Opportunity, lang?: string) {
    const locales = await tx.locale.findMany();
    lang = requestLocale(locales, lang);
    let poster: { type: string; slug: string; name: string } | null = null;
    if (row.posterType === 'ALLIANCE' && row.posterId === 'PLATFORM') {
      const site = await tx.siteSetting.findUnique({ where: { key: 'site.basic' } });
      const name = resolveText(
        (site?.value as { name?: unknown } | null)?.name,
        lang,
        locales,
      ).value;
      if (name) poster = { type: 'ALLIANCE', slug: 'about', name };
    } else if (row.posterType === 'TEAM' || row.posterType === 'ORG') {
      const enabled = (
        await tx.featureFlag.findUnique({
          where: { key: row.posterType === 'TEAM' ? 'graph' : 'organizations' },
        })
      )?.enabled;
      const where = {
        id: row.posterId,
        status: 'PUBLISHED',
        deletedAt: null,
        mergedIntoId: null,
      } as const;
      const source = enabled
        ? row.posterType === 'TEAM'
          ? await tx.team.findFirst({ where, select: { slug: true, name: true } })
          : await tx.organization.findFirst({ where, select: { slug: true, name: true } })
        : null;
      if (source)
        poster = {
          type: row.posterType,
          slug: source.slug,
          name: resolveText(source.name, lang, locales).value,
        };
    }
    return { ...opportunityView(row), poster };
  }
  list(p: Principal | undefined, q: OpportunityQueryDto, managed = false) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.graph.feature(tx, 'matching');
      const where: Prisma.OpportunityWhereInput = {
        AND: [
          p?.typ === 'admin'
            ? {}
            : managed && p
              ? await this.managedWhere(tx, p)
              : await this.publicWhere(tx, p),
          {
            ...(q.posterType ? { posterType: q.posterType } : {}),
            ...(q.posterId ? { posterId: q.posterId } : {}),
            ...(q.type ? { type: q.type } : {}),
            ...(q.status ? { status: q.status } : {}),
            ...(q.q ? { title: { contains: q.q } } : {}),
          },
        ],
      };
      const rows = await tx.opportunity.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(
        await Promise.all(rows.map((r) => this.view(tx, r, q.lang))),
        await tx.opportunity.count({ where }),
        q,
      );
    };
    return p ? this.run(p, false, read) : this.access.graph.db.client.$transaction(read);
  }
  async row(tx: GraphTx, p: Principal | undefined, id: string) {
    const o = await tx.opportunity.findUnique({ where: { id } });
    if (!o) throw new BizException('NOT_FOUND');
    if (p?.typ === 'admin') return o;
    if (
      p &&
      !policyMinor(await tx.user.findUniqueOrThrow({ where: { id: p.id } })) &&
      (await this.access.owns(tx, p, o.posterType, o.posterId))
    )
      return o;
    if (!(await tx.opportunity.count({ where: { id, ...(await this.publicWhere(tx, p)) } })))
      throw new BizException('NOT_FOUND');
    return o;
  }
  get(p: Principal | undefined, id: string, lang?: string) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.graph.feature(tx, 'matching');
      return this.view(tx, await this.row(tx, p, id), lang);
    };
    return p ? this.run(p, false, read) : this.access.graph.db.client.$transaction(read);
  }
  save(
    p: Principal,
    input: OpportunityInputDto | OpportunityPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await tx.opportunity.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old) {
        await this.owner(tx, p, old, true);
        if (old.version !== (input as OpportunityPatchDto).version)
          throw new BizException('VERSION_CONFLICT');
        if (!['OPEN', 'PENDING_REVIEW'].includes(old.status))
          throw new BizException('INVALID_STATE_TRANSITION');
      }
      const v = { ...old, ...input } as OpportunityInputDto;
      if (
        old &&
        old.type !== v.type &&
        (await tx.opportunityApplication.count({ where: { opportunityId: old.id } }))
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'OPPORTUNITY_TYPE_HAS_APPLICATIONS',
        });
      if (old && (old.posterType !== v.posterType || old.posterId !== v.posterId))
        throw new BizException('VALIDATION_FAILED');
      if (v.posterType === 'ALLIANCE' && (p.typ !== 'admin' || v.posterId !== 'PLATFORM'))
        throw new BizException('FORBIDDEN');
      await this.owner(tx, p, v, true);
      if (v.posterType === 'TEAM') {
        const team = await this.access.graph.team(tx, v.posterId);
        if (team.mergedIntoId) throw new BizException('NOT_FOUND');
        if (team.status !== 'PUBLISHED')
          throw new BizException('POLICY_DENIED', 403, { reason: 'TEAM_NOT_PUBLISHED' });
      }
      if (
        v.posterType === 'ORG' &&
        !(await tx.organization.count({
          where: { id: v.posterId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        }))
      )
        throw new BizException('NOT_FOUND');
      if (
        v.acceptsMinors &&
        (!educationalOpportunity(v.type) || v.posterType !== 'TEAM' || !v.needsGuardianConsent)
      )
        throw new BizException('POLICY_DENIED', 403, { reason: 'MINOR_OPPORTUNITY_RESTRICTED' });
      const startsAt = new Date(v.startsAt),
        endsAt = new Date(v.endsAt),
        deadline = new Date(v.deadline);
      opportunityDates(startsAt, endsAt, deadline);
      if (
        v.regionCode.length > 32 ||
        !(await tx.region.count({ where: { code: v.regionCode, enabled: true } }))
      )
        throw new BizException('VALIDATION_FAILED');
      if (!v.description.trim() || !v.requirements.trim())
        throw new BizException('VALIDATION_FAILED');
      const data = {
        posterType: v.posterType,
        posterId: v.posterId,
        type: v.type,
        title: schoolName(v.title),
        description: v.description.trim(),
        requirements: v.requirements.trim(),
        regionCode: v.regionCode,
        startsAt,
        endsAt,
        deadline,
        compensation: v.compensation?.trim() || null,
        acceptsMinors: v.acceptsMinors,
        needsGuardianConsent: v.needsGuardianConsent,
        status: 'PENDING_REVIEW',
      };
      const row = old
        ? await tx.opportunity.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.opportunity.create({
            data: { ...data, id: ulid(), createdBy: p.typ === 'user' ? p.id : null },
          });
      const choice = (
        await this.access.policies.forScope(tx, 'opportunity.preReview', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.choice;
      await this.moderation.open(
        tx,
        opportunitySubject(row),
        'OPPORTUNITY',
        !educationalOpportunity(row.type) || choice === 'ALL',
        actor,
      );
      await this.access.graph.log(
        tx,
        p,
        actor,
        'opportunity.save',
        'opportunities',
        row.id,
        old,
        row,
      );
      return opportunityView(row);
    });
  }
  close(p: Principal, id: string, version: number, reason: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const o = await tx.opportunity.findUnique({ where: { id } });
      if (!o) throw new BizException('NOT_FOUND');
      await this.owner(tx, p, o);
      if (o.version !== version) throw new BizException('VERSION_CONFLICT');
      if (!['OPEN', 'PENDING_REVIEW'].includes(o.status) || !reason.trim())
        throw new BizException('INVALID_STATE_TRANSITION');
      await this.moderation.discardPending(tx, opportunitySubject(o), actor);
      const row = await tx.opportunity.update({
        where: { id },
        data: { status: 'CLOSED', version: { increment: 1 } },
      });
      await this.access.graph.log(tx, p, actor, 'opportunity.close', 'opportunities', id, o, {
        ...row,
        reason,
      });
      return opportunityView(row);
    });
  }
  review(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const o = await tx.opportunity.findUnique({ where: { id } });
      if (!o) throw new BizException('NOT_FOUND');
      if (o.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const c = await tx.moderationCase.findFirst({
        where: { targetType: 'OPPORTUNITY', targetId: id, status: 'OPEN' },
      });
      if (!c) throw new BizException('INVALID_STATE_TRANSITION');
      await this.moderation.decideTx(
        tx,
        c.id,
        {
          version: c.version,
          decision: input.decision === 'APPROVE' ? 'APPROVE' : 'HIDE',
          reason: input.reason || '机会审核',
        },
        actor,
      );
      return opportunityView(await tx.opportunity.findUniqueOrThrow({ where: { id } }));
    });
  }
  async snapshot(tx: GraphTx, userId: string): Promise<ResumeItemDto[]> {
    const resume = await resumeSources(tx, userId, this.access.graph, this.access.policies);
    return resume.items
      .filter((i) => i.visibility !== 'PRIVATE')
      .map((i) => ({
        id: i.id,
        kind: i.kind,
        title: i.title,
        year: i.year,
        subjectId: i.subjectId,
      }));
  }
  private async applicationViews(tx: GraphTx, rows: OpportunityApplication[]) {
    if (!rows.length) return [];
    const userIds = [...new Set(rows.map((a) => a.applicantUserId))];
    const [users, personas] = await Promise.all([
      tx.user.findMany({
        where: { id: { in: userIds }, status: 'ACTIVE' },
        select: { id: true, nickname: true, birthDate: true, isMinor: true },
      }),
      tx.userPersona.findMany({
        where: { userId: { in: userIds }, primary: true, status: { not: 'REVOKED' } },
        orderBy: { id: 'asc' },
      }),
    ]);
    const proofs = await tx.verification.findMany({
      where: {
        id: {
          in: personas.flatMap((p) =>
            p.status === 'VERIFIED' && p.verificationId ? [p.verificationId] : [],
          ),
        },
        status: 'APPROVED',
        OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
      },
      select: { id: true, applicantId: true },
    });
    return rows.map((a) => {
      const user = users.find((u) => u.id === a.applicantUserId);
      const persona = user && personas.find((p) => p.userId === user.id);
      return {
        ...applicationView(a),
        applicant: {
          displayName: user ? memberDisplayName(user) : '已停用用户',
          persona: persona?.persona ?? 'ENTHUSIAST',
          verified:
            !!persona &&
            persona.status === 'VERIFIED' &&
            proofs.some((p) => p.id === persona.verificationId && p.applicantId === user!.id),
        },
      };
    });
  }
  apply(p: Principal, id: string, input: OpportunityApplicationInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const o = await this.row(tx, p, id),
        user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
      if (o.status !== 'OPEN' || o.deadline <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      if (await this.access.owns(tx, p, o.posterType, o.posterId))
        throw new BizException('FORBIDDEN');
      const applyPolicy = (await this.access.policies.forDomain(tx, 'opportunity.apply', p.id))
        .value.choice;
      if (applyPolicy === 'OFF' || (!policyMinor(user) && applyPolicy !== 'ALL'))
        throw new BizException('POLICY_DENIED', 403, { key: 'opportunity.apply' });
      if (policyMinor(user)) {
        await minorOpportunity(tx, p.id, o);
        await validOpportunityConsent(tx, p.id, o.id, o.version, input.guardianConsentId, true);
      } else if (input.guardianConsentId) throw new BizException('VALIDATION_FAILED');
      if (
        await tx.opportunityApplication.count({
          where: { opportunityId: id, applicantUserId: p.id },
        })
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        input.attachments.length > 20 ||
        new Set(input.attachments).size !== input.attachments.length
      )
        throw new BizException('VALIDATION_FAILED');
      for (const f of input.attachments)
        await this.files.reference(tx, p, f, ['OPPORTUNITY_ATTACHMENT']);
      const row = await tx.opportunityApplication.create({
        data: {
          id: ulid(),
          opportunityId: id,
          opportunityVersion: o.version,
          applicantUserId: p.id,
          resumeSnapshot: (equipmentOpportunity(o.type)
            ? []
            : await this.snapshot(tx, p.id)) as unknown as Prisma.InputJsonValue,
          message: input.message.trim(),
          attachments: input.attachments,
          guardianConsentId: input.guardianConsentId,
        },
      });
      await recordActivity(tx, {
        type: 'application_submitted',
        userId: p.id,
        targetType: 'APPLICATION',
        targetId: row.id,
        dedupeKey: row.id,
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'opportunity.apply',
        'opportunity_applications',
        row.id,
        null,
        { opportunityId: id, status: row.status },
      );
      return (await this.applicationViews(tx, [row]))[0];
    });
  }
  async application(tx: GraphTx, p: Principal, id: string, write = false) {
    const a = await tx.opportunityApplication.findUnique({ where: { id } });
    if (!a) throw new BizException('NOT_FOUND');
    const o = await tx.opportunity.findUniqueOrThrow({ where: { id: a.opportunityId } });
    if (p.typ !== 'admin' && p.id !== a.applicantUserId) {
      await this.owner(tx, p, o);
      if (a.status === 'WITHDRAWN') throw new BizException('NOT_FOUND');
      const child = await tx.user.findUniqueOrThrow({ where: { id: a.applicantUserId } });
      if (policyMinor(child) || a.guardianConsentId) {
        await minorOpportunity(tx, a.applicantUserId, o);
        await validOpportunityConsent(
          tx,
          a.applicantUserId,
          o.id,
          a.opportunityVersion,
          a.guardianConsentId,
        );
      }
    }
    if (write && (o.status === 'REMOVED' || ['DECLINED', 'WITHDRAWN'].includes(a.status)))
      throw new BizException('INVALID_STATE_TRANSITION');
    return { a, o };
  }
  applications(p: Principal, q: OpportunityQueryDto, opportunityId?: string) {
    return this.run(p, false, async (tx) => {
      if (opportunityId) {
        const o = await tx.opportunity.findUnique({ where: { id: opportunityId } });
        if (!o) throw new BizException('NOT_FOUND');
        await this.owner(tx, p, o);
      }
      const where = {
        ...(opportunityId ? { opportunityId } : p.typ === 'admin' ? {} : { applicantUserId: p.id }),
        ...(q.status ? { status: q.status } : {}),
      };
      const rows = await tx.opportunityApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const allowed: OpportunityApplication[] = [];
      for (const a of rows) {
        try {
          await this.application(tx, p, a.id);
          allowed.push(a);
        } catch (e) {
          if (!(e instanceof BizException)) throw e;
        }
      }
      return pageResult(
        await this.applicationViews(
          tx,
          allowed.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
        ),
        allowed.length,
        q,
      );
    });
  }
  getApplication(p: Principal, id: string) {
    return this.run(
      p,
      false,
      async (tx) => (await this.applicationViews(tx, [(await this.application(tx, p, id)).a]))[0],
    );
  }
  changeApplication(p: Principal, id: string, input: ApplicationPatchDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { a, o } = await this.application(tx, p, id);
      if (a.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (input.action === 'WITHDRAW') {
        if (p.typ !== 'user' || p.id !== a.applicantUserId) throw new BizException('FORBIDDEN');
      } else {
        if (p.typ === 'user' && p.id === a.applicantUserId) throw new BizException('FORBIDDEN');
        await this.owner(tx, p, o);
        if (o.status === 'REMOVED' || (input.action === 'ACCEPT' && o.endsAt <= new Date()))
          throw new BizException('INVALID_STATE_TRANSITION');
      }
      if (input.action !== 'WITHDRAW' && a.guardianConsentId)
        await validOpportunityConsent(
          tx,
          a.applicantUserId,
          o.id,
          a.opportunityVersion,
          a.guardianConsentId,
        );
      const status = applicationTransition(a.status, input.action);
      const row = await tx.opportunityApplication.update({
        where: { id },
        data: {
          status,
          reason: input.reason?.trim() || null,
          ...(status === 'WITHDRAWN'
            ? { resumeConfirmedAt: null, resumeVisibility: 'PRIVATE' }
            : {}),
          version: { increment: 1 },
        },
      });
      if (['ACCEPTED', 'DECLINED', 'SHORTLISTED'].includes(status))
        await schoolNotice(
          tx,
          a.applicantUserId,
          'application_result',
          '机会投递进度已更新',
          status === 'ACCEPTED'
            ? equipmentOpportunity(o.type)
              ? '对方已接受联系，请在详情协商验收、交付和付款安排。'
              : '你已被录用，请在投递详情确认是否加入履历。'
            : '请登录查看投递处理结果。',
          '/learn/opportunities?tab=applied',
        );
      if (status === 'ACCEPTED')
        await recordActivity(tx, {
          type: 'application_accepted',
          userId: a.applicantUserId,
          targetType: 'APPLICATION',
          targetId: id,
          dedupeKey: id,
        });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'opportunity.application_' + input.action.toLowerCase(),
        'opportunity_applications',
        id,
        { status: a.status },
        { status },
      );
      return (await this.applicationViews(tx, [row]))[0];
    });
  }
  confirmResume(p: Principal, id: string, input: OpportunityResumeInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { a, o } = await this.application(tx, p, id);
      if (p.typ !== 'user' || a.applicantUserId !== p.id) throw new BizException('FORBIDDEN');
      if (a.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (a.status !== 'ACCEPTED' || o.status === 'REMOVED' || equipmentOpportunity(o.type))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (a.guardianConsentId)
        await validOpportunityConsent(tx, p.id, o.id, a.opportunityVersion, a.guardianConsentId);
      const max =
        (await this.access.policies.forDomain(tx, 'resume.visibility', p.id)).value.choice ??
        'PRIVATE';
      if (
        ['PRIVATE', 'TEAM', 'PUBLIC'].indexOf(input.visibility) >
        ['PRIVATE', 'TEAM', 'PUBLIC'].indexOf(max)
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'resume.visibility' });
      const row = await tx.opportunityApplication.update({
        where: { id },
        data: {
          resumeVisibility: input.visibility,
          resumeConfirmedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'opportunity.resume_confirmed',
        'opportunity_applications',
        id,
        { visibility: a.resumeVisibility },
        { visibility: input.visibility },
      );
      return (await this.applicationViews(tx, [row]))[0];
    });
  }
  async context(tx: GraphTx, p: Principal | undefined, id: string, write = false) {
    if (!p) throw new BizException('NOT_FOUND');
    const { a, o } = await this.application(tx, p, id, write);
    if (write && a.guardianConsentId)
      await validOpportunityConsent(
        tx,
        a.applicantUserId,
        o.id,
        a.opportunityVersion,
        a.guardianConsentId,
      );
    return {
      authorUserId: a.applicantUserId,
      ...(o.posterType === 'TEAM' ? { teamId: o.posterId } : {}),
      visibility: 'PARTIES',
      version: a.version,
      status: 'PUBLISHED',
    };
  }
  file(p: Principal, id: string, fileId: string) {
    return this.run(p, false, async (tx) => {
      const { a } = await this.application(tx, p, id);
      if (!(a.attachments as string[]).includes(fileId)) throw new BizException('NOT_FOUND');
      const f = await tx.file.findFirst({
        where: {
          id: fileId,
          purpose: 'OPPORTUNITY_ATTACHMENT',
          bucket: 'PRIVATE',
          status: 'READY',
        },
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
      const rows = await tx.opportunity.findMany({
        where: { status: { in: ['OPEN', 'PENDING_REVIEW'] }, deadline: { lte: now } },
      });
      for (const o of rows)
        await this.moderation.discardPending(tx, opportunitySubject(o), {
          adminId: '',
          ip: 'system',
          ua: 'opportunities.expire',
        });
      return tx.opportunity.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { status: 'EXPIRED', version: { increment: 1 } },
      });
    });
  }
}
