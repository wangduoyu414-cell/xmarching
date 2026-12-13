import { resultPublication } from '../registrations/publication';
import { resumeSources } from './resume-sources';
import { Injectable } from '@nestjs/common';
import { Locale, resolveText } from '../../common/i18n';
import { CreditPublicDto } from './graph-public.dto';
import { ulid } from 'ulid';
import { Credit, Mentorship, Person } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { publishedWork } from '../review/public-review';
import { creditPrivacy, GraphAccess, GraphTx, graphYear } from './graph-access';
import { GraphCatalog } from './graph-catalog';
import { EcosystemPolicies, policyMinor } from './policies';
import { schoolNotice, schoolRecord } from './school-access';
import {
  analyticsEnabled,
  currentMemberWhere,
  recordActivity,
  recordTeamChange,
} from './activity-facts';
import {
  CreditDto,
  MyCreditDto,
  CreditInputDto,
  MentorshipDto,
  MentorshipInputDto,
  ShowMusicInputDto,
  TeamRosterMemberDto,
} from './graph.dto';
import { PlanListQueryDto } from './shared.dto';
const creditView = (r: Credit): CreditDto => ({
  ...schoolRecord(r),
  showId: r.showId,
  subjectType: r.subjectType as CreditDto['subjectType'],
  ...(r.subjectId ? { subjectId: r.subjectId } : {}),
  ...(r.nameText ? { nameText: r.nameText } : {}),
  role: r.role as CreditDto['role'],
  ...(r.roleNote ? { roleNote: r.roleNote } : {}),
  ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
  status: r.status as CreditDto['status'],
  initiatedBy: r.initiatedBy as CreditDto['initiatedBy'],
  ...(r.dealId ? { dealId: r.dealId } : {}),
  ...(r.confirmedAt ? { confirmedAt: r.confirmedAt.toISOString() } : {}),
});
const mentorshipView = (r: Mentorship): MentorshipDto => ({
  ...schoolRecord(r),
  mentorPersonId: r.mentorPersonId,
  menteePersonId: r.menteePersonId,
  ...(r.sinceYear != null ? { sinceYear: r.sinceYear } : {}),
  ...(r.note ? { note: r.note } : {}),
  status: r.status as MentorshipDto['status'],
  initiatedBy: r.initiatedBy,
});
@Injectable()
export class GraphRelations {
  constructor(
    private readonly access: GraphAccess,
    private readonly catalog: GraphCatalog,
    private readonly policies: EcosystemPolicies,
  ) {}
  async roster(teamId: string, p?: Principal) {
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx);
      const team = await this.access.team(tx, teamId);
      if (p) await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
      const insider =
        !!p &&
        ((await this.access.teamAllowed(tx, p, teamId)) ||
          !!(await tx.teamMember.count({ where: { ...currentMemberWhere(p.id), teamId } })));
      if (!insider && team.status !== 'PUBLISHED') throw new BizException('NOT_FOUND');
      const current = currentMemberWhere('');
      delete current.userId;
      const members = await tx.teamMember.findMany({
        where: { ...current, teamId },
        orderBy: { id: 'asc' },
      });
      const rows: TeamRosterMemberDto[] = [];
      for (const member of members) {
        const person = member.personId
          ? await tx.person.findUnique({ where: { id: member.personId } })
          : null;
        const user = member.userId
          ? await tx.user.findFirst({ where: { id: member.userId, status: 'ACTIVE' } })
          : null;
        if (member.userId && !user) continue;
        const visible =
          insider &&
          (!user || !policyMinor(user)) &&
          person &&
          (await this.access.personPublic(tx, person));
        let nickname: string | undefined;
        if (
          insider &&
          user &&
          !person?.isMinor &&
          !policyMinor(user) &&
          (
            await this.policies.forDomain(tx, 'roster.display', user.id, {
              scopeType: 'TEAM',
              scopeId: teamId,
            })
          ).value.choice === 'NICKNAME'
        )
          nickname = user.nickname;
        if (
          !user &&
          visible &&
          (
            await this.policies.forScope(tx, 'roster.display', {
              scopeType: 'TEAM',
              scopeId: teamId,
            })
          ).value.choice === 'NICKNAME'
        )
          nickname = person.displayName;
        rows.push({
          id: member.id,
          displayMode: nickname ? 'NICKNAME' : 'DOT',
          ...(nickname ? { nickname } : {}),
          ...(member.sectionCode ? { sectionCode: member.sectionCode } : {}),
          role: member.role,
          ...(visible && nickname ? { personId: person.id } : {}),
        });
      }
      return rows;
    });
  }
  async teamShows(teamId: string, p?: Principal) {
    const read = async (tx: GraphTx) => {
      const team = await this.access.team(tx, teamId);
      if (p) await this.access.manageTeam(tx, p, teamId);
      else {
        await this.access.feature(tx);
        if (team.status !== 'PUBLISHED') throw new BizException('NOT_FOUND');
      }
      return (
        await tx.show.findMany({
          where: {
            teamId,
            deletedAt: null,
            mergedIntoId: null,
            ...(!p ? { status: 'PUBLISHED' } : {}),
          },
          orderBy: { createdAt: 'desc' },
        })
      ).map((r) => this.catalog.view('shows', r, !p));
    };
    return p
      ? this.access.run(p, read, 'ecosystem_graph', false)
      : this.access.db.client.$transaction(read);
  }
  async work(p: Principal, showId: string, workId: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const show = await this.catalog.row(tx, 'shows', showId);
      await this.access.manageTeam(tx, p, String(show.teamId));
      await tx.$queryRaw`SELECT id FROM works WHERE id=${workId} FOR UPDATE`;
      const work = await tx.work.findFirst({
        where: {
          id: workId,
          deletedAt: null,
          teamId: String(show.teamId),
          seasonId: String(show.seasonId),
        },
      });
      if (!work || (work.showId && work.showId !== show.id))
        throw new BizException('INVALID_STATE_TRANSITION');
      const saved = await tx.work.update({
        where: { id: workId },
        data: { showId: show.id, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'show.work_linked',
        'works',
        workId,
        { showId: work.showId },
        { showId: saved.showId },
      );
      return this.catalog.view('shows', show);
    });
  }
  async links(showId: string, p?: Principal) {
    const read = async (tx: GraphTx) => {
      const show = p
        ? await this.catalog.row(tx, 'shows', showId)
        : await this.catalog.publicRow(tx, 'shows', showId);
      if (p) await this.access.manageTeam(tx, p, String(show.teamId));
      const [works, results, links] = await Promise.all([
        tx.work.findMany({
          where: {
            ...publishedWork(),
            showId: show.id,
            ...(!p ? { teamId: String(show.teamId), seasonId: String(show.seasonId) } : {}),
          },
          select: { id: true, eventId: true },
        }),
        tx.eventResult.findMany({
          where: {
            showId: show.id,
            published: true,
            ...(!p ? { teamId: String(show.teamId) } : {}),
          },
          select: { id: true, eventId: true },
        }),
        tx.showMusic.findMany({
          where: { showId: show.id },
          orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        }),
      ]);
      const events = await tx.event.findMany({
        where: {
          id: {
            in: [
              ...results.map((r) => r.eventId),
              ...works.flatMap((w) => (w.eventId ? [w.eventId] : [])),
            ],
          },
          ...(!p ? { seasonId: String(show.seasonId) } : {}),
          deletedAt: null,
          status: { in: ['PUBLISHED', 'ARCHIVED'] },
        },
        select: { id: true },
      });
      const music = [];
      for (const link of links) {
        const piece = await tx.musicPiece.findFirst({
          where: {
            id: link.musicId,
            deletedAt: null,
            ...(!p ? { status: 'PUBLISHED' } : {}),
            mergedIntoId: null,
          },
        });
        if (!piece) continue;
        const person = link.arrangedByPersonId
          ? await tx.person.findUnique({ where: { id: link.arrangedByPersonId } })
          : null;
        const visible = person && (p || (await this.access.personPublic(tx, person)));
        music.push({
          ...schoolRecord(link),
          showId: link.showId,
          music: this.catalog.view('music', piece, true),
          ...(visible
            ? { arrangedByPersonId: person.id, arrangedByText: person.displayName }
            : p && link.arrangedByText
              ? { arrangedByText: link.arrangedByText }
              : {}),
          ...(link.licenseNote ? { licenseNote: link.licenseNote } : {}),
          sort: link.sort,
        });
      }
      const publication = await resultPublication(
        tx,
        events.map((e) => e.id),
      );
      const eventIds = new Set(events.map((e) => e.id));
      const publicLink = (eventId: string) =>
        eventIds.has(eventId) && publication(eventId, String(show.teamId)) === null;
      return {
        workIds: works.filter((w) => p || !w.eventId || publicLink(w.eventId)).map((w) => w.id),
        resultIds: results
          .filter((r) => (p ? eventIds.has(r.eventId) : publicLink(r.eventId)))
          .map((r) => r.id),
        music,
      };
    };
    return p
      ? this.access.run(p, read, 'ecosystem_graph', false)
      : this.access.db.client.$transaction(read);
  }
  async music(p: Principal, showId: string, input: ShowMusicInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const show = await this.catalog.row(tx, 'shows', showId);
      await this.access.manageTeam(tx, p, String(show.teamId));
      const music = await this.catalog.row(tx, 'music', input.musicId);
      if (input.arrangedByPersonId) await this.catalog.row(tx, 'people', input.arrangedByPersonId);
      const old = await tx.showMusic.findUnique({
        where: { showId_musicId: { showId: show.id, musicId: music.id } },
      });
      const row = await tx.showMusic.upsert({
        where: { showId_musicId: { showId: show.id, musicId: music.id } },
        create: { id: ulid(), showId: show.id, ...input, musicId: music.id },
        update: { ...input, musicId: music.id, version: { increment: 1 } },
      });
      await this.access.log(tx, p, actor, 'show.music_linked', 'show_music', row.id, old, row);
      return {
        ...schoolRecord(row),
        showId: row.showId,
        music: this.catalog.view('music', music),
        ...(row.arrangedByPersonId ? { arrangedByPersonId: row.arrangedByPersonId } : {}),
        ...(row.arrangedByText ? { arrangedByText: row.arrangedByText } : {}),
        ...(row.licenseNote ? { licenseNote: row.licenseNote } : {}),
        sort: row.sort,
      };
    });
  }
  async removeMusic(p: Principal, showId: string, musicId: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const show = await this.catalog.row(tx, 'shows', showId);
      await this.access.manageTeam(tx, p, String(show.teamId));
      const old = await tx.showMusic.findUnique({
        where: { showId_musicId: { showId: show.id, musicId } },
      });
      if (!old) throw new BizException('NOT_FOUND');
      await tx.showMusic.delete({ where: { id: old.id } });
      await this.access.log(tx, p, actor, 'show.music_removed', 'show_music', old.id, old, {});
      return { ok: true };
    });
  }
  async creditList(p: Principal, q: PlanListQueryDto, lang?: string) {
    return this.access.run(
      p,
      async (tx) => {
        const people =
          p.typ === 'user'
            ? await tx.person.findMany({
                where: { userId: p.id, deletedAt: null },
                select: { id: true },
              })
            : [];
        const orgs =
          p.typ === 'user'
            ? await tx.orgMember.findMany({
                where: { userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
                select: { orgId: true },
              })
            : [];
        const where = {
          ...(q.scopeId ? { showId: q.scopeId } : {}),
          ...(q.status ? { status: q.status } : {}),
          ...(p.typ === 'user'
            ? {
                OR: [
                  { initiatorUserId: p.id },
                  { subjectType: 'PERSON', subjectId: { in: people.map((r) => r.id) } },
                  { subjectType: 'ORG', subjectId: { in: orgs.map((r) => r.orgId) } },
                ],
              }
            : {}),
        };
        const [rows, total] = await Promise.all([
          tx.credit.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          }),
          tx.credit.count({ where }),
        ]);
        if (lang === undefined) return pageResult(rows.map(creditView), total, q);
        const [shows, locales, graph] = await Promise.all([
          tx.show.findMany({ where: { id: { in: rows.map((r) => r.showId) } } }),
          tx.locale.findMany(),
          tx.featureFlag.findUnique({ where: { key: 'graph' } }),
        ]);
        const [teams, seasons] = await Promise.all([
          tx.team.findMany({ where: { id: { in: shows.map((s) => s.teamId) } } }),
          tx.season.findMany({ where: { id: { in: shows.map((s) => s.seasonId) } } }),
        ]);
        const items: MyCreditDto[] = rows.map((r) => {
          const show = shows.find((s) => s.id === r.showId),
            team = teams.find((t) => t.id === show?.teamId),
            season = seasons.find((s) => s.id === show?.seasonId);
          return {
            ...creditView(r),
            show: show
              ? {
                  id: show.id,
                  slug: show.id,
                  title: resolveText(show.title, lang, locales).value,
                  teamName: resolveText(team?.name, lang, locales).value,
                  seasonYear: season?.year ?? null,
                  public: !!(
                    graph?.enabled &&
                    show.status === 'PUBLISHED' &&
                    !show.deletedAt &&
                    !show.mergedIntoId &&
                    team?.status === 'PUBLISHED' &&
                    !team.deletedAt &&
                    !team.mergedIntoId &&
                    season?.status === 'PUBLISHED' &&
                    !season.deletedAt
                  ),
                }
              : null,
          };
        });
        return pageResult(items, total, q);
      },
      'ecosystem_graph',
      false,
    );
  }
  async mentorshipList(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const person =
          p.typ === 'user' ? await tx.person.findUnique({ where: { userId: p.id } }) : null;
        const where = {
          ...(q.status ? { status: q.status } : {}),
          ...(p.typ === 'user'
            ? { OR: [{ mentorPersonId: person?.id ?? '' }, { menteePersonId: person?.id ?? '' }] }
            : {}),
        };
        return pageResult(
          (
            await tx.mentorship.findMany({
              where,
              orderBy: { createdAt: 'desc' },
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
            })
          ).map(mentorshipView),
          await tx.mentorship.count({ where }),
          q,
        );
      },
      'ecosystem_graph',
      false,
    );
  }
  private async subject(tx: GraphTx, p: Principal, type: string, id: string | null) {
    if (p.typ === 'admin') return true;
    if (type === 'PERSON' && id)
      return !!(await tx.person.findFirst({
        where: { id, userId: p.id, deletedAt: null, mergedIntoId: null },
      }));
    return type === 'ORG' && id ? this.access.orgAllowed(tx, p, id) : false;
  }
  private async publicCredit(
    tx: GraphTx,
    r: Credit,
    lang: string,
    locales: Locale[],
    canShow: Awaited<ReturnType<typeof creditPrivacy>>,
  ): Promise<CreditPublicDto | null> {
    if (r.status !== 'CONFIRMED') return null;
    const view = (
      type: 'PERSON' | 'ORG',
      id: string,
      slug: string,
      name: string,
    ): CreditPublicDto => ({
      id: r.id,
      showId: r.showId,
      subjectType: type,
      subjectId: id,
      nameText: name,
      role: r.role as CreditPublicDto['role'],
      status: 'CONFIRMED',
      ...(r.roleNote ? { roleNote: r.roleNote } : {}),
      ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
      subject: { type, id, slug, name },
    });
    if (r.subjectType === 'PERSON' && r.subjectId) {
      const person = await tx.person.findUnique({ where: { id: r.subjectId } });
      return person && canShow(person.userId, r.id) && (await this.access.personPublic(tx, person))
        ? view(
            'PERSON',
            person.id,
            person.slug,
            resolveText(person.names, lang, locales).value || person.displayName,
          )
        : null;
    }
    if (r.subjectType === 'ORG' && r.subjectId) {
      const org = await tx.organization.findFirst({
        where: { id: r.subjectId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
      });
      if (org && (await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled)
        return view('ORG', org.id, org.slug, resolveText(org.name, lang, locales).value);
    }
    // Unclaimed name-only credits have no verified age/visibility; they remain in the managed view.
    return null;
  }
  async credits(showId: string, p?: Principal, lang = 'zh-CN') {
    const read = async (tx: GraphTx) => {
      const show = p
        ? await this.catalog.row(tx, 'shows', showId)
        : await this.catalog.publicRow(tx, 'shows', showId);
      if (p) await this.access.manageTeam(tx, p, String(show.teamId));
      const rows = await tx.credit.findMany({
        where: { showId: show.id },
        orderBy: { createdAt: 'asc' },
      });
      if (p) return rows.map(creditView);
      const locales = await tx.locale.findMany();
      const canShow = await creditPrivacy(
        tx,
        rows.filter((r) => r.subjectType === 'PERSON' && r.status === 'CONFIRMED').map((r) => r.id),
      );
      const visible = await Promise.all(
        rows.map((r) => this.publicCredit(tx, r, lang, locales, canShow)),
      );
      return visible.filter((r): r is NonNullable<typeof r> => r !== null);
    };
    return p
      ? this.access.run(p, read, 'ecosystem_graph', false)
      : this.access.db.client.$transaction(read);
  }
  async credit(p: Principal, showId: string, input: CreditInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const show = await this.catalog.row(tx, 'shows', showId);
      if (input.showId !== show.id || (input.sectionCode?.length ?? 0) > 64)
        throw new BizException('VALIDATION_FAILED');
      if (input.subjectType === 'NAME_ONLY') {
        if (input.subjectId || !input.nameText?.trim()) throw new BizException('VALIDATION_FAILED');
      } else {
        if (!input.subjectId || input.nameText) throw new BizException('VALIDATION_FAILED');
        await this.catalog.row(
          tx,
          input.subjectType === 'PERSON' ? 'people' : 'orgs',
          input.subjectId,
        );
      }
      const team = await this.access.teamAllowed(tx, p, String(show.teamId)),
        subject = await this.subject(tx, p, input.subjectType, input.subjectId ?? null);
      if (!team && !subject) throw new BizException('FORBIDDEN');
      const old = await tx.credit.findFirst({
        where: {
          showId: show.id,
          subjectType: input.subjectType,
          subjectId: input.subjectId ?? null,
          nameText: input.subjectId ? null : input.nameText?.trim(),
          role: input.role,
          status: { not: 'REJECTED' },
        },
      });
      if (old) return creditView(old);
      const row = await tx.credit.create({
        data: {
          id: ulid(),
          ...input,
          showId: show.id,
          nameText: input.nameText?.trim(),
          initiatedBy: p.typ === 'admin' ? 'ADMIN' : team ? 'TEAM' : 'SUBJECT',
          initiatorUserId: p.id,
        },
      });
      if (input.subjectType === 'PERSON' && input.subjectId) {
        const person = await tx.person.findUniqueOrThrow({ where: { id: input.subjectId } });
        if (person.userId)
          await schoolNotice(
            tx,
            person.userId,
            'credit_invited',
            '收到节目署名邀请',
            '核对合作记录后确认或拒绝。',
            '/learn/me',
          );
      }
      await this.access.log(tx, p, actor, 'credit.invited', 'credits', row.id, null, row);
      return creditView(row);
    });
  }
  async creditDecision(
    p: Principal,
    id: string,
    action: 'CONFIRM' | 'DISPUTE' | 'REJECT',
    reason: string,
    actor: AuditActor,
  ) {
    return this.access.run(p, async (tx) => {
      if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
      const old = await tx.credit.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      const show = await this.catalog.row(tx, 'shows', old.showId);
      const team = await this.access.teamAllowed(tx, p, String(show.teamId)),
        subject = await this.subject(tx, p, old.subjectType, old.subjectId);
      if (!team && !subject) throw new BizException('FORBIDDEN');
      if (action === 'DISPUTE') {
        if (!['INVITED', 'CONFIRMED'].includes(old.status))
          throw new BizException('INVALID_STATE_TRANSITION');
      } else {
        if (old.status !== 'INVITED' && !(p.typ === 'admin' && old.status === 'DISPUTED'))
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          p.typ !== 'admin' &&
          (old.initiatorUserId === p.id || !(old.initiatedBy === 'SUBJECT' ? team : subject))
        )
          throw new BizException('FORBIDDEN');
      }
      const row = await tx.credit.update({
        where: { id },
        data: {
          status:
            action === 'CONFIRM' ? 'CONFIRMED' : action === 'DISPUTE' ? 'DISPUTED' : 'REJECTED',
          confirmedAt: action === 'CONFIRM' ? new Date() : null,
          version: { increment: 1 },
        },
      });
      if (action === 'CONFIRM') {
        await recordTeamChange(tx, {
          teamId: String(show.teamId),
          kind: 'credit',
          dedupeKey: row.id + ':' + row.version,
        });
        if (await analyticsEnabled(tx))
          await recordActivity(tx, {
            type: 'credit_confirmed',
            userId: p.typ === 'user' ? p.id : undefined,
            targetType: 'CREDIT',
            targetId: row.id,
            teamId: String(show.teamId),
            dedupeKey: String(row.version),
          });
      }
      await this.access.log(
        tx,
        p,
        actor,
        'credit.' + action.toLowerCase(),
        'credits',
        id,
        old,
        row,
        reason,
      );
      return creditView(row);
    });
  }
  async mentorship(p: Principal, input: MentorshipInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      graphYear(input.sinceYear);
      if (input.mentorPersonId === input.menteePersonId)
        throw new BizException('VALIDATION_FAILED');
      const people = await tx.person.findMany({
        where: {
          id: { in: [input.mentorPersonId, input.menteePersonId] },
          deletedAt: null,
          mergedIntoId: null,
        },
      });
      if (people.length !== 2 || (p.typ !== 'admin' && !people.some((r) => r.userId === p.id)))
        throw new BizException('FORBIDDEN');
      for (const person of people)
        if (person.userId) await lockAccount(tx, person.userId, { active: true });
      const old = await tx.mentorship.findUnique({
        where: {
          mentorPersonId_menteePersonId: {
            mentorPersonId: input.mentorPersonId,
            menteePersonId: input.menteePersonId,
          },
        },
      });
      if (old && old.status !== 'REJECTED') return mentorshipView(old);
      const row = old
        ? await tx.mentorship.update({
            where: { id: old.id },
            data: { ...input, initiatedBy: p.id, status: 'PENDING', version: { increment: 1 } },
          })
        : await tx.mentorship.create({ data: { id: ulid(), ...input, initiatedBy: p.id } });
      const other = people.find((r) => r.userId !== p.id);
      if (other?.userId)
        await schoolNotice(
          tx,
          other.userId,
          'mentorship_requested',
          '收到师承关系确认',
          '请核实关系后确认或拒绝。',
        );
      await this.access.log(tx, p, actor, 'mentorship.requested', 'mentorships', row.id, old, row);
      return mentorshipView(row);
    });
  }
  async mentorshipDecision(
    p: Principal,
    id: string,
    approve: boolean,
    reason: string,
    actor: AuditActor,
  ) {
    return this.access.run(p, async (tx) => {
      const old = await tx.mentorship.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
      const people = await tx.person.findMany({
        where: {
          id: { in: [old.mentorPersonId, old.menteePersonId] },
          deletedAt: null,
          mergedIntoId: null,
        },
      });
      if (
        people.length !== 2 ||
        (p.typ !== 'admin' && (old.initiatedBy === p.id || !people.some((r) => r.userId === p.id)))
      )
        throw new BizException('FORBIDDEN');
      for (const person of people)
        if (person.userId) await lockAccount(tx, person.userId, { active: true });
      if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
      const row = await tx.mentorship.update({
        where: { id },
        data: { status: approve ? 'CONFIRMED' : 'REJECTED', version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'mentorship.decided',
        'mentorships',
        id,
        old,
        row,
        reason,
      );
      return mentorshipView(row);
    });
  }
  async resume(id: string, lang = 'zh-CN') {
    return this.access.db.client.$transaction(async (tx) => {
      const person = (await this.catalog.publicRow(tx, 'people', id)) as unknown as Person;
      if (person.userId) {
        const resume = await resumeSources(tx, person.userId, this.access, this.policies, lang);
        const codes = await tx.verifyCode.findMany({
          where: {
            targetType: 'CREDIT',
            targetId: { in: resume.items.filter((i) => i.kind === 'CREDIT').map((i) => i.id) },
            revokedAt: null,
          },
          orderBy: { createdAt: 'asc' },
        });
        return {
          person: this.catalog.view('people', person, true),
          claimed: true,
          items: resume.items
            .filter((i) => i.visibility === 'PUBLIC')
            .map((i) => {
              const code =
                i.kind === 'CREDIT' ? codes.find((c) => c.targetId === i.id)?.code : undefined;
              return {
                id: i.id,
                kind: i.kind,
                title: i.title,
                year: i.year,
                subjectId: i.subjectId,
                slug: i.source.path.split('/').pop() ?? i.subjectId,
                source: i.source,
                ...(code ? { verifyCode: code } : {}),
                ...(i.role ? { role: i.role } : {}),
                ...(i.toYear != null ? { toYear: i.toYear } : {}),
              };
            }),
        };
      }
      const locales = await tx.locale.findMany();
      const credits = await tx.credit.findMany({
        where: { subjectType: 'PERSON', subjectId: person.id, status: 'CONFIRMED' },
      });
      const items = [];
      const memberships = await tx.teamMember.findMany({
        where: {
          status: 'CONFIRMED',
          OR: [{ personId: person.id }, ...(person.userId ? [{ userId: person.userId }] : [])],
        },
      });
      for (const member of memberships) {
        if (member.graduatedAt) continue; // Unclaimed alumni records are private until the account owner chooses visibility.
        const team = await tx.team.findFirst({
          where: { id: member.teamId, deletedAt: null, status: 'PUBLISHED', mergedIntoId: null },
        });
        if (team)
          items.push({
            id: member.id,
            kind: member.graduatedAt ? 'ALUMNI' : 'TEAM_MEMBER',
            title: resolveText(team.name, lang, locales).value,
            slug: team.slug,
            role: member.role,
            ...(member.toYear != null ? { toYear: member.toYear } : {}),
            year: member.fromYear ?? member.createdAt.getUTCFullYear(),
            subjectId: team.id,
          });
      }
      const mentorships = await tx.mentorship.findMany({
        where: {
          status: 'CONFIRMED',
          OR: [{ mentorPersonId: person.id }, { menteePersonId: person.id }],
        },
      });
      for (const link of mentorships) {
        const other = await tx.person.findUnique({
          where: {
            id: link.mentorPersonId === person.id ? link.menteePersonId : link.mentorPersonId,
          },
        });
        if (other && (await this.access.personPublic(tx, other)))
          items.push({
            id: link.id,
            kind: 'MENTORSHIP',
            title: resolveText(other.names, lang, locales).value || other.displayName,
            slug: other.slug,
            role: link.mentorPersonId === person.id ? 'MENTOR' : 'MENTEE',
            year: link.sinceYear ?? link.createdAt.getUTCFullYear(),
            subjectId: other.id,
          });
      }
      for (const credit of credits) {
        const show = await tx.show.findFirst({
          where: { id: credit.showId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        });
        if (!show || (await this.access.team(tx, show.teamId)).status !== 'PUBLISHED') continue;
        const season = await tx.season.findUnique({ where: { id: show.seasonId } });
        if (!season || season.deletedAt || season.status !== 'PUBLISHED') continue;
        items.push({
          id: credit.id,
          kind: 'CREDIT',
          title: resolveText(show.title, lang, locales).value,
          slug: show.id,
          role: credit.role,
          year: season.year,
          subjectId: show.id,
        });
      }
      const codes = await tx.verifyCode.findMany({
        where: {
          targetType: 'CREDIT',
          targetId: { in: credits.map((c) => c.id) },
          revokedAt: null,
        },
        orderBy: { createdAt: 'asc' },
      });
      return {
        person: this.catalog.view('people', person, true),
        claimed: false,
        items: items
          .sort((a, b) => b.year - a.year)
          .map((item) => {
            const code =
              item.kind === 'CREDIT' ? codes.find((c) => c.targetId === item.id)?.code : undefined;
            return { ...item, ...(code ? { verifyCode: code } : {}) };
          }),
      };
    });
  }
}
