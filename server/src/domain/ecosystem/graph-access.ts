import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma, Person } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { lockConfiguration } from '../site/configuration';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { permissionsForRoles } from '../auth/permissions';
import { activeRoles } from './identity';
import { EcosystemPolicies, policyMinor } from './policies';
export type GraphTx = Prisma.TransactionClient;
export async function creditPrivacy(tx: GraphTx, ids: string[]) {
  const hidden = ids.length
    ? await tx.resumePrivacy.findMany({
        where: { itemKey: { in: ids.map((id) => 'CREDIT:' + id) }, visibility: { not: 'PUBLIC' } },
        select: { userId: true, itemKey: true },
      })
    : [];
  const keys = new Set(hidden.map((r) => r.userId + ':' + r.itemKey));
  return (userId: string | null, id: string) => !userId || !keys.has(userId + ':CREDIT:' + id);
}
export type GraphKind = 'people' | 'shows' | 'music' | 'orgs';
export const graphPermission = (kind: GraphKind) =>
  kind === 'orgs' ? 'ecosystem_organizations' : 'ecosystem_graph';
export const graphFeature = (kind: GraphKind) => (kind === 'orgs' ? 'organizations' : 'graph');
export function graphText(input: unknown, required = true): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new BizException('VALIDATION_FAILED');
  const entries = Object.entries(input);
  if (!entries.length && required) throw new BizException('VALIDATION_FAILED');
  for (const [key, value] of entries)
    if (
      !/^[a-z]{2}(?:-[A-Za-z]{2,4})?$/.test(key) ||
      typeof value !== 'string' ||
      value.length > 20000
    )
      throw new BizException('VALIDATION_FAILED');
  const result = Object.fromEntries(entries.map(([key, value]) => [key, (value as string).trim()]));
  if (required && !Object.values(result).some(Boolean)) throw new BizException('VALIDATION_FAILED');
  return result;
}
export function graphYear(from?: number | null, to?: number | null) {
  for (const value of [from, to])
    if (value != null && (!Number.isInteger(value) || value < 1900 || value > 2200))
      throw new BizException('VALIDATION_FAILED');
  if (from != null && to != null && to < from) throw new BizException('VALIDATION_FAILED');
}
@Injectable()
export class GraphAccess {
  constructor(
    readonly db: Db,
    private readonly audit: Audit,
    private readonly policies: EcosystemPolicies,
  ) {}
  async feature(tx: GraphTx, key = 'graph') {
    if (!(await tx.featureFlag.findUnique({ where: { key } }))?.enabled)
      throw new BizException('FEATURE_DISABLED', 403, { feature: key });
  }
  async authorizeUser(tx: GraphTx, p: Principal, feature: string) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
    await this.feature(tx, feature);
  }
  async run<T>(
    p: Principal,
    fn: (tx: GraphTx) => Promise<T>,
    permission = 'ecosystem_graph',
    write = true,
    feature = 'graph',
  ) {
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (p.typ === 'admin') {
          await tx.$queryRaw`SELECT id FROM admins WHERE id=${p.id} FOR UPDATE`;
          const a = await tx.admin.findFirst({
            where: { id: p.id, status: 'ACTIVE', deletedAt: null },
            include: { roles: { include: { role: true } } },
          });
          if (
            !a ||
            !permissionsForRoles(a.roles.map((r) => r.role)).includes(
              permission + ':' + (write ? 'write' : 'read'),
            )
          )
            throw new BizException('FORBIDDEN');
        } else {
          await this.authorizeUser(tx, p, feature);
        }
        return fn(tx);
      },
      // Absorb a short event-entry burst without changing the serialized business rules.
      { isolationLevel: 'ReadCommitted', timeout: 30000, maxWait: 10000 },
    );
  }
  async team(tx: GraphTx, id: string) {
    const row = await tx.team.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async activeTeamIds(tx: GraphTx, where: Prisma.TeamWhereInput) {
    const teams = await tx.team.findMany({
      where: { AND: [where, { deletedAt: null }] },
      select: { id: true, schoolId: true },
    });
    const schools = Array.from(new Set(teams.flatMap((t) => (t.schoolId ? [t.schoolId] : []))));
    const active = new Set(
      schools.length
        ? (
            await tx.school.findMany({
              where: { id: { in: schools }, status: 'ACTIVE' },
              select: { id: true },
            })
          ).map((s) => s.id)
        : [],
    );
    return teams.filter((t) => !t.schoolId || active.has(t.schoolId)).map((t) => t.id);
  }
  async teachingScope(tx: GraphTx, userId: string) {
    const roles = await tx.scopeRole.findMany({
      where: {
        userId,
        ...activeRoles(),
        OR: [
          { scopeType: 'TEAM', role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
          { scopeType: 'SCHOOL', role: 'SCHOOL_ADMIN' },
          { scopeType: 'CAMP', role: 'CAMP_HEAD' },
        ],
      },
      select: { scopeType: true, scopeId: true },
    });
    const ids = (type: string) => roles.filter((r) => r.scopeType === type).map((r) => r.scopeId);
    const teams = await this.activeTeamIds(tx, {
      OR: [{ id: { in: ids('TEAM') } }, { schoolId: { in: ids('SCHOOL') } }],
    });
    const heads = ids('CAMP');
    const user = heads.length ? await tx.user.findUnique({ where: { id: userId } }) : null;
    const camps =
      user && user.status === 'ACTIVE' && !policyMinor(user)
        ? await tx.camp.findMany({ where: { id: { in: heads } }, select: { id: true } })
        : [];
    return { teams, camps: camps.map((c) => c.id) };
  }
  async teamAllowed(tx: GraphTx, p: Principal, id: string) {
    const team = await this.team(tx, id);
    if (p.typ === 'admin') return true;
    if (
      team.schoolId &&
      !(await tx.school.findFirst({ where: { id: team.schoolId, status: 'ACTIVE' } }))
    )
      return false;
    return !!(await tx.scopeRole.count({
      where: {
        ...activeRoles(),
        userId: p.id,
        OR: [
          { scopeType: 'TEAM', scopeId: id, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
          ...(team.schoolId
            ? [{ scopeType: 'SCHOOL', scopeId: team.schoolId, role: 'SCHOOL_ADMIN' }]
            : []),
        ],
      },
    }));
  }
  async manageTeam(tx: GraphTx, p: Principal, id: string) {
    if (!(await this.teamAllowed(tx, p, id))) throw new BizException('FORBIDDEN');
    return this.team(tx, id);
  }
  async camp(tx: GraphTx, id: string) {
    const row = await tx.camp.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async campAllowed(tx: GraphTx, p: Principal, id: string) {
    await this.camp(tx, id);
    if (p.typ === 'admin') return true;
    const user = await tx.user.findUnique({ where: { id: p.id } });
    if (!user || user.status !== 'ACTIVE' || policyMinor(user)) return false;
    return !!(await tx.scopeRole.count({
      where: {
        ...activeRoles(),
        userId: p.id,
        scopeType: 'CAMP',
        scopeId: id,
        role: 'CAMP_HEAD',
      },
    }));
  }
  async campMember(tx: GraphTx, userId: string, id: string, write = false) {
    const camp = await this.camp(tx, id);
    if (camp.status === 'DRAFT' || (write && (camp.status !== 'OPEN' || camp.endAt <= new Date())))
      return false;
    return !!(await tx.campEnrollment.count({
      where: {
        campId: id,
        userId,
        status: { in: write ? ['ENROLLED'] : ['ENROLLED', 'COMPLETED'] },
      },
    }));
  }
  async orgAllowed(tx: GraphTx, p: Principal, id: string) {
    if (!(await tx.organization.findFirst({ where: { id, deletedAt: null, mergedIntoId: null } })))
      return false;
    if (p.typ === 'admin') return true;
    return (
      !!(await tx.orgMember.count({
        where: { orgId: id, userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
      })) ||
      !!(await tx.scopeRole.count({
        where: { ...activeRoles(), userId: p.id, scopeType: 'ORG', scopeId: id, role: 'ORG_ADMIN' },
      }))
    );
  }
  async personPublic(tx: GraphTx, row: Person) {
    if (
      row.deletedAt ||
      row.mergedIntoId ||
      row.status !== 'PUBLISHED' ||
      row.visibility !== 'PUBLIC' ||
      row.isMinor
    )
      return false;
    if (!row.userId) return true;
    const user = await tx.user.findFirst({ where: { id: row.userId, status: 'ACTIVE' } });
    if (!user || policyMinor(user)) return false;
    return (
      (await this.policies.forDomain(tx, 'resume.visibility', row.userId)).value.choice === 'PUBLIC'
    );
  }
  async log(
    tx: GraphTx,
    p: Principal,
    actor: AuditActor,
    action: string,
    resourceType: string,
    resourceId: string,
    before: unknown,
    after: unknown,
    reason?: string,
  ) {
    await this.audit.write(
      {
        ...actor,
        adminId: p.typ === 'admin' ? p.id : null,
        action,
        resourceType,
        resourceId,
        before,
        after: { actorUserId: p.typ === 'user' ? p.id : null, ...(after as object) },
        reason: reason?.slice(0, 200),
      },
      tx,
    );
  }
}
