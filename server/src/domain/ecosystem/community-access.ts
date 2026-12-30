import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { CommunityPost, Prisma, Space } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { communityNumbers } from './community-rules';
import {
  certifiedCommunityUser,
  hasActiveSpaceSanction,
  spaceMembership,
  spaceScopeActive,
} from './community-scope';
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
    return this.access.db.client.$transaction(
      async (tx) => {
        await this.access.feature(tx, feature);
        return fn(tx);
      },
      { maxWait: 5000, timeout: 15000 },
    );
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
  private async enabledSections(tx: GraphTx) {
    const policy = await this.policies.forScope(tx, 'community.sections', {
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    return new Set(policy.value.fields?.filter((f) => f.value === 'true').map((f) => f.key));
  }
  private async visibleSpace(
    tx: GraphTx,
    p: Principal | undefined,
    s: Space,
    sections?: ReadonlySet<string>,
  ) {
    if (p?.typ === 'admin') return true;
    if (s.status !== 'ACTIVE' || (!p && s.tier !== 'PUBLIC')) return false;
    if (s.kind === 'SQUARE_SECTION' && !(sections ?? (await this.enabledSections(tx))).has(s.code))
      return false;
    return s.tier === 'PUBLIC' ? spaceScopeActive(tx, s) : !!p && spaceMembership(tx, s, p.id);
  }
  readSpace(tx: GraphTx, p: Principal | undefined, s: Space) {
    return this.visibleSpace(tx, p, s);
  }
  async spaces(tx: GraphTx, p?: Principal) {
    const rows = await tx.space.findMany({
      where: p?.typ === 'admin' ? {} : { status: 'ACTIVE', ...(!p ? { tier: 'PUBLIC' } : {}) },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    if (p?.typ === 'admin') return rows;
    const sections = rows.some((s) => s.kind === 'SQUARE_SECTION')
      ? await this.enabledSections(tx)
      : undefined;
    const visible: Space[] = [];
    for (const s of rows) if (await this.visibleSpace(tx, p, s, sections)) visible.push(s);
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
      throw new BizException('POLICY_DENIED', 403, { key: 'community.publicPost' });
  }
  async unsanctioned(tx: GraphTx, userId: string, spaceId?: string) {
    if (await hasActiveSpaceSanction(tx, userId, spaceId)) throw new BizException('FORBIDDEN');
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
      throw new BizException('POLICY_DENIED', 403, { key: 'community.adultReplyToMinor' });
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
  async postScope(tx: GraphTx, p?: Principal) {
    const spaces = await this.spaces(tx, p);
    if (p?.typ === 'admin') return { spaces, where: {} };
    const teamIds: string[] = [];
    if (p)
      for (const s of spaces) {
        if (s.tier !== 'PUBLIC' || (await spaceMembership(tx, s, p.id))) teamIds.push(s.id);
      }
    const where: Prisma.CommunityPostWhereInput = {
      spaceId: { in: spaces.map((s) => s.id) },
      author: { status: 'ACTIVE' },
      OR: [
        { status: 'PUBLISHED', visibility: 'PUBLIC', space: { tier: 'PUBLIC' } },
        { status: 'PUBLISHED', visibility: { in: ['PUBLIC', 'TEAM'] }, spaceId: { in: teamIds } },
        ...(p ? [{ authorUserId: p.id, status: { not: 'REMOVED' } }] : []),
      ],
    };
    return { spaces, where };
  }
  async postWhere(tx: GraphTx, p?: Principal): Promise<Prisma.CommunityPostWhereInput> {
    return p?.typ === 'admin' ? {} : (await this.postScope(tx, p)).where;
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
