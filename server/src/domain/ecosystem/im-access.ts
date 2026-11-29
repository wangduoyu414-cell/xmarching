import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { ImChannel, ImMessage, Space } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { CommunityAccess } from './community-access';
import { certifiedCommunityUser, spaceMembership, spaceScopeActive } from './community-scope';
import { liveScopes } from './live-access';
import { currentMemberWhere } from './activity-facts';
import { activeRoles } from './identity';
import { imQuiet, imScopeAllows } from './im-rules';
export type ChannelWithSpace = ImChannel & { space: Space };
@Injectable()
export class ImAccess {
  constructor(
    readonly graph: GraphAccess,
    readonly policies: EcosystemPolicies,
    private readonly community: CommunityAccess,
  ) {}
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_im', write, 'im');
  }
  async account(tx: GraphTx, id: string) {
    const u = await tx.user.findFirst({ where: { id, status: 'ACTIVE' } });
    if (!u) throw new BizException('FORBIDDEN');
    return u;
  }
  async manager(tx: GraphTx, p: Principal, s: Space) {
    if (p.typ === 'admin') return true;
    if (policyMinor(await this.account(tx, p.id))) return false;
    const channel = await tx.imChannel.findUnique({
      where: { spaceId: s.id },
      select: { id: true },
    });
    if (
      channel &&
      (await tx.scopeRole.count({
        where: {
          ...activeRoles(),
          userId: p.id,
          scopeType: 'CHANNEL',
          scopeId: channel.id,
          role: 'CHANNEL_ADMIN',
        },
      }))
    )
      return true;
    if (s.scopeType === 'TEAM') return this.graph.teamAllowed(tx, p, s.scopeId);
    if (s.scopeType === 'CAMP') return this.graph.campAllowed(tx, p, s.scopeId);
    if (s.scopeType === 'SCHOOL')
      return !!(await tx.scopeRole.count({
        where: {
          ...activeRoles(),
          userId: p.id,
          scopeType: 'SCHOOL',
          scopeId: s.scopeId,
          role: 'SCHOOL_ADMIN',
        },
      }));
    return false;
  }
  async channel(tx: GraphTx, p: Principal, id: string, manage = false): Promise<ChannelWithSpace> {
    const r = await tx.imChannel.findUnique({ where: { id } });
    const s = r && (await tx.space.findFirst({ where: { id: r.spaceId } }));
    if (!r || !s) throw new BizException('NOT_FOUND');
    if (p.typ !== 'admin') {
      if (
        s.status !== 'ACTIVE' ||
        !(await spaceScopeActive(tx, s)) ||
        (r.expiresAt && r.expiresAt <= new Date())
      )
        throw new BizException('FORBIDDEN');
      if (manage) {
        if (!(await this.manager(tx, p, s))) throw new BizException('FORBIDDEN');
      } else if (!(
        (r.status === 'PENDING' && (r.createdBy === p.id || (await this.manager(tx, p, s)))) ||
        (r.status === 'ACTIVE' &&
          (s.tier === 'PUBLIC' ||
            (await spaceMembership(tx, s, p.id)) ||
            (await this.manager(tx, p, s))))
      ))
        throw new BizException('FORBIDDEN');
    }
    return { ...r, space: s };
  }
  async shared(tx: GraphTx, a: string, b: string) {
    const [sa, sb, members] = await Promise.all([
      liveScopes(tx, a),
      liveScopes(tx, b),
      tx.teamMember.findMany({
        where: { OR: [currentMemberWhere(a), currentMemberWhere(b)] },
        select: { teamId: true, sectionCode: true, userId: true },
      }),
    ]);
    const overlap = sa.teams.filter((id) => sb.teams.includes(id));
    return {
      school: sa.schools.some((id) => sb.schools.includes(id)),
      team: overlap.length > 0,
      section: members.some(
        (x) =>
          x.userId === a &&
          x.sectionCode &&
          overlap.includes(x.teamId) &&
          members.some(
            (y) => y.userId === b && y.teamId === x.teamId && y.sectionCode === x.sectionCode,
          ),
      ),
      teamIds: overlap,
    };
  }
  async dm(tx: GraphTx, a: string, b: string, requiredTeamId?: string) {
    if (a === b) throw new BizException('VALIDATION_FAILED');
    const [ua, ub] = await Promise.all([this.account(tx, a), this.account(tx, b)]),
      shared = await this.shared(tx, a, b);
    if (requiredTeamId && !shared.teamIds.includes(requiredTeamId))
      throw new BizException('NOT_FOUND');
    if (
      (policyMinor(ua) || policyMinor(ub)) &&
      (await tx.userPersona.count({
        where: {
          userId: { in: [a, b] },
          primary: true,
          persona: 'ORG_MEMBER',
          status: { not: 'REVOKED' },
        },
      }))
    )
      throw new BizException('POLICY_DENIED', 403, { reason: 'ORG_CONTACT_MINOR' });
    const [ta, tb] = await Promise.all([
      certifiedCommunityUser(tx, a),
      certifiedCommunityUser(tx, b),
    ]);
    const teacherStudent = ta !== tb;
    const policyKey = teacherStudent ? 'chat.dm.teacherStudent' : 'chat.dm.student';
    for (const id of [a, b]) {
      const value = (await this.policies.forDomain(tx, policyKey, id)).value.choice;
      if (teacherStudent) {
        if (value === 'OFF' || (value === 'TEAM_TEACHERS' && !shared.team))
          throw new BizException('POLICY_DENIED', 403, { key: policyKey });
      } else if (!imScopeAllows(value, shared))
        throw new BizException('POLICY_DENIED', 403, { key: policyKey });
    }
    return shared;
  }
  async quiet(tx: GraphTx, userId: string) {
    if (imQuiet((await this.policies.forDomain(tx, 'notify.quietHours', userId)).value))
      throw new BizException('POLICY_DENIED', 403, {
        reason: 'QUIET_HOURS',
        key: 'notify.quietHours',
      });
  }
  async canSend(
    tx: GraphTx,
    userId: string,
    input: Pick<ImMessage, 'channelId' | 'conversationId' | 'kind' | 'text'>,
  ) {
    const user = await this.account(tx, userId),
      p = { typ: 'user', id: userId } as Principal;
    let channel: ChannelWithSpace | undefined, receiverId: string | undefined;
    if (!!input.channelId === !!input.conversationId) throw new BizException('VALIDATION_FAILED');
    await this.quiet(tx, userId);
    if (input.channelId) {
      channel = await this.channel(tx, p, input.channelId);
      if (channel.status !== 'ACTIVE') throw new BizException('FORBIDDEN');
      const member = await tx.spaceMember.findUnique({
        where: { spaceId_userId: { spaceId: channel.spaceId, userId } },
      });
      if (
        member &&
        (member.status !== 'ACTIVE' ||
          member.role === 'READONLY' ||
          (member.mutedUntil && member.mutedUntil > new Date()))
      )
        throw new BizException('FORBIDDEN');
      const posting = (
        await this.policies.forDomain(tx, 'im.channelPosting', userId, {
          scopeType: 'CHANNEL',
          scopeId: channel.id,
        })
      ).value.choice;
      if (
        posting === 'OFF' ||
        (posting === 'TEAM_ONLY' &&
          (channel.space.scopeType !== 'TEAM' ||
            !(await spaceMembership(tx, channel.space, userId))))
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'im.channelPosting' });
      await this.community.unsanctioned(tx, userId, channel.spaceId);
    } else {
      const c = await tx.imConversation.findUnique({ where: { id: input.conversationId! } });
      if (!c || c.status !== 'ACTIVE' || ![c.userA, c.userB].includes(userId))
        throw new BizException('FORBIDDEN');
      receiverId = c.userA === userId ? c.userB : c.userA;
      await this.dm(tx, userId, receiverId);
      await this.quiet(tx, receiverId);
      await this.community.unsanctioned(tx, userId);
    }
    const scope = channel ? { scopeType: 'CHANNEL' as const, scopeId: channel.id } : undefined;
    for (const id of receiverId ? [userId, receiverId] : [userId]) {
      const media = Object.fromEntries(
        ((await this.policies.forDomain(tx, 'chat.media', id, scope)).value.fields ?? []).map(
          (f) => [f.key, f.value === 'true'],
        ),
      );
      if (
        (input.kind !== 'TEXT' && !media[input.kind.toLowerCase()]) ||
        (/\bhttps?:\/\//i.test(input.text) && !media.link)
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'chat.media' });
    }
    return { channel, receiverId, user };
  }
  async readableMessage(tx: GraphTx, p: Principal, id: string) {
    const m = await tx.imMessage.findUnique({ where: { id } });
    if (!m || m.expiresAt <= new Date() || m.status === 'RECALLED')
      throw new BizException('NOT_FOUND');
    if (p.typ === 'admin') throw new BizException('FORBIDDEN');
    if (m.channelId) await this.channel(tx, p, m.channelId);
    else if (!m.conversationId || ![m.senderId, m.receiverId].includes(p.id))
      throw new BizException('FORBIDDEN');
    if (m.status !== 'SENT' && m.senderId !== p.id) throw new BizException('FORBIDDEN');
    return m;
  }
  async config(tx: GraphTx) {
    return Object.fromEntries(
      (
        (
          await this.policies.forScope(tx, 'im.operations', {
            scopeType: 'PLATFORM',
            scopeId: 'PLATFORM',
          })
        ).value.fields ?? []
      ).map((f) => [f.key, Number(f.value)]),
    ) as { retentionDays: number; confidentialDays: number; maxGroupMembers: number };
  }
  watermark(userId: string) {
    return `仅限本人 · ${userId.slice(-8)} · ${new Date().toISOString()}`;
  }
}
