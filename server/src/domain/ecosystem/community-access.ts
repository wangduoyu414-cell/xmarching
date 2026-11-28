import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { CommunityPost, Prisma, Space } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { communityNumbers } from './community-rules';
import { certifiedCommunityUser, spaceMembership, spaceScopeActive } from './community-scope';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemIdentity } from './identity';
import { EcosystemPolicies, policyMinor } from './policies';

@Injectable()
export class CommunityAccess {
  constructor(
    readonly access: GraphAccess,
    readonly policies: EcosystemPolicies,
    private readonly identity: EcosystemIdentity,
  ) {}
  run<T>(
    p: Principal | undefined,
    write: boolean,
    fn: (tx: GraphTx) => Promise<T>,
    moderation = false,
    feature = 'community',
  ) {
    if (p)
      return this.access.run(
        p,
        fn,
        moderation
          ? 'ecosystem_moderation'
          : feature === 'matching'
            ? 'ecosystem_matching'
            : 'ecosystem_community',
        write,
        feature,
      );
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx, feature);
      return fn(tx);
    });
  }
  async config(tx: GraphTx) {
    return communityNumbers(
      (
        await this.policies.forScope(tx, 'community.contributions', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value,
    );
  }
  async enabledSection(tx: GraphTx, space: Space) {
    if (space.kind !== 'SQUARE_SECTION') return true;
    const p = await this.policies.forScope(tx, 'community.sections', {
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    return p.value.fields?.some((f) => f.key === space.code && f.value === 'true') ?? false;
  }
  async readSpace(tx: GraphTx, p: Principal | undefined, s: Space) {
    if (p?.typ === 'admin') return true;
    if (
      s.status !== 'ACTIVE' ||
      !(await spaceScopeActive(tx, s)) ||
      !(await this.enabledSection(tx, s))
    )
      return false;
    return s.tier === 'PUBLIC' || !!(p && (await spaceMembership(tx, s, p.id)));
  }
  async spaces(tx: GraphTx, p?: Principal) {
    const rows = await tx.space.findMany({
      where: p?.typ === 'admin' ? {} : { status: 'ACTIVE' },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    const visible: Space[] = [];
    for (const s of rows) if (await this.readSpace(tx, p, s)) visible.push(s);
    return visible;
  }
  async space(tx: GraphTx, p: Principal | undefined, id: string) {
    const s = await tx.space.findFirst({ where: { OR: [{ id }, { code: id }] } });
    if (!s || !(await this.readSpace(tx, p, s))) throw new BizException('NOT_FOUND');
    return s;
  }
  async writeSpace(tx: GraphTx, p: Principal, s: Space) {
    if (p.typ !== 'user' || s.status !== 'ACTIVE' || !(await this.readSpace(tx, p, s)))
      throw new BizException('FORBIDDEN');
    const member = await tx.spaceMember.findUnique({
      where: { spaceId_userId: { spaceId: s.id, userId: p.id } },
    });
    if (
      member &&
      (member.status !== 'ACTIVE' ||
        member.role === 'READONLY' ||
        (member.mutedUntil && member.mutedUntil > new Date()))
    )
      throw new BizException('FORBIDDEN');
    await this.unsanctioned(tx, p.id, s.id);
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    const setting = (
      await this.policies.forDomain(tx, 'community.publicPost', p.id, {
        scopeType: 'SPACE',
        scopeId: s.id,
      })
    ).value.choice;
    if (
      setting === 'OFF' ||
      (policyMinor(user) &&
        setting === 'SECTION_REVIEW' &&
        (s.kind !== 'SECTION' || !(await spaceMembership(tx, s, p.id))))
    )
      throw new BizException('POLICY_DENIED');
  }
  async unsanctioned(tx: GraphTx, userId: string, spaceId?: string) {
    if (
      await tx.sanction.count({
        where: {
          userId,
          revokedAt: null,
          level: { in: ['LIMIT', 'MUTE', 'BAN'] },
          AND: [
            { OR: [{ until: null }, { until: { gt: new Date() } }] },
            {
              OR: [
                { scopeType: 'PLATFORM' },
                ...(spaceId ? [{ scopeType: 'SPACE', scopeId: spaceId }] : []),
              ],
            },
          ],
        },
      })
    )
      throw new BizException('FORBIDDEN');
  }
  async replyTo(tx: GraphTx, p: Principal, authorId: string, space?: Space) {
    if (p.id === authorId) return;
    const [author, user] = await Promise.all([
      tx.user.findUnique({ where: { id: authorId } }),
      tx.user.findUnique({ where: { id: p.id } }),
    ]);
    if (!author || !user) throw new BizException('NOT_FOUND');
    if (!policyMinor(author) || policyMinor(user)) return;
    if (space?.scopeType === 'TEAM' && (await spaceMembership(tx, space, p.id))) return;
    const value = (await this.policies.forDomain(tx, 'community.adultReplyToMinor', authorId)).value
      .choice;
    if (value === 'OFF' || (value !== 'ON' && !(await certifiedCommunityUser(tx, p.id))))
      throw new BizException('POLICY_DENIED');
  }
  async snapshot(tx: GraphTx, p: Principal) {
    const snapshot = await this.identity.snapshot(p, tx);
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    return {
      ...snapshot,
      displayName: policyMinor(user) ? user.nickname.slice(0, 1) + '**' : user.nickname,
      scopeRoles: [],
    };
  }
  async postWhere(tx: GraphTx, p?: Principal): Promise<Prisma.CommunityPostWhereInput> {
    if (p?.typ === 'admin') return {};
    const spaces = await this.spaces(tx, p);
    const teamIds: string[] = [];
    if (p) for (const s of spaces) if (await spaceMembership(tx, s, p.id)) teamIds.push(s.id);
    return {
      spaceId: { in: spaces.map((s) => s.id) },
      author: { status: 'ACTIVE' },
      OR: [
        { status: 'PUBLISHED', visibility: 'PUBLIC', space: { tier: 'PUBLIC' } },
        { status: 'PUBLISHED', visibility: { in: ['PUBLIC', 'TEAM'] }, spaceId: { in: teamIds } },
        ...(p ? [{ authorUserId: p.id, status: { not: 'REMOVED' } }] : []),
      ],
    };
  }
  async post(tx: GraphTx, p: Principal | undefined, id: string): Promise<CommunityPost> {
    const row = await tx.communityPost.findFirst({
      where: { AND: [{ id }, await this.postWhere(tx, p)] },
    });
    if (!row) throw new BizException('NOT_FOUND');
    if (row.parentId) await this.post(tx, p, row.parentId);
    return row;
  }
}
