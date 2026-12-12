import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { Camp, CampEnrollment, Challenge, Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { activeRoles } from '../ecosystem/identity';
import { currentMemberWhere } from '../ecosystem/activity-facts';
import { policyMinor } from '../ecosystem/policies';
import { schoolRecord } from '../ecosystem/school-access';
import {
  CampInputDto,
  CampPatchDto,
  ChallengeInputDto,
  ChallengePatchDto,
  CheckInInputDto,
} from '../ecosystem/learning.dto';
import {
  CampEnrollmentPatchDto,
  CampQueryDto,
  ChallengeQueryDto,
  CampHeadQueryDto,
} from './camps.dto';
import { campDates, campStatus } from './camp-rules';
import { beijingDay } from './checkin-rules';

@Injectable()
export class Camps {
  constructor(private readonly access: GraphAccess) {}
  private run<T>(p: Principal | undefined, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    if (p) return this.access.run(p, fn, 'ecosystem_learning', write, 'learning');
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx, 'learning');
      return fn(tx);
    });
  }
  heads(p: Principal, q: CampHeadQueryDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const adultOn = new Date(new Date().toISOString().slice(0, 10));
      adultOn.setUTCFullYear(adultOn.getUTCFullYear() - 18);
      const where: Prisma.UserWhereInput = {
        status: 'ACTIVE',
        isMinor: false,
        birthDate: { lte: adultOn },
        ...(q.q ? { OR: [{ id: q.q }, { nickname: { contains: q.q } }] } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.user.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: { id: 'asc' },
          select: { id: true, nickname: true },
        }),
        tx.user.count({ where }),
      ]);
      return pageResult(
        rows.map((u) => ({ id: u.id, displayName: u.nickname })),
        total,
        q,
      );
    });
  }
  private async count(tx: GraphTx, id: string) {
    return tx.campEnrollment.count({
      where: { campId: id, status: { in: ['ENROLLED', 'COMPLETED'] } },
    });
  }
  private async campView(tx: GraphTx, c: Camp, userId?: string) {
    const [count, teacher, enrollment] = await Promise.all([
      this.count(tx, c.id),
      tx.user.findFirst({
        where: { id: c.headTeacherId, status: 'ACTIVE' },
        select: { nickname: true },
      }),
      userId
        ? tx.campEnrollment.findUnique({ where: { campId_userId: { campId: c.id, userId } } })
        : null,
    ]);
    return {
      ...schoolRecord(c),
      title: c.title,
      sectionCode: c.sectionCode,
      level: c.level,
      term: c.term,
      headTeacherId: c.headTeacherId,
      headTeacherName: teacher?.nickname ?? '营负责人',
      capacity: c.capacity,
      enrolledCount: count,
      remaining: Math.max(0, c.capacity - count),
      ...(c.spaceId ? { spaceId: c.spaceId } : {}),
      startAt: c.startAt.toISOString(),
      endAt: c.endAt.toISOString(),
      status: campStatus(c.status, c.endAt, count, c.capacity),
      ...(enrollment ? { enrollmentStatus: enrollment.status } : {}),
    };
  }
  private async enrollmentView(tx: GraphTx, e: CampEnrollment) {
    const [camp, user] = await Promise.all([
      tx.camp.findUnique({ where: { id: e.campId } }),
      tx.user.findUnique({ where: { id: e.userId }, select: { nickname: true, status: true } }),
    ]);
    return {
      ...schoolRecord(e),
      campId: e.campId,
      campTitle: camp?.title ?? '',
      userId: e.userId,
      userName: user?.status === 'ACTIVE' ? user.nickname : '已停用学员',
      status: e.status,
      joinedAt: e.joinedAt.toISOString(),
    };
  }
  list(p: Principal | undefined, q: CampQueryDto) {
    return this.run(p, false, async (tx) => {
      const where: Prisma.CampWhereInput = {
        sectionCode: q.sectionCode,
        level: q.level,
        AND: [
          ...(p?.typ === 'admin' ? [] : [{ status: { not: 'DRAFT' } }]),
          ...(q.status
            ? [
                {
                  status: q.status === 'CLOSED' ? { not: 'DRAFT' } : q.status,
                  ...(q.status === 'OPEN' ? { endAt: { gt: new Date() } } : {}),
                  ...(q.status === 'CLOSED'
                    ? { OR: [{ status: 'CLOSED' }, { endAt: { lte: new Date() } }] }
                    : {}),
                },
              ]
            : []),
        ],
      };
      const [rows, total] = await Promise.all([
        tx.camp.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
        }),
        tx.camp.count({ where }),
      ]);
      return pageResult(
        await Promise.all(
          rows.map((c) => this.campView(tx, c, p?.typ === 'user' ? p.id : undefined)),
        ),
        total,
        q,
      );
    });
  }
  get(p: Principal | undefined, id: string) {
    return this.run(p, false, async (tx) => {
      const c = await this.access.camp(tx, id);
      if (c.status === 'DRAFT' && p?.typ !== 'admin') throw new BizException('NOT_FOUND');
      return this.campView(tx, c, p?.typ === 'user' ? p.id : undefined);
    });
  }
  private async validateCamp(tx: GraphTx, input: CampInputDto) {
    if (!input.title.trim() || !input.term.trim()) throw new BizException('VALIDATION_FAILED');
    campDates(input.startAt, input.endAt);
    if (
      !(await tx.expertSpecialty.count({
        where: { code: input.sectionCode, enabled: true, track: true },
      }))
    )
      throw new BizException('NOT_FOUND');
    const teacher = await tx.user.findFirst({
      where: { id: input.headTeacherId, status: 'ACTIVE' },
    });
    if (!teacher || policyMinor(teacher))
      throw new BizException('VALIDATION_FAILED', 422, { reason: 'ADULT_HEAD_REQUIRED' });
    // Community spaces are connected by the community module; reject unresolved references.
    if (input.spaceId)
      throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'SPACE_NOT_AVAILABLE' });
  }
  private async assignHead(tx: GraphTx, c: Camp, actor: AuditActor, previous?: string) {
    if (previous && previous !== c.headTeacherId)
      await tx.scopeRole.updateMany({
        where: {
          scopeType: 'CAMP',
          scopeId: c.id,
          userId: previous,
          role: 'CAMP_HEAD',
          status: 'ACTIVE',
        },
        data: { status: 'REVOKED', version: { increment: 1 } },
      });
    if (
      !(await tx.scopeRole.count({
        where: {
          ...activeRoles(),
          scopeType: 'CAMP',
          scopeId: c.id,
          userId: c.headTeacherId,
          role: 'CAMP_HEAD',
        },
      }))
    )
      await tx.scopeRole.create({
        data: {
          id: ulid(),
          scopeType: 'CAMP',
          scopeId: c.id,
          userId: c.headTeacherId,
          role: 'CAMP_HEAD',
          status: 'ACTIVE',
          assignedBy: actor.adminId,
        },
      });
  }
  save(p: Principal, input: CampInputDto | CampPatchDto, actor: AuditActor, id?: string) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await this.access.camp(tx, id) : null;
      if (old && (!('version' in input) || old.version !== input.version))
        throw new BizException('VERSION_CONFLICT');
      const merged = {
        ...old,
        ...input,
        startAt: input.startAt ?? old!.startAt.toISOString(),
        endAt: input.endAt ?? old!.endAt.toISOString(),
        spaceId: input.spaceId ?? old?.spaceId ?? undefined,
      } as CampInputDto;
      await this.validateCamp(tx, merged);
      const count = old ? await this.count(tx, old.id) : 0;
      const requestedStatus = 'status' in input ? input.status : undefined;
      const status =
        requestedStatus === 'FULL' ? 'OPEN' : (requestedStatus ?? old?.status ?? 'DRAFT');
      if (
        count &&
        (merged.capacity < count ||
          status === 'DRAFT' ||
          merged.sectionCode !== old!.sectionCode ||
          merged.level !== old!.level)
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (status === 'OPEN' && new Date(merged.endAt) <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        title: merged.title.trim(),
        term: merged.term.trim(),
        sectionCode: merged.sectionCode,
        level: merged.level,
        headTeacherId: merged.headTeacherId,
        capacity: merged.capacity,
        ...campDates(merged.startAt, merged.endAt),
        status,
      };
      const row = old
        ? await tx.camp.update({
            where: { id: old.id, version: old.version },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.camp.create({ data: { ...data, id: ulid() } });
      await this.assignHead(tx, row, actor, old?.headTeacherId);
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'camp.update' : 'camp.create',
        'camps',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version, status: row.status },
      );
      return this.campView(tx, row);
    });
  }
  enroll(p: Principal, id: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await tx.$queryRaw`SELECT id FROM camps WHERE id=${id} FOR UPDATE`;
      const c = await this.access.camp(tx, id);
      const old = await tx.campEnrollment.findUnique({
        where: { campId_userId: { campId: id, userId: p.id } },
      });
      if (old && old.status !== 'CANCELLED') return this.enrollmentView(tx, old);
      if (campStatus(c.status, c.endAt, await this.count(tx, id), c.capacity) !== 'OPEN')
        throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'CAMP_NOT_ENROLLABLE' });
      if (
        !(await this.access.campAllowed(tx, { typ: 'user', id: c.headTeacherId } as Principal, id))
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'CAMP_HEAD_UNAVAILABLE',
        });
      if (await this.access.campAllowed(tx, p, id))
        throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'HEAD_CANNOT_ENROLL' });
      const row = old
        ? await tx.campEnrollment.update({
            where: { id: old.id },
            data: { status: 'ENROLLED', joinedAt: new Date(), version: { increment: 1 } },
          })
        : await tx.campEnrollment.create({ data: { id: ulid(), campId: id, userId: p.id } });
      await this.access.log(tx, p, actor, 'camp.enroll', 'camp_enrollments', row.id, null, {
        campId: id,
      });
      return this.enrollmentView(tx, row);
    });
  }
  enrollments(p: Principal, q: PaginationDto, campId?: string) {
    return this.run(p, false, async (tx) => {
      if (campId && !(await this.access.campAllowed(tx, p, campId)))
        throw new BizException('FORBIDDEN');
      const where = campId ? { campId } : { userId: p.id };
      const [rows, total] = await Promise.all([
        tx.campEnrollment.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ joinedAt: 'desc' }, { id: 'asc' }],
        }),
        tx.campEnrollment.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((e) => this.enrollmentView(tx, e))), total, q);
    });
  }
  changeEnrollment(p: Principal, id: string, input: CampEnrollmentPatchDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await tx.campEnrollment.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      await tx.$queryRaw`SELECT id FROM camps WHERE id=${old.campId} FOR UPDATE`;
      const own = p.typ === 'user' && p.id === old.userId;
      if (
        !(own && input.status === 'CANCELLED') &&
        !(await this.access.campAllowed(tx, p, old.campId))
      )
        throw new BizException('FORBIDDEN');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (old.status !== 'ENROLLED') throw new BizException('INVALID_STATE_TRANSITION');
      const c = await this.access.camp(tx, old.campId);
      if (input.status === 'COMPLETED' && c.endAt > new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.campEnrollment.update({
        where: { id, version: old.version },
        data: { status: input.status, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'camp.enrollment.update',
        'camp_enrollments',
        id,
        { status: old.status },
        { status: row.status },
      );
      return this.enrollmentView(tx, row);
    });
  }
  private async challengeScopes(tx: GraphTx, p?: Principal): Promise<Prisma.ChallengeWhereInput> {
    if (p?.typ === 'admin') return {};
    const scopes: Prisma.ChallengeWhereInput[] = [{ scopeType: 'PLATFORM', scopeId: 'PLATFORM' }];
    if (p) {
      const members = await tx.teamMember.findMany({ where: currentMemberWhere(p.id) });
      for (const m of members) {
        const t = await tx.team.findFirst({ where: { id: m.teamId, deletedAt: null } });
        if (
          !t ||
          (t.schoolId && !(await tx.school.count({ where: { id: t.schoolId, status: 'ACTIVE' } })))
        )
          continue;
        scopes.push({ scopeType: 'TEAM', scopeId: m.teamId });
        if (m.sectionCode)
          scopes.push({ scopeType: 'SECTION', scopeId: m.teamId, sectionCode: m.sectionCode });
      }
      const roles = await tx.scopeRole.findMany({ where: { userId: p.id, ...activeRoles() } });
      const teams = await tx.team.findMany({
        where: {
          deletedAt: null,
          OR: [
            { id: { in: roles.filter((r) => r.scopeType === 'TEAM').map((r) => r.scopeId) } },
            {
              schoolId: {
                in: roles
                  .filter((r) => r.scopeType === 'SCHOOL' && r.role === 'SCHOOL_ADMIN')
                  .map((r) => r.scopeId),
              },
            },
          ],
        },
      });
      for (const team of teams)
        if (await this.access.teamAllowed(tx, p, team.id))
          scopes.push({ scopeType: { in: ['TEAM', 'SECTION'] }, scopeId: team.id });
      const enrollments = await tx.campEnrollment.findMany({
        where: { userId: p.id, status: { in: ['ENROLLED', 'COMPLETED'] } },
      });
      for (const id of new Set([
        ...enrollments.map((e) => e.campId),
        ...roles.filter((r) => r.scopeType === 'CAMP').map((r) => r.scopeId),
      ]))
        if (
          (await this.access.campMember(tx, p.id, id)) ||
          (await this.access.campAllowed(tx, p, id))
        )
          scopes.push({ scopeType: 'CAMP', scopeId: id });
    }
    return { status: { not: 'DRAFT' }, OR: scopes };
  }
  private challengeView(c: Challenge) {
    return {
      ...schoolRecord(c),
      title: c.title,
      kind: c.kind,
      rules: c.rules,
      ...(c.bpm != null ? { bpm: c.bpm } : {}),
      scopeType: c.scopeType,
      scopeId: c.scopeId,
      ...(c.sectionCode ? { sectionCode: c.sectionCode } : {}),
      startAt: c.startAt.toISOString(),
      endAt: c.endAt.toISOString(),
      status: c.status === 'OPEN' && c.endAt <= new Date() ? 'CLOSED' : c.status,
    };
  }
  challenges(p: Principal | undefined, q: ChallengeQueryDto) {
    return this.run(p, false, async (tx) => {
      const where: Prisma.ChallengeWhereInput = {
        AND: [await this.challengeScopes(tx, p)],
        kind: q.kind,
        scopeType: q.scopeType,
        scopeId: q.scopeId,
        ...(q.status === 'CLOSED'
          ? { status: { not: 'DRAFT' }, OR: [{ status: 'CLOSED' }, { endAt: { lte: new Date() } }] }
          : { status: q.status, ...(q.status === 'OPEN' ? { endAt: { gt: new Date() } } : {}) }),
      };
      const [rows, total] = await Promise.all([
        tx.challenge.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ startAt: 'desc' }, { id: 'asc' }],
        }),
        tx.challenge.count({ where }),
      ]);
      return pageResult(
        rows.map((c) => this.challengeView(c)),
        total,
        q,
      );
    });
  }
  challenge(p: Principal | undefined, id: string) {
    return this.run(p, false, async (tx) => {
      const c = await tx.challenge.findFirst({
        where: { id, AND: [await this.challengeScopes(tx, p)] },
      });
      if (!c) throw new BizException('NOT_FOUND');
      return this.challengeView(c);
    });
  }
  saveChallenge(
    p: Principal,
    input: ChallengeInputDto | ChallengePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.challenge.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || old.version !== input.version))
        throw new BizException('VERSION_CONFLICT');
      const m = { ...old, ...input } as ChallengeInputDto;
      const dates = campDates(m.startAt, m.endAt);
      if (!m.title.trim() || !m.rules.trim()) throw new BizException('VALIDATION_FAILED');
      if (m.kind === 'CLOUD_BAND' && m.scopeType === 'PLATFORM')
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'CLOUD_BAND_REQUIRES_GROUP' });
      if (m.scopeType === 'PLATFORM') {
        if (m.scopeId !== 'PLATFORM') throw new BizException('VALIDATION_FAILED');
      } else if (m.scopeType === 'CAMP') {
        const c = await this.access.camp(tx, m.scopeId);
        if (dates.startAt < c.startAt || dates.endAt > c.endAt)
          throw new BizException('VALIDATION_FAILED');
      } else await this.access.team(tx, m.scopeId);
      if (m.scopeType === 'SECTION') {
        if (
          !m.sectionCode ||
          !(await tx.expertSpecialty.count({
            where: { code: m.sectionCode, enabled: true, track: true },
          }))
        )
          throw new BizException('VALIDATION_FAILED');
      } else if (m.sectionCode) throw new BizException('VALIDATION_FAILED');
      if (
        old &&
        ((await tx.checkIn.count({ where: { challengeId: old.id } })) ||
          (await tx.cloudBandTrack.count({ where: { challengeId: old.id } }))) &&
        (m.scopeType !== old.scopeType ||
          m.scopeId !== old.scopeId ||
          (m.sectionCode ?? null) !== old.sectionCode ||
          m.kind !== old.kind ||
          (m.kind === 'CLOUD_BAND' && (m.bpm ?? 80) !== (old.bpm ?? 80)) ||
          ('status' in input && input.status === 'DRAFT'))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        title: m.title.trim(),
        rules: m.rules.trim(),
        bpm: m.kind === 'CLOUD_BAND' ? (m.bpm ?? null) : null,
        kind: m.kind,
        scopeType: m.scopeType,
        scopeId: m.scopeId,
        sectionCode: m.sectionCode ?? null,
        ...dates,
        status: 'status' in input ? input.status : (old?.status ?? 'DRAFT'),
      };
      if (data.status === 'OPEN' && dates.endAt <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = old
        ? await tx.challenge.update({
            where: { id: old.id, version: old.version },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.challenge.create({ data: { ...data, id: ulid() } });
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'challenge.update' : 'challenge.create',
        'challenges',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version, status: row.status },
      );
      return this.challengeView(row);
    });
  }
  async checkInScope(tx: GraphTx, userId: string, input: CheckInInputDto) {
    const result = { ...input };
    if (input.challengeId) {
      const c = await tx.challenge.findFirst({
        where: {
          id: input.challengeId,
          AND: [await this.challengeScopes(tx, { id: userId, typ: 'user' } as Principal)],
        },
      });
      const date = input.date ?? beijingDay();
      if (
        !c ||
        c.status !== 'OPEN' ||
        c.startAt > new Date() ||
        c.endAt <= new Date() ||
        date < beijingDay(c.startAt) ||
        date > beijingDay(c.endAt)
      )
        throw new BizException('NOT_FOUND');
      const teamId = ['TEAM', 'SECTION'].includes(c.scopeType) ? c.scopeId : undefined;
      const campId = c.scopeType === 'CAMP' ? c.scopeId : undefined;
      if (
        (input.teamId && input.teamId !== teamId) ||
        (input.campId && input.campId !== campId) ||
        (c.sectionCode && input.sectionCode && input.sectionCode !== c.sectionCode)
      )
        throw new BizException('VALIDATION_FAILED');
      Object.assign(result, { teamId, campId, sectionCode: c.sectionCode ?? input.sectionCode });
    }
    if (result.campId && result.campId !== 'SELF_STUDY') {
      const c = await this.access.camp(tx, result.campId);
      const e = await tx.campEnrollment.findUnique({
        where: { campId_userId: { campId: c.id, userId } },
      });
      const date = input.date ?? beijingDay();
      if (
        !(await this.access.campMember(tx, userId, c.id, true)) ||
        c.startAt > new Date() ||
        !e ||
        date < beijingDay(e.joinedAt) ||
        date < beijingDay(c.startAt) ||
        date > beijingDay(c.endAt)
      )
        throw new BizException('FORBIDDEN');
      if (result.sectionCode && result.sectionCode !== c.sectionCode)
        throw new BizException('FORBIDDEN');
      result.sectionCode = c.sectionCode;
    }
    return result;
  }
}
