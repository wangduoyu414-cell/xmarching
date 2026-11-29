import { BizException } from '../../common/errors/biz.exception';
import { Opportunity, OpportunityApplication } from '../../generated/prisma/client';
import { GraphTx } from './graph-access';
import { currentMemberWhere } from './activity-facts';
import { policyMinor } from './policies';
import { ResumeItemDto } from './graph.dto';

export const equipmentOpportunity = (type: string) =>
  ['USED_EQUIPMENT', 'RENTAL_EQUIPMENT'].includes(type);
export const educationalOpportunity = (type: string) =>
  ['BAND_RECRUIT', 'AUDITION_CAMP'].includes(type);
export function opportunityDates(startsAt: Date, endsAt: Date, deadline: Date, now = new Date()) {
  if (
    ![startsAt, endsAt, deadline].every((d) => Number.isFinite(+d)) ||
    startsAt > endsAt ||
    deadline > startsAt ||
    deadline <= now
  )
    throw new BizException('VALIDATION_FAILED');
}
export function applicationTransition(status: string, action: string) {
  const transitions: Record<string, string[]> = {
    VIEW: ['SUBMITTED'],
    SHORTLIST: ['SUBMITTED', 'VIEWED'],
    ACCEPT: ['SUBMITTED', 'VIEWED', 'SHORTLISTED'],
    DECLINE: ['SUBMITTED', 'VIEWED', 'SHORTLISTED'],
    WITHDRAW: ['SUBMITTED', 'VIEWED', 'SHORTLISTED', 'ACCEPTED'],
  };
  if (!transitions[action]?.includes(status)) throw new BizException('INVALID_STATE_TRANSITION');
  return (
    {
      VIEW: 'VIEWED',
      SHORTLIST: 'SHORTLISTED',
      ACCEPT: 'ACCEPTED',
      DECLINE: 'DECLINED',
      WITHDRAW: 'WITHDRAWN',
    } as Record<string, string>
  )[action];
}
export async function opportunityTeams(tx: GraphTx, userId: string) {
  const [members, affiliations] = await Promise.all([
    tx.teamMember.findMany({ where: currentMemberWhere(userId), select: { teamId: true } }),
    tx.schoolAffiliation.findMany({
      where: { userId, status: 'APPROVED' },
      select: { schoolId: true },
    }),
  ]);
  const schools = await tx.school.findMany({
    where: {
      id: { in: affiliations.map((r) => r.schoolId) },
      status: 'ACTIVE',
      mergedIntoId: null,
    },
    select: { id: true },
  });
  return (
    await tx.team.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        mergedIntoId: null,
        OR: [
          { id: { in: members.map((r) => r.teamId) } },
          { schoolId: { in: schools.map((r) => r.id) } },
        ],
      },
      select: { id: true },
    })
  ).map((r) => r.id);
}
export async function minorOpportunity(tx: GraphTx, userId: string, o: Opportunity) {
  if (
    !educationalOpportunity(o.type) ||
    !o.acceptsMinors ||
    o.posterType !== 'TEAM' ||
    !(await opportunityTeams(tx, userId)).includes(o.posterId)
  )
    throw new BizException('NOT_FOUND');
}
export async function opportunityConsentTarget(
  tx: GraphTx,
  childId: string,
  id?: string,
  version?: number,
) {
  if (!(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled)
    throw new BizException('FEATURE_DISABLED');
  const o = id ? await tx.opportunity.findUnique({ where: { id } }) : null;
  if (!o || o.status !== 'OPEN' || o.deadline <= new Date()) throw new BizException('NOT_FOUND');
  if (o.version !== version) throw new BizException('VERSION_CONFLICT');
  await minorOpportunity(tx, childId, o);
  return o;
}
export async function validOpportunityConsent(
  tx: GraphTx,
  userId: string,
  opportunityId: string,
  version: number,
  id: string | null | undefined,
  submitting = false,
) {
  if (!id) throw new BizException('GUARDIAN_CONSENT_REQUIRED', 403);
  const c = await tx.guardianRequest.findUnique({ where: { id } });
  if (
    !c ||
    c.kind !== 'OPPORTUNITY' ||
    c.childUserId !== userId ||
    c.targetId !== opportunityId ||
    c.targetVersion !== version ||
    c.status !== 'APPROVED' ||
    (submitting && c.expiresAt <= new Date())
  )
    throw new BizException('GUARDIAN_CONSENT_REQUIRED', 403);
  const [b, g] = await Promise.all([
    tx.guardianBinding.findUnique({ where: { id: c.bindingId } }),
    tx.user.findUnique({ where: { id: c.guardianUserId } }),
  ]);
  if (
    !b ||
    b.status !== 'APPROVED' ||
    b.childUserId !== userId ||
    b.guardianUserId !== c.guardianUserId ||
    !g ||
    g.status !== 'ACTIVE' ||
    policyMinor(g)
  )
    throw new BizException('GUARDIAN_CONSENT_REQUIRED', 403);
}
export async function opportunityResumeItems(
  tx: GraphTx,
  userId: string,
  publicOnly = false,
): Promise<ResumeItemDto[]> {
  if (!(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled) return [];
  const rows = await tx.opportunityApplication.findMany({
    where: {
      applicantUserId: userId,
      status: 'ACCEPTED',
      resumeConfirmedAt: { not: null },
      ...(publicOnly ? { resumeVisibility: 'PUBLIC' } : {}),
      opportunity: { status: { in: ['OPEN', 'CLOSED', 'EXPIRED'] } },
    },
    include: { opportunity: true },
  });
  // Consent revocation removes a minor's entry from shared resume views.
  const items: ResumeItemDto[] = [];
  for (const a of rows) {
    if (a.guardianConsentId) {
      try {
        await validOpportunityConsent(
          tx,
          userId,
          a.opportunityId,
          a.opportunityVersion,
          a.guardianConsentId,
        );
      } catch (e) {
        if (e instanceof BizException) continue;
        throw e;
      }
    }
    items.push({
      id: a.id,
      kind: 'OPPORTUNITY',
      title: a.opportunity.title,
      year: a.opportunity.startsAt.getUTCFullYear(),
      subjectId: a.opportunityId,
    });
  }
  return items;
}
export const applicationView = (a: OpportunityApplication) => ({
  id: a.id,
  opportunityId: a.opportunityId,
  opportunityVersion: a.opportunityVersion,
  applicantUserId: a.applicantUserId,
  resumeSnapshot: a.resumeSnapshot,
  message: a.message,
  attachments: a.attachments,
  ...(a.guardianConsentId ? { guardianConsentId: a.guardianConsentId } : {}),
  status: a.status,
  version: a.version,
  ...(a.reason ? { reason: a.reason } : {}),
  resumeVisibility: a.resumeVisibility,
  ...(a.resumeConfirmedAt ? { resumeConfirmedAt: a.resumeConfirmedAt.toISOString() } : {}),
  createdAt: a.createdAt.toISOString(),
  updatedAt: a.updatedAt.toISOString(),
});
