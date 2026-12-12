import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { Prisma, TeamMember } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { GraphAccess, GraphTx } from './graph-access';
import { MatchingAccess } from './matching-access';
import { Opportunities, opportunityView } from './opportunities';
import { Resumes } from './resume';
import { schoolNotice } from './school-access';
import { communityText } from './community-rules';
import { policyMinor } from './policies';
import { recordTeamChange } from './activity-facts';
import {
  AlumniPreferenceInputDto,
  AlumniQueryDto,
  GraduationInputDto,
  GraduationRevokeDto,
} from './alumni.dto';
export function graduationDate(value?: string, now = new Date()) {
  const date = value ? new Date(value) : now;
  if (!Number.isFinite(+date) || date > now || date.getUTCFullYear() < 1900)
    throw new BizException('VALIDATION_FAILED');
  return date;
}
export function alumniWeek(now = new Date()) {
  const shifted = new Date(+now + 8 * 3600000);
  shifted.setUTCDate(shifted.getUTCDate() - ((shifted.getUTCDay() + 6) % 7));
  return shifted.toISOString().slice(0, 10);
}
@Injectable()
export class Alumni implements OnApplicationBootstrap {
  constructor(
    private readonly graph: GraphAccess,
    private readonly access: MatchingAccess,
    private readonly resumes: Resumes,
    private readonly opportunities: Opportunities,
    private readonly jobs: Jobs,
  ) {
    jobs.register('alumni.digest', () => this.digest());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('alumni.digest', 3600000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(
      p,
      async (tx) => {
        if (p.typ === 'user') await this.graph.feature(tx, 'schools');
        return fn(tx);
      },
      'ecosystem_schools',
      write,
      'season',
    );
  }
  async team(tx: GraphTx, p: Principal, id: string) {
    await this.access.adult(tx, p);
    const team = await this.graph.manageTeam(tx, p, id);
    if (team.mergedIntoId) throw new BizException('NOT_FOUND');
    return team;
  }
  authorize(p: Principal, teamId: string) {
    return this.run(p, true, (tx) => this.team(tx, p, teamId));
  }
  authorizeMember(p: Principal, id: string) {
    return this.run(p, true, async (tx) => {
      const m = await tx.teamMember.findUnique({ where: { id } });
      if (!m) throw new BizException('NOT_FOUND');
      await this.team(tx, p, m.teamId);
      return m;
    });
  }
  private async owner(tx: GraphTx, m: TeamMember) {
    return (
      m.userId ??
      (m.personId ? (await tx.person.findUnique({ where: { id: m.personId } }))?.userId : null) ??
      null
    );
  }
  private async ownWhere(tx: GraphTx, userId: string) {
    const person = await tx.person.findUnique({ where: { userId } });
    return {
      status: 'CONFIRMED',
      graduatedAt: { not: null },
      OR: [{ userId }, ...(person ? [{ personId: person.id }] : [])],
    } satisfies Prisma.TeamMemberWhereInput;
  }
  private async view(tx: GraphTx, m: TeamMember, lang: string, self = false) {
    const team = await tx.team.findUniqueOrThrow({ where: { id: m.teamId } }),
      userId = await this.owner(tx, m),
      user = userId ? await tx.user.findUnique({ where: { id: userId } }) : null,
      person = m.personId ? await tx.person.findUnique({ where: { id: m.personId } }) : null,
      locales = await tx.locale.findMany(),
      show = m.lastShowId
        ? await tx.show.findFirst({
            where: { id: m.lastShowId, teamId: m.teamId, status: 'PUBLISHED' },
          })
        : null;
    return {
      id: m.id,
      teamId: m.teamId,
      teamName: resolveText(team.name, lang, locales).value,
      displayName: user
        ? self || !policyMinor(user)
          ? user.nickname
          : '团员 ' + m.id.slice(-4)
        : person && !person.isMinor
          ? person.displayName
          : '团员 ' + m.id.slice(-4),
      role: m.role,
      version: m.version,
      ...(m.graduatedAt ? { graduatedAt: m.graduatedAt.toISOString() } : {}),
      ...(show
        ? { lastShowId: show.id, lastShowTitle: resolveText(show.title, lang, locales).value }
        : {}),
    };
  }
  list(p: Principal, q: AlumniQueryDto, teamId?: string, state = 'ALUMNI') {
    return this.run(p, false, async (tx) => {
      let where: Prisma.TeamMemberWhereInput;
      if (teamId) {
        await this.team(tx, p, teamId);
        where = {
          teamId,
          status: 'CONFIRMED',
          ...(state === 'CURRENT'
            ? { graduatedAt: null }
            : state === 'ALUMNI'
              ? { graduatedAt: { not: null } }
              : {}),
        };
      } else {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        where = await this.ownWhere(tx, p.id);
        const owned = await tx.teamMember.findMany({
          where,
          select: { teamId: true },
          distinct: ['teamId'],
        });
        const teams = await tx.team.findMany({
          where: {
            id: { in: owned.map((m) => m.teamId) },
            deletedAt: null,
            mergedIntoId: null,
            status: 'PUBLISHED',
          },
          select: { id: true },
        });
        where.teamId = { in: teams.map((t) => t.id) };
      }
      const rows = await tx.teamMember.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(
        await Promise.all(rows.map((m) => this.view(tx, m, q.lang ?? 'zh-CN', !teamId))),
        await tx.teamMember.count({ where }),
        q,
      );
    });
  }
  async graduate(p: Principal, id: string, input: GraduationInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      await this.team(tx, p, id);
      const at = graduationDate(input.graduatedAt),
        year = new Date(+at + 8 * 3600000).getUTCFullYear(),
        reason = communityText(input.reason, 500);
      if (new Set(input.members.map((m) => m.id)).size !== input.members.length)
        throw new BizException('VALIDATION_FAILED');
      const members = await tx.teamMember.findMany({
        where: { teamId: id, id: { in: input.members.map((m) => m.id) } },
      });
      if (members.length !== input.members.length) throw new BizException('NOT_FOUND');
      const show = input.lastShowId
        ? await tx.show.findFirst({
            where: { id: input.lastShowId, teamId: id, status: 'PUBLISHED' },
          })
        : null;
      if (input.lastShowId && !show) throw new BizException('VALIDATION_FAILED');
      const result = [];
      for (const m of members) {
        if (m.version !== input.members.find((v) => v.id === m.id)!.version)
          throw new BizException('VERSION_CONFLICT');
        if (
          m.status !== 'CONFIRMED' ||
          m.graduatedAt ||
          !['MEMBER', 'SECTION_LEADER', 'LEADER'].includes(m.role) ||
          (m.fromYear !== null && year < m.fromYear)
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        const userId = await this.owner(tx, m),
          person = m.personId
            ? await tx.person.findUnique({ where: { id: m.personId } })
            : userId
              ? await tx.person.findUnique({ where: { userId } })
              : null;
        if (
          show &&
          (!person ||
            !(await tx.credit.count({
              where: {
                showId: show.id,
                subjectType: 'PERSON',
                subjectId: person.id,
                status: 'CONFIRMED',
              },
            })))
        )
          throw new BizException('VALIDATION_FAILED', 400, {
            reason: 'CONFIRMED_PARTICIPATION_REQUIRED',
          });
        const row = await tx.teamMember.update({
          where: { id: m.id },
          data: {
            role: 'ALUMNI',
            graduatedAt: at,
            toYear: year,
            lastShowId: show?.id ?? null,
            preGraduationRejoin: m.rejoinRequiresApproval,
            preGraduationRole: m.role,
            preGraduationToYear: m.toYear,
            graduatedBy: p.id,
            rejoinRequiresApproval: true,
            version: { increment: 1 },
          },
        });
        if (userId) {
          await tx.resumePrivacy.upsert({
            where: { userId_itemKey: { userId, itemKey: 'ALUMNI:' + m.id } },
            create: { userId, itemKey: 'ALUMNI:' + m.id, visibility: 'PRIVATE' },
            update: { visibility: 'PRIVATE', version: { increment: 1 } },
          });
          await schoolNotice(
            tx,
            userId,
            'graduation_recorded',
            '已记录毕业与校友身份',
            '你的乐团已确认毕业记录，可在校友入口领取纪念海报。',
            '/learn/me/alumni',
          );
        }
        await recordTeamChange(tx, {
          teamId: id,
          kind: 'member',
          dedupeKey: 'graduation:' + m.id + ':' + row.version,
        });
        await this.graph.log(tx, p, actor, 'member.graduate', 'TEAM_MEMBER', m.id, m, row, reason);
        result.push(await this.view(tx, row, 'zh-CN'));
      }
      return result;
    });
    await this.jobs.revalidate(['teams', 'people']);
    return result;
  }
  async revoke(p: Principal, id: string, input: GraduationRevokeDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const m = await tx.teamMember.findUnique({ where: { id } });
      if (!m) throw new BizException('NOT_FOUND');
      await this.team(tx, p, m.teamId);
      if (m.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (m.status !== 'CONFIRMED' || !m.graduatedAt || !m.preGraduationRole)
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.teamMember.update({
        where: { id },
        data: {
          role: m.preGraduationRole,
          rejoinRequiresApproval: m.preGraduationRejoin ?? true,
          toYear: m.preGraduationToYear,
          graduatedAt: null,
          lastShowId: null,
          preGraduationRejoin: null,
          preGraduationRole: null,
          preGraduationToYear: null,
          graduatedBy: null,
          version: { increment: 1 },
        },
      });
      await recordTeamChange(tx, {
        teamId: m.teamId,
        kind: 'member',
        dedupeKey: 'graduation-revoke:' + id + ':' + row.version,
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'member.graduation_revoke',
        'TEAM_MEMBER',
        id,
        m,
        row,
        communityText(input.reason, 500),
      );
      const userId = await this.owner(tx, m);
      if (userId)
        await schoolNotice(
          tx,
          userId,
          'graduation_recorded',
          '毕业记录已撤销',
          '乐团已更正毕业记录，原纪念海报的在线核验已失效。',
          '/learn/me/alumni',
        );
      return this.view(tx, row, 'zh-CN');
    });
    await this.jobs.revalidate(['teams', 'people']);
    return result;
  }
  own(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const m = await tx.teamMember.findFirst({
        where: { id, ...(await this.ownWhere(tx, p.id)) },
      });
      if (
        !m ||
        !(await tx.team.count({
          where: { id: m.teamId, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
        }))
      )
        throw new BizException('NOT_FOUND');
      return m;
    });
  }
  async poster(p: Principal, id: string, lang: string | undefined, actor: AuditActor) {
    await this.own(p, id);
    return this.resumes.create(
      p,
      { itemKeys: ['ALUMNI:' + id], format: 'POSTER', visibility: 'PRIVATE', lang },
      actor,
    );
  }
  preference(p: Principal, input?: AlumniPreferenceInputDto, actor?: AuditActor) {
    return this.run(p, !!input, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const old = await tx.alumniPreference.findUnique({ where: { userId: p.id } });
      if (!input)
        return { opportunityDigest: old?.opportunityDigest ?? false, version: old?.version ?? 0 };
      if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        input.opportunityDigest &&
        !(await tx.teamMember.count({ where: await this.ownWhere(tx, p.id) }))
      )
        throw new BizException('FORBIDDEN');
      const row = await tx.alumniPreference.upsert({
        where: { userId: p.id },
        create: { userId: p.id, opportunityDigest: input.opportunityDigest },
        update: { opportunityDigest: input.opportunityDigest, version: { increment: 1 } },
      });
      await this.graph.log(tx, p, actor!, 'alumni.preference', 'ALUMNI_PREFERENCE', p.id, old, row);
      return { opportunityDigest: row.opportunityDigest, version: row.version };
    });
  }
  private async opportunityWhere(tx: GraphTx, userId: string) {
    const members = await tx.teamMember.findMany({
        where: await this.ownWhere(tx, userId),
        select: { teamId: true },
      }),
      teams = await tx.team.findMany({
        where: {
          id: { in: members.map((m) => m.teamId) },
          status: 'PUBLISHED',
          deletedAt: null,
          mergedIntoId: null,
        },
        select: { id: true },
      });
    return {
      AND: [
        await this.opportunities.publicWhere(tx, { typ: 'user', id: userId } as Principal),
        { posterType: 'TEAM', posterId: { in: teams.map((t) => t.id) } },
      ],
    } satisfies Prisma.OpportunityWhereInput;
  }
  feed(p: Principal, q: AlumniQueryDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.graph.feature(tx, 'matching');
      const where = await this.opportunityWhere(tx, p.id),
        rows = await tx.opportunity.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(rows.map(opportunityView), await tx.opportunity.count({ where }), q);
    });
  }
  async digest() {
    const db = this.graph.db.client,
      week = alumniWeek(),
      flags = await db.featureFlag.count({
        where: { key: { in: ['season', 'schools', 'matching'] }, enabled: true },
      });
    if (flags !== 3) return;
    const rows = await db.alumniPreference.findMany({
      where: {
        opportunityDigest: true,
        OR: [{ lastDigestWeek: null }, { lastDigestWeek: { not: week } }],
      },
      orderBy: { userId: 'asc' },
      take: 100,
    });
    for (const row of rows)
      await db.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          if (
            (await tx.featureFlag.count({
              where: { key: { in: ['season', 'schools', 'matching'] }, enabled: true },
            })) !== 3
          )
            return;
          const current = await tx.alumniPreference.findUnique({ where: { userId: row.userId } });
          if (!current?.opportunityDigest || current.lastDigestWeek === week) return;
          const user = await tx.user.findFirst({ where: { id: row.userId, status: 'ACTIVE' } });
          if (!user) {
            await tx.alumniPreference.update({
              where: { userId: row.userId },
              data: { lastDigestWeek: week },
            });
            return;
          }
          const opportunities = await tx.opportunity.findMany({
            where: await this.opportunityWhere(tx, user.id),
            orderBy: { createdAt: 'desc' },
            take: 5,
          });
          if (opportunities.length)
            await schoolNotice(
              tx,
              user.id,
              'opportunity_digest',
              '本周校友机会',
              opportunities.map((o) => o.title).join('；'),
              '/learn/me/alumni',
            );
          await tx.alumniPreference.update({
            where: { userId: user.id },
            data: { lastDigestWeek: week },
          });
        },
        { timeout: 30000 },
      );
  }
}
