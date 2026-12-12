import { currentMemberWhere } from './activity-facts';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import type { AuditActor } from '../../common/audit';
import type { Principal } from '../auth/sessions';
import { SchoolAccess, type SchoolTx, memberDisplayName } from './school-access';
import type {
  RehearsalPlanDto,
  RehearsalReplyDto,
  RollCallDto,
  RehearsalBoardDto,
} from './rehearsals.dto';

function invalid(field: string, message: string): never {
  throw new BizException('VALIDATION_FAILED', 400, [{ field, message }]);
}

@Injectable()
export class TeamRehearsals {
  constructor(private readonly access: SchoolAccess) {}
  private async roster(tx: SchoolTx, teamId: string, userId?: string) {
    const rows = await tx.teamMember.findMany({
      where: {
        teamId,
        ...currentMemberWhere(userId ?? ''),
        role: { not: 'ALUMNI' },
        userId: userId ?? { not: null },
      },
      select: { id: true, userId: true, sectionCode: true },
      orderBy: [{ sectionCode: 'asc' }, { id: 'asc' }],
    });
    const users = await tx.user.findMany({
      where: { id: { in: rows.map((r) => r.userId!) }, status: 'ACTIVE' },
      select: { id: true, nickname: true, birthDate: true, isMinor: true },
    });
    const names = new Map(users.map((u) => [u.id, memberDisplayName(u)]));
    return new Map(
      rows
        .filter((r) => names.has(r.userId!))
        .map((r) => [
          r.id,
          {
            memberId: r.id,
            name: names.get(r.userId!)!,
            sectionCode: r.sectionCode,
            userId: r.userId!,
          },
        ]),
    );
  }
  private async guard(tx: SchoolTx, p: Principal, id: string, manage: boolean) {
    if (manage) await this.access.teamPermission(tx, p, id);
    else {
      const team = await tx.team.findFirst({
        where: { id, deletedAt: null },
        select: { schoolId: true },
      });
      if (!team) throw new BizException('NOT_FOUND');
      if (team.schoolId) await this.access.school(tx, team.schoolId);
    }
    const roster = await this.roster(tx, id, manage ? undefined : p.id);
    if (!manage && !roster.size) throw new BizException('FORBIDDEN');
    return roster;
  }
  async board(
    p: Principal,
    teamId: string,
    manage: boolean,
    focus?: string,
  ): Promise<RehearsalBoardDto> {
    return this.access.run(
      p,
      async (tx) => {
        const members = await this.guard(tx, p, teamId, manage);
        const ids = manage
          ? undefined
          : (
              await tx.rehearsalSeat.findMany({
                where: { userId: p.id, memberId: { in: [...members.keys()] } },
                select: { rehearsalId: true },
              })
            ).map((s) => s.rehearsalId);
        const base = { teamId, ...(ids ? { id: { in: ids } } : {}) };
        const now = new Date();
        // Never let past rehearsals push the next meeting out of the list.
        const sessions = [
          ...(await tx.teamRehearsal.findMany({
            where: { ...base, startsAt: { gte: now } },
            orderBy: [{ cancelled: 'asc' }, { startsAt: 'asc' }, { id: 'asc' }],
            take: 20,
          })),
          ...(await tx.teamRehearsal.findMany({
            where: { ...base, startsAt: { lt: now } },
            orderBy: [{ cancelled: 'asc' }, { startsAt: 'desc' }, { id: 'desc' }],
            take: 10,
          })),
        ];
        if (
          typeof focus === 'string' &&
          /^[0-9A-HJKMNP-TV-Z]{26}$/.test(focus) &&
          ids?.includes(focus) &&
          !sessions.some((s) => s.id === focus)
        ) {
          const selected = await tx.teamRehearsal.findFirst({ where: { id: focus, teamId } });
          if (selected) sessions.unshift(selected);
        }
        const seats = await tx.rehearsalSeat.findMany({
          where: {
            rehearsalId: { in: sessions.map((s) => s.id) },
            ...(!manage ? { userId: p.id } : {}),
          },
          orderBy: { memberId: 'asc' },
        });
        const publicMember = (m: {
          memberId: string;
          name: string;
          sectionCode: string | null;
        }) => ({ memberId: m.memberId, name: m.name, sectionCode: m.sectionCode });
        return {
          members: manage ? [...members.values()].map(publicMember) : [],
          sessions: sessions
            .map(({ id, title, version, venue, edition, startsAt, cancelled, showId }) => ({
              id,
              title,
              version,
              venue,
              edition,
              startsAt,
              cancelled,
              showId,
              seats: seats.flatMap((s) => {
                const member = members.get(s.memberId);
                if (s.rehearsalId !== id || !member || s.userId !== member.userId) return [];
                return [
                  {
                    ...publicMember(member),
                    position: s.position,
                    previous: s.previous,
                    version: s.version,
                    intent: s.intent,
                    confirmation: s.confirmation,
                    attendance: s.attendance,
                  },
                ];
              }),
            }))
            .filter((s) => manage || s.seats.length > 0),
        };
      },
      false,
    );
  }
  private async lock(tx: SchoolTx, teamId: string, id: string, version?: number) {
    await tx.$queryRaw`SELECT id FROM team_rehearsals WHERE id=${id} FOR UPDATE`;
    const row = await tx.teamRehearsal.findFirst({ where: { teamId, id } });
    if (!row) throw new BizException('NOT_FOUND');
    if (row.cancelled || row.version !== version) throw new BizException('VERSION_CONFLICT');
    return row;
  }
  async plan(p: Principal, teamId: string, input: RehearsalPlanDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const members = await this.guard(tx, p, teamId, true);
      const prev = input.id ? await this.lock(tx, teamId, input.id, input.version) : null;
      const id = prev?.id ?? ulid();
      if (!prev && (input.cancelled || input.version)) invalid('id', 'Missing rehearsal to update');
      if (prev && prev.startsAt.getTime() <= Date.now())
        invalid('startsAt', 'Rehearsal already started');
      const startsAt = new Date(input.startsAt);
      if (
        !input.cancelled &&
        (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now())
      )
        invalid('startsAt', 'Choose a future time');
      if (
        input.showId &&
        !input.cancelled &&
        !(await tx.show.count({
          where: { id: input.showId, teamId, deletedAt: null, mergedIntoId: null },
        }))
      )
        invalid('showId', 'Unknown team programme');
      const oldSeats = prev ? await tx.rehearsalSeat.findMany({ where: { rehearsalId: id } }) : [];
      const old = new Map(oldSeats.map((s) => [s.memberId, s]));
      const info = {
        title: input.title.trim(),
        edition: input.edition.trim(),
        venue: input.venue.trim(),
        startsAt,
        showId: input.showId ?? null,
      };
      const moved =
        !!prev && (prev.startsAt.getTime() !== startsAt.getTime() || prev.venue !== info.venue);
      const changedShow = !!prev && (prev.showId !== info.showId || prev.title !== info.title);
      if (!input.cancelled) {
        const accounts = new Set(input.seats.map((s) => members.get(s.memberId)?.userId));
        if (accounts.has(undefined) || accounts.size !== input.seats.length)
          invalid('seats', 'Select each active team account once');
      }
      const next = new Set(input.seats.map((s) => s.memberId));
      const notify = new Map<string, string>();
      const changed: string[] = [];
      if (prev) {
        await tx.teamRehearsal.update({
          where: { id },
          data: { ...(input.cancelled ? { cancelled: true } : info), version: { increment: 1 } },
        });
      } else {
        await tx.teamRehearsal.create({ data: { ...info, id, teamId, createdBy: p.id } });
      }
      for (const seat of oldSeats) {
        if (input.cancelled || !next.has(seat.memberId)) {
          if (members.get(seat.memberId)?.userId === seat.userId)
            notify.set(
              seat.userId,
              input.cancelled ? '本场排练已取消。' : '本场排练安排已调整，你无需参加。',
            );
        }
      }
      if (!input.cancelled) {
        const remove = oldSeats
          .filter((s) => !next.has(s.memberId) || members.get(s.memberId)?.userId !== s.userId)
          .map((s) => s.memberId);
        if (remove.length)
          await tx.rehearsalSeat.deleteMany({
            where: { rehearsalId: id, memberId: { in: remove } },
          });
        const added: { memberId: string; rehearsalId: string; position: string; userId: string }[] =
          [];
        for (const assignment of input.seats) {
          const { memberId } = assignment;
          const member = members.get(memberId);
          if (!member) invalid('seats', 'Select active members of this team');
          const seat = old.get(memberId);
          const position = assignment.position.trim();
          if (!seat || seat.userId !== member.userId) {
            added.push({ memberId, rehearsalId: id, position, userId: member.userId });
            notify.set(member.userId, '请核对个人位置并回复预计出席情况。');
            changed.push(memberId);
            continue;
          }
          const positionChanged = seat.position !== position || changedShow;
          if (moved || positionChanged) {
            await tx.rehearsalSeat.update({
              where: { rehearsalId_memberId: { rehearsalId: id, memberId } },
              data: {
                version: { increment: 1 },
                ...(moved ? { intent: null } : {}),
                ...(positionChanged
                  ? { position, previous: seat.position, confirmation: null }
                  : {}),
              },
            });
            changed.push(memberId);
            notify.set(
              member.userId,
              (moved ? '集合安排有变化，请重新回复出席意向。' : '') +
                (positionChanged ? '请重新核对节目与个人位置。' : ''),
            );
          } else if (prev?.edition !== info.edition)
            notify.set(member.userId, '排练版本已更新，你的位置保持不变。');
        }
        if (added.length) await tx.rehearsalSeat.createMany({ data: added });
      }
      if (notify.size)
        await tx.notification.createMany({
          data: [...notify].map(([userId, body]) => ({
            id: ulid(),
            userId,
            key: 'team_notice',
            title: input.cancelled ? '排练已取消' : '乐团排练安排',
            body,
            link: '/learn/teams?teamId=' + teamId + '&rehearsal=' + id,
          })),
        });
      await this.access.log(
        tx,
        p,
        actor,
        'rehearsal.plan',
        'team_rehearsal',
        id,
        prev ? { version: prev.version } : null,
        { teamId, edition: info.edition, cancelled: !!input.cancelled, changed: changed.length },
      );
      return { ok: true };
    });
  }
  async respond(
    p: Principal,
    teamId: string,
    id: string,
    input: RehearsalReplyDto | RollCallDto,
    actor: AuditActor,
  ) {
    return this.access.run(p, async (tx) => {
      const roll = 'attendance' in input;
      const members = await this.guard(tx, p, teamId, roll);
      const session = await this.lock(tx, teamId, id, input.version);
      const started = session.startsAt.getTime() <= Date.now();
      if (roll !== started)
        invalid('startsAt', started ? 'Replies have closed' : 'Roll call opens at rehearsal time');
      const seat = await tx.rehearsalSeat.findFirst({
        where: {
          rehearsalId: id,
          ...(roll
            ? { memberId: input.memberId }
            : { userId: p.id, memberId: { in: [...members.keys()] } }),
        },
      });
      if (!seat || members.get(seat.memberId)?.userId !== seat.userId)
        throw new BizException('FORBIDDEN');
      if (seat.version !== input.seatVersion) throw new BizException('VERSION_CONFLICT');
      const data = roll
        ? { attendance: input.attendance === 'UNMARKED' ? null : input.attendance }
        : { intent: input.intent, confirmation: input.confirmation };
      await tx.rehearsalSeat.update({
        where: { rehearsalId_memberId: { rehearsalId: id, memberId: seat.memberId } },
        data: { ...data, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        roll ? 'rehearsal.attendance' : 'rehearsal.reply',
        'team_rehearsal',
        id,
        { version: seat.version },
        { memberId: seat.memberId, ...data },
      );
      return { ok: true };
    });
  }
}
