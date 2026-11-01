import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma, User } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, parseSort } from '../../common/pagination';
import { redact } from '../../common/logging';
import { exportTime, workbook } from '../../common/exports';
import { businessDate } from '../site/settings';
import { Memberships } from '../memberships/memberships';
import { Notifications } from '../notifications/notifications';
import { UserAuth } from './user-auth';
import { Verification } from './verification';
import { Principal } from './sessions';
import {
  AdminUsersQueryDto,
  AdminUserStatusDto,
  AdminUserContactDto,
  UserStatsQueryDto,
} from './admin-users.dto';
const mask = (value: string | null, key: 'phone' | 'email') =>
  value ? String(redact(value, key)) : null;
const fullContact = (p: Principal) => p.permissions.includes('user:view_contact');
export function userAgeGroup(birth: Date | null, today = businessDate()) {
  if (!birth) return null;
  const date = birth.toISOString().slice(0, 10);
  const age =
    Number(today.slice(0, 4)) - Number(date.slice(0, 4)) - (today.slice(5) < date.slice(5) ? 1 : 0);
  return age < 14
    ? '<14'
    : age < 18
      ? '14-17'
      : age < 25
        ? '18-24'
        : age < 35
          ? '25-34'
          : age < 45
            ? '35-44'
            : age < 55
              ? '45-54'
              : '55+';
}
function dateRange(q: { from?: string; to?: string }) {
  const dateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  for (const value of [q.from, q.to])
    if (value && !dateOnly(value) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))
      throw new BizException('VALIDATION_FAILED');
  const start = q.from ? new Date(q.from + (dateOnly(q.from) ? 'T00:00:00+08:00' : '')) : undefined;
  const end = q.to
    ? new Date(
        new Date(q.to + (dateOnly(q.to) ? 'T00:00:00+08:00' : '')).getTime() +
          (dateOnly(q.to) ? 86400000 : 0),
      )
    : undefined;
  if (
    (start && !Number.isFinite(start.getTime())) ||
    (end && !Number.isFinite(end.getTime())) ||
    (start && end && (dateOnly(q.to!) ? start >= end : start > end))
  )
    throw new BizException('VALIDATION_FAILED');
  return [
    start ? Prisma.sql`u.created_at>=${start}` : Prisma.sql`TRUE`,
    end
      ? dateOnly(q.to!)
        ? Prisma.sql`u.created_at<${end}`
        : Prisma.sql`u.created_at<=${end}`
      : Prisma.sql`TRUE`,
  ];
}
@Injectable()
export class AdminUsers {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly auth: UserAuth,
    private readonly codes: Verification,
    private readonly notifications: Notifications,
    private readonly members: Memberships,
  ) {}
  private where(q: AdminUsersQueryDto) {
    const parts = dateRange(q),
      now = new Date();
    if (q.q)
      parts.push(
        Prisma.sql`(INSTR(u.nickname,${q.q})>0 OR INSTR(u.real_name,${q.q})>0 OR INSTR(CONCAT(u.phone_country_code,u.phone),${q.q})>0 OR INSTR(LOWER(u.email),${q.q.toLowerCase()})>0)`,
      );
    if (q.status) parts.push(Prisma.sql`u.status=${q.status}`);
    if (q.country) parts.push(Prisma.sql`u.country=${q.country}`);
    if (q.registerChannel) parts.push(Prisma.sql`u.register_channel=${q.registerChannel}`);
    if (q.isMinor !== undefined) parts.push(Prisma.sql`u.is_minor=${q.isMinor}`);
    if (q.isMember !== undefined) {
      const member = Prisma.sql`EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=u.id AND m.status='APPROVED' AND m.valid_from<=${now} AND (m.valid_to IS NULL OR m.valid_to>=${now}))`;
      parts.push(q.isMember ? member : Prisma.sql`NOT (${member})`);
    }
    return Prisma.join(parts, ' AND ');
  }
  private order(q: AdminUsersQueryDto) {
    const columns: Record<string, string> = {
      createdAt: 'created_at',
      lastLoginAt: 'last_login_at',
    };
    const sorts = parseSort(q.sort, Object.keys(columns), '-createdAt');
    return Prisma.raw(
      sorts
        .map((s) => {
          const [key, direction] = Object.entries(s)[0];
          return 'u.' + columns[key] + ' ' + direction;
        })
        .concat('u.id ASC')
        .join(', '),
    );
  }
  private async memberIds(ids: string[]) {
    const now = new Date();
    const rows = await this.db.client.membership.findMany({
      where: {
        userId: { in: ids },
        status: 'APPROVED',
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gte: now } }],
      },
      select: { userId: true },
    });
    return new Set(rows.map((r) => r.userId));
  }
  private item(u: User, isMember: boolean) {
    return {
      id: u.id,
      nickname: u.nickname,
      realName: u.realName ?? '',
      phoneMasked: mask(
        u.phoneCountryCode && u.phone ? u.phoneCountryCode + u.phone : null,
        'phone',
      ),
      emailMasked: mask(u.email, 'email'),
      country: u.country,
      occupation: u.occupation ?? '',
      isMinor: u.isMinor,
      status: u.status,
      registerChannel: u.registerChannel,
      isMember,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    };
  }
  private async rows(ids: { id: string }[]) {
    const rows = await this.db.client.user.findMany({
        where: { id: { in: ids.map((i) => i.id) } },
      }),
      map = new Map(rows.map((u) => [u.id, u]));
    return ids.flatMap((i) => (map.has(i.id) ? [map.get(i.id)!] : []));
  }
  async list(q: AdminUsersQueryDto) {
    const where = this.where(q),
      order = this.order(q),
      offset = (q.page - 1) * q.pageSize;
    if (!Number.isSafeInteger(offset)) throw new BizException('VALIDATION_FAILED');
    const [ids, total] = await Promise.all([
      this.db.client.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT u.id FROM users u WHERE ${where} ORDER BY ${order} LIMIT ${q.pageSize} OFFSET ${offset}`,
      ),
      this.db.client.$queryRaw<{ n: bigint }[]>(
        Prisma.sql`SELECT COUNT(*) AS n FROM users u WHERE ${where}`,
      ),
    ]);
    const [rows, memberIds] = await Promise.all([
      this.rows(ids),
      this.memberIds(ids.map((i) => i.id)),
    ]);
    return pageResult(
      rows.map((u) => this.item(u, memberIds.has(u.id))),
      Number(total[0].n),
      q,
    );
  }
  async detail(id: string, lang: string, p: Principal, actor: AuditActor) {
    const u = await this.db.client.user.findUnique({ where: { id } });
    if (!u) throw new BizException('NOT_FOUND');
    const [membership, memberIds, orders, registrations, messages, consents, deletion] =
      await Promise.all([
        this.members.latest(u.id, lang),
        this.memberIds([u.id]),
        this.db.client.order.count({ where: { userId: u.id } }),
        this.db.client.registration.count({ where: { userId: u.id } }),
        this.db.client.message.count({ where: { userId: u.id } }),
        this.db.client.consent.findMany({
          where: { userId: u.id },
          orderBy: { acceptedAt: 'desc' },
        }),
        this.db.client.accountDeletion.findFirst({
          where: { userId: u.id },
          orderBy: { requestedAt: 'desc' },
        }),
      ]);
    const reveal = fullContact(p);
    if (reveal)
      await this.audit.write({
        ...actor,
        action: 'user.view_contact',
        resourceType: 'users',
        resourceId: u.id,
      });
    return {
      ...this.item(u, memberIds.has(u.id)),
      phone:
        u.phone && u.phoneCountryCode
          ? {
              countryCode: u.phoneCountryCode,
              number: reveal ? u.phone : mask(u.phone, 'phone')!,
              verified: !!u.verifiedPhoneKey,
            }
          : null,
      email: u.email
        ? { address: reveal ? u.email : mask(u.email, 'email')!, verified: !!u.verifiedEmailKey }
        : null,
      birthDate: u.birthDate?.toISOString().slice(0, 10) ?? null,
      region: u.region,
      locale: u.locale,
      guardianName: u.guardianName,
      membership: membership
        ? {
            ...membership,
            phone: membership.phone
              ? {
                  ...membership.phone,
                  number: reveal
                    ? membership.phone.number
                    : mask(membership.phone.number, 'phone')!,
                }
              : null,
            email: reveal ? membership.email : mask(membership.email, 'email'),
          }
        : null,
      counts: { orders, registrations, messages },
      consents: consents.map((c) => ({
        key: c.docKey,
        version: c.version,
        acceptedAt: c.acceptedAt,
      })),
      deletion: deletion ? { status: deletion.status, scheduledAt: deletion.scheduledAt } : null,
    };
  }
  private async lock(tx: Prisma.TransactionClient, id: string, allowPending = false) {
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`;
    const row = await tx.user.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    if (row.status === 'DELETED' || (!allowPending && row.status === 'DELETION_PENDING'))
      throw new BizException('INVALID_STATE_TRANSITION');
    return row;
  }
  async status(id: string, input: AdminUserStatusDto, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        const old = await this.lock(tx, id);
        const after = await tx.user.update({
          where: { id: old.id },
          data: {
            status: input.status,
            disabledReason: input.status === 'DISABLED' ? input.reason : null,
          },
        });
        if (input.status === 'DISABLED') await this.auth.revoke(tx, old.id, 'ADMIN_DISABLED');
        await this.audit.write(
          {
            ...actor,
            action: 'user.status',
            resourceType: 'users',
            resourceId: old.id,
            reason: input.reason,
            before: { status: old.status, disabledReason: old.disabledReason },
            after: { status: after.status, disabledReason: after.disabledReason },
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async contact(id: string, input: AdminUserContactDto, actor: AuditActor) {
    if (
      (input.channel === 'SMS' && input.email !== undefined) ||
      (input.channel === 'EMAIL' && input.phone !== undefined)
    )
      throw new BizException('VALIDATION_FAILED');
    const target = await this.codes.target(input.channel, input.phone, input.email);
    const result = await this.db.client.$transaction(
      async (tx) => {
        await this.auth.contactLocks(tx, [target], id);
        const old = await this.lock(tx, id);
        await this.auth.available(tx, target, old.id);
        const cleared = input.markVerified
          ? await this.auth.clearUnverified(tx, target, old.id)
          : [];
        const data =
          target.channel === 'SMS'
            ? {
                phoneCountryCode: target.phone!.countryCode,
                phone: target.phone!.number,
                verifiedPhoneKey: input.markVerified ? target.value : null,
                phoneVerifiedAt: input.markVerified ? new Date() : null,
              }
            : {
                email: target.value,
                verifiedEmailKey: input.markVerified ? target.value : null,
                emailVerifiedAt: input.markVerified ? new Date() : null,
              };
        const after = await tx.user.update({ where: { id: old.id }, data });
        await this.auth.revoke(tx, old.id, 'ADMIN_CONTACT_CHANGED');
        const fields = Object.keys(data) as (keyof User)[];
        await this.audit.write(
          {
            ...actor,
            action: 'user.contact',
            resourceType: 'users',
            resourceId: old.id,
            reason: input.reason,
            before: Object.fromEntries(fields.map((k) => [k, old[k]])),
            after: Object.fromEntries(fields.map((k) => [k, after[k]])),
          },
          tx,
        );
        return { old, cleared };
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.auth.notifyRemoved(result.cleared);
    await this.notifications.user('CONTACT_CHANGED', result.old);
  }
  async revoke(id: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        const row = await this.lock(tx, id, true);
        await this.auth.revoke(tx, row.id, 'ADMIN_REVOKED');
        await this.audit.write(
          { ...actor, action: 'user.sessions.revoke', resourceType: 'users', resourceId: row.id },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async export(q: AdminUsersQueryDto, p: Principal, actor: AuditActor) {
    const where = this.where(q),
      order = this.order(q);
    const ids = await this.db.client.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT u.id FROM users u WHERE ${where} ORDER BY ${order} LIMIT 50001`,
    );
    if (ids.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const [rows, members] = await Promise.all([
        this.rows(ids),
        this.memberIds(ids.map((i) => i.id)),
      ]),
      reveal = fullContact(p),
      en = q.lang === 'en';
    const headers = en
      ? [
          'Registered',
          'Nickname',
          'Real name',
          'Phone',
          'Email',
          'Country/region',
          'Region',
          'Occupation',
          'Age group',
          'Minor',
          'Registration channel',
          'Member',
          'Last login',
        ]
      : [
          '注册时间',
          '昵称',
          '真实姓名',
          '手机',
          '邮箱',
          '国家/地区',
          '地区',
          '职业',
          '年龄段',
          '是否未成年',
          '注册方式',
          '是否会员',
          '最近登录',
        ];
    const bool = (v: boolean) => (en ? (v ? 'Yes' : 'No') : v ? '是' : '否');
    const output = await workbook(
      headers,
      rows.map((u) => {
        const phone = u.phoneCountryCode && u.phone ? u.phoneCountryCode + u.phone : null;
        return [
          exportTime(u.createdAt),
          u.nickname,
          u.realName,
          reveal ? phone : mask(phone, 'phone'),
          reveal ? u.email : mask(u.email, 'email'),
          u.country,
          u.region,
          u.occupation,
          userAgeGroup(u.birthDate) ?? '',
          bool(u.isMinor),
          u.registerChannel,
          bool(members.has(u.id)),
          exportTime(u.lastLoginAt),
        ];
      }),
    );
    await this.audit.write({
      ...actor,
      action: 'user.export',
      resourceType: 'users',
      after: {
        filters: { ...q, ...(q.q ? { q: '***' } : {}) },
        rows: rows.length,
        contactRevealed: reveal,
      },
    });
    return output;
  }
  async stats(q: UserStatsQueryDto) {
    const where = Prisma.join(dateRange(q), ' AND '),
      format = q.groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d';
    const series = await this.db.client.$queryRaw<{ date: string; n: bigint }[]>(
      Prisma.sql`SELECT DATE_FORMAT(CONVERT_TZ(u.created_at,'+00:00','+08:00'),${format}) AS date,COUNT(*) AS n FROM users u WHERE ${where} GROUP BY date ORDER BY date`,
    );
    const group = async (
      column: 'country' | 'occupation' | 'locale' | 'register_channel',
      limit?: number,
    ) =>
      this.db.client.$queryRaw<{ value: string; n: bigint }[]>(
        Prisma.sql`SELECT COALESCE(${Prisma.raw('u.' + column)},'') AS value,COUNT(*) AS n FROM users u WHERE ${where} GROUP BY value ORDER BY n DESC,value ASC ${limit ? Prisma.sql`LIMIT ${limit}` : Prisma.empty}`,
      );
    const [countries, occupations, locales, channels, ages] = await Promise.all([
      group('country'),
      group('occupation', 20),
      group('locale'),
      group('register_channel'),
      this.db.client.$queryRaw<{ age: number; n: bigint }[]>(
        Prisma.sql`SELECT TIMESTAMPDIFF(YEAR,u.birth_date,${businessDate()}) AS age,COUNT(*) AS n FROM users u WHERE ${where} AND u.birth_date IS NOT NULL GROUP BY age`,
      ),
    ]);
    const ageGroups = {
      '<14': 0,
      '14-17': 0,
      '18-24': 0,
      '25-34': 0,
      '35-44': 0,
      '45-54': 0,
      '55+': 0,
    };
    for (const { age, n } of ages)
      ageGroups[
        age < 14
          ? '<14'
          : age < 18
            ? '14-17'
            : age < 25
              ? '18-24'
              : age < 35
                ? '25-34'
                : age < 45
                  ? '35-44'
                  : age < 55
                    ? '45-54'
                    : '55+'
      ] += Number(n);
    return {
      series: series.map((r) => ({ date: r.date, newUsers: Number(r.n) })),
      byCountry: countries.map((r) => ({ country: r.value, count: Number(r.n) })),
      byOccupation: occupations.map((r) => ({ occupation: r.value, count: Number(r.n) })),
      byAgeGroup: Object.entries(ageGroups).map(([group, count]) => ({ group, count })),
      byLocale: locales.map((r) => ({ locale: r.value, count: Number(r.n) })),
      byRegisterChannel: channels.map((r) => ({ channel: r.value, count: Number(r.n) })),
    };
  }
}
