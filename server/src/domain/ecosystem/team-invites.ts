import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { TeamInvite, Prisma } from '../../generated/prisma/client';
import { SchoolAccess, SchoolTx, schoolRecord, memberView, schoolNotice } from './school-access';
import { EcosystemPolicies } from './policies';
import { EcosystemFeatures } from './features';
import { EcosystemOperations } from './operations';
import { parseInstant, activeRoles } from './identity';
import { TeamInviteInputDto, TeamInviteDto } from './schools.dto';
import { TeamJoinInputDto } from './graph.dto';
import { PlanListQueryDto } from './shared.dto';
import { analyticsEnabled, recordActivity, recordTeamChange } from './activity-facts';
export const inviteUsable = (
  r: Pick<TeamInvite, 'status' | 'expiresAt' | 'maxUses' | 'usedCount'>,
  now = new Date(),
) => r.status === 'ACTIVE' && r.expiresAt > now && r.usedCount < r.maxUses;
export const inviteView = (r: TeamInvite): TeamInviteDto => ({
  ...schoolRecord(r),
  teamId: r.teamId,
  code: r.code,
  expiresAt: r.expiresAt.toISOString(),
  maxUses: r.maxUses,
  usedCount: r.usedCount,
  autoConfirm: r.autoConfirm,
  status: (r.status === 'ACTIVE' && r.expiresAt <= new Date()
    ? 'EXPIRED'
    : r.status) as TeamInviteDto['status'],
});
@Injectable()
export class TeamInvites {
  constructor(
    private readonly db: Db,
    private readonly access: SchoolAccess,
    private readonly policies: EcosystemPolicies,
    private readonly features: EcosystemFeatures,
    private readonly ops: EcosystemOperations,
  ) {}
  async list(p: Principal, teamId: string, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        await this.access.teamPermission(tx, p, teamId);
        const where = { teamId };
        const [rows, total] = await Promise.all([
          tx.teamInvite.findMany({
            where,
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
            orderBy: { createdAt: 'desc' },
          }),
          tx.teamInvite.count({ where }),
        ]);
        return pageResult(rows.map(inviteView), total, q);
      },
      false,
    );
  }
  async create(
    p: Principal,
    teamId: string,
    input: Partial<TeamInviteInputDto>,
    actor: AuditActor,
  ) {
    return this.access.run(p, async (tx) => {
      await this.access.teamPermission(tx, p, teamId);
      const setting = await tx.policySetting.findUnique({
        where: {
          key_scopeType_scopeId: {
            scopeType: 'PLATFORM',
            scopeId: 'PLATFORM',
            key: 'school.inviteDefaults',
          },
        },
      });
      const fields = (setting?.value as { fields?: { key: string; value: string }[] } | undefined)
        ?.fields ?? [
        { key: 'validityHours', value: '168' },
        { key: 'maxUses', value: '200' },
      ];
      const defaults = Object.fromEntries(fields.map((f) => [f.key, Number(f.value)]));
      const expiresAt = input.expiresAt
          ? parseInstant(input.expiresAt)
          : new Date(Date.now() + defaults.validityHours * 3600000),
        maxUses = input.maxUses ?? defaults.maxUses;
      if (
        expiresAt <= new Date() ||
        +expiresAt > Date.now() + 8760 * 3600000 ||
        !Number.isInteger(maxUses) ||
        maxUses < 1 ||
        maxUses > 10000
      )
        throw new BizException('VALIDATION_FAILED');
      const row = await tx.teamInvite.create({
        data: {
          id: ulid(),
          teamId,
          code: randomBytes(24).toString('base64url'),
          expiresAt,
          maxUses,
          autoConfirm: input.autoConfirm ?? true,
          createdBy: p.id,
          creatorType: p.typ,
        },
      });
      await this.access.log(tx, p, actor, 'team_invite.create', 'team_invites', row.id, null, {
        teamId,
        expiresAt,
        maxUses,
        autoConfirm: row.autoConfirm,
      });
      return inviteView(row);
    });
  }
  async revoke(p: Principal, idOrCode: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const old = await tx.teamInvite.findFirst({
        where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      });
      if (!old) throw new BizException('NOT_FOUND');
      await this.access.teamPermission(tx, p, old.teamId);
      if (old.status !== 'REVOKED') {
        await tx.teamInvite.update({
          where: { id: old.id },
          data: { status: 'REVOKED', version: { increment: 1 } },
        });
        await this.access.log(
          tx,
          p,
          actor,
          'team_invite.revoke',
          'team_invites',
          old.id,
          { status: old.status },
          { status: 'REVOKED' },
        );
      }
      return { ok: true };
    });
  }
  private async issuerValid(tx: SchoolTx, invite: TeamInvite, lock = false) {
    try {
      if (lock) {
        if (invite.creatorType === 'user')
          await lockAccount(tx, invite.createdBy, { active: true });
        else await tx.$queryRaw`SELECT id FROM admins WHERE id=${invite.createdBy} FOR UPDATE`;
      }
      await this.access.teamPermission(
        tx,
        { id: invite.createdBy, typ: invite.creatorType as Principal['typ'] },
        invite.teamId,
      );
      return true;
    } catch (e) {
      if (e instanceof BizException) return false;
      throw e;
    }
  }
  private async automatic(tx: SchoolTx, invite: TeamInvite, userId: string) {
    if (!invite.autoConfirm || !(await this.ops.automationEnabled('team.inviteAutoConfirm', tx)))
      return false;
    return (
      (
        await this.policies.forDomain(tx, 'team.inviteAutoConfirm', userId, {
          scopeType: 'TEAM',
          scopeId: invite.teamId,
        })
      ).value.boolean === true
    );
  }
  async landing(code: string) {
    await this.features.require('schools');
    return this.db.client.$transaction(async (tx) => {
      const r = await tx.teamInvite.findUnique({ where: { code } });
      if (!r) throw new BizException('NOT_FOUND');
      const team = await tx.team.findFirst({ where: { id: r.teamId, deletedAt: null } });
      if (!team) throw new BizException('NOT_FOUND');
      // Bearer invitation reveals only the team name, never a teacher/member identity or contacts.
      let available = inviteUsable(r) && (await this.issuerValid(tx, r));
      if (team.schoolId) {
        const school = await tx.school.findUnique({ where: { id: team.schoolId } });
        available = available && school?.status === 'ACTIVE';
      }
      // The exact personal policy is checked after sign-in. This is a conservative display hint.
      return {
        teamId: team.id,
        teamName:
          (team.name as Record<string, string>)['zh-CN'] ??
          Object.values(team.name as Record<string, string>)[0] ??
          '乐团',
        expiresAt: r.expiresAt.toISOString(),
        available,
        requiresApproval:
          !r.autoConfirm || !(await this.ops.automationEnabled('team.inviteAutoConfirm', tx)),
      };
    });
  }
  async join(p: Principal, code: string, input: TeamJoinInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const invite = await tx.teamInvite.findUnique({ where: { code } });
      if (!invite) throw new BizException('NOT_FOUND');
      const team = await tx.team.findFirst({ where: { id: invite.teamId, deletedAt: null } });
      if (!team) throw new BizException('NOT_FOUND');
      if (input.sectionCode && input.sectionCode.length > 64)
        throw new BizException('VALIDATION_FAILED');
      const old = await tx.teamMember.findFirst({
        where: { teamId: team.id, userId: p.id },
        orderBy: { createdAt: 'desc' },
      });
      if (old && ['CONFIRMED', 'PENDING'].includes(old.status) && !old.graduatedAt)
        return memberView(old);
      if (!inviteUsable(invite) || !(await this.issuerValid(tx, invite, true)))
        throw new BizException('INVITE_UNAVAILABLE', 409);
      const used = await tx.teamInviteUse.findUnique({
        where: { inviteId_userId: { inviteId: invite.id, userId: p.id } },
      });
      if (used) throw new BizException('INVITE_ALREADY_USED', 409);
      const auto = !old?.rejoinRequiresApproval && (await this.automatic(tx, invite, p.id));
      const data = {
        status: auto ? 'CONFIRMED' : 'PENDING',
        role: 'MEMBER',
        joinMethod: 'INVITE',
        sectionCode: input.sectionCode ?? null,
        fromYear: new Date(Date.now() + 8 * 3600000).getUTCFullYear(),
        toYear: null,
        graduatedAt: null,
        confirmedBy: auto ? invite.createdBy : null,
      };
      const member = old
        ? await tx.teamMember.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.teamMember.create({
            data: { id: ulid(), teamId: team.id, userId: p.id, ...data },
          });
      await tx.teamInviteUse.create({
        data: { inviteId: invite.id, userId: p.id, memberId: member.id },
      });
      await tx.teamInvite.update({
        where: { id: invite.id },
        data: { usedCount: { increment: 1 }, version: { increment: 1 } },
      });
      if (team.schoolId) {
        const school = await this.access.school(tx, team.schoolId);
        const prev = await tx.schoolAffiliation.findUnique({
          where: { userId_schoolId: { userId: p.id, schoolId: school.id } },
        });
        if (prev?.status !== 'APPROVED') {
          const affiliation = await tx.schoolAffiliation.upsert({
            where: { userId_schoolId: { userId: p.id, schoolId: school.id } },
            create: {
              id: ulid(),
              userId: p.id,
              schoolId: school.id,
              enrollYear: data.fromYear,
              via: 'INVITE',
              status: 'APPROVED',
              reviewedBy: invite.createdBy,
              reviewedAt: new Date(),
            },
            update: {
              status: 'APPROVED',
              via: 'INVITE',
              reviewedBy: invite.createdBy,
              reviewedAt: new Date(),
              version: { increment: 1 },
            },
          });
          await this.ops.completeFromDomain(
            tx,
            'SCHOOL',
            'SCHOOL_AFFILIATION',
            affiliation.id,
            actor,
            '通过有效乐团邀请码确认学校归属',
          );
          if (await analyticsEnabled(tx))
            await recordActivity(tx, {
              type: 'school_affiliated',
              userId: p.id,
              targetType: 'SCHOOL',
              targetId: school.id,
              dedupeKey: affiliation.id + ':' + affiliation.version,
            });
        }
      }
      if (await analyticsEnabled(tx))
        await recordActivity(tx, {
          type: 'team_joined',
          userId: p.id,
          targetType: 'TEAM',
          targetId: team.id,
          teamId: team.id,
          dedupeKey: member.id + ':' + member.version,
        });
      if (auto) await this.confirmedFacts(tx, member.id, p.id, team.id, member.version);
      await this.notifyManagers(
        tx,
        team.id,
        '有新成员加入',
        auto ? '有一名新成员通过邀请码加入乐团。' : '有一名新成员等待入团确认。',
      );
      await this.access.log(tx, p, actor, 'team_invite.join', 'team_members', member.id, old, {
        ...member,
        inviteId: invite.id,
      });
      return memberView(member);
    });
  }
  private async notifyManagers(tx: SchoolTx, teamId: string, title: string, body: string) {
    const team = await tx.team.findUniqueOrThrow({ where: { id: teamId } });
    const roles = await tx.scopeRole.findMany({
      where: {
        ...activeRoles(),
        userId: { not: null },
        OR: [
          { scopeType: 'TEAM', scopeId: teamId, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
          ...(team.schoolId
            ? [{ scopeType: 'SCHOOL', scopeId: team.schoolId, role: 'SCHOOL_ADMIN' }]
            : []),
        ],
      },
    });
    for (const userId of new Set(roles.map((r) => r.userId!)))
      await schoolNotice(tx, userId, 'team_notice', title, body, '/learn/manage');
  }
  private async confirmedFacts(
    tx: SchoolTx,
    id: string,
    userId: string,
    teamId: string,
    version: number,
  ) {
    await recordTeamChange(tx, { teamId, kind: 'member', dedupeKey: id + ':' + version });
    if (await analyticsEnabled(tx))
      await recordActivity(tx, {
        type: 'member_confirmed',
        userId,
        targetType: 'TEAM_MEMBER',
        targetId: id,
        teamId,
        dedupeKey: String(version),
      });
  }
  async members(p: Principal, teamId: string, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        await this.access.teamPermission(tx, p, teamId);
        if (q.status && !['PENDING', 'INVITED', 'CONFIRMED', 'LEFT', 'REJECTED'].includes(q.status))
          throw new BizException('VALIDATION_FAILED');
        const where: Prisma.TeamMemberWhereInput = {
          teamId,
          ...(q.status ? { status: q.status } : {}),
        };
        return pageResult(
          (
            await tx.teamMember.findMany({
              where,
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
              orderBy: { createdAt: 'desc' },
            })
          ).map(memberView),
          await tx.teamMember.count({ where }),
          q,
        );
      },
      false,
    );
  }
  async decision(
    p: Principal,
    id: string,
    action: 'CONFIRM' | 'REJECT' | 'LEAVE',
    reason: string,
    actor: AuditActor,
  ) {
    return this.access.run(p, async (tx) => {
      if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
      const old = await tx.teamMember.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      const self = action === 'LEAVE' && old.userId === p.id;
      if (!self) await this.access.teamPermission(tx, p, old.teamId);
      if (
        !['PENDING', 'INVITED', 'CONFIRMED'].includes(old.status) ||
        (action !== 'LEAVE' && old.status === 'CONFIRMED')
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (old.userId) await lockAccount(tx, old.userId, { active: true });
      const row = await tx.teamMember.update({
        where: { id },
        data: {
          status: action === 'CONFIRM' ? 'CONFIRMED' : action === 'REJECT' ? 'REJECTED' : 'LEFT',
          confirmedBy: action === 'CONFIRM' ? p.id : old.confirmedBy,
          rejoinRequiresApproval:
            action === 'CONFIRM' ? false : !self || old.rejoinRequiresApproval,
          version: { increment: 1 },
        },
      });
      if (action === 'CONFIRM' && row.userId)
        await this.confirmedFacts(tx, row.id, row.userId, row.teamId, row.version);
      else if (old.status === 'CONFIRMED')
        await recordTeamChange(tx, {
          teamId: row.teamId,
          kind: 'member',
          dedupeKey: row.id + ':' + row.version,
        });
      if (row.userId)
        await schoolNotice(
          tx,
          row.userId,
          'team_notice',
          '乐团成员状态已更新',
          action === 'CONFIRM'
            ? '入团已确认。'
            : action === 'REJECT'
              ? '入团申请未通过。'
              : '你已离开乐团。',
        );
      await this.access.log(
        tx,
        p,
        actor,
        'team_member.' + action.toLowerCase(),
        'team_members',
        id,
        old,
        row,
        reason,
      );
      return memberView(row);
    });
  }
}
