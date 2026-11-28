import { ulid } from 'ulid';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma, Event } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { logger } from '../../common/logging';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { Notifications } from '../notifications/notifications';
import { PublicContentQueryDto } from '../content/shared.dto';
import { Events } from './events';
import { PublicEvents } from './events-public';

const MODE_TEXT: Record<string, [string, string]> = {
  CONTACT: ['联系组委会报名', 'contact the organising committee'],
  ONLINE: ['在本站在线报名', 'register online on this site'],
  EXTERNAL: ['到赛事官网报名', 'register on the official event website'],
};
const MAX_RECIPIENTS = 5000;

/**
 * 关注赛事：领队最关心“什么时候开报、什么时候截止、章程改了没有”。
 * 关注记录使用 Follow（targetType = EVENT），提醒按赛事和时间点去重，时间点改了会重新提醒。
 */
@Injectable()
export class EventFollows implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly events: Events,
    private readonly publicEvents: PublicEvents,
    private readonly notifications: Notifications,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {
    jobs.register('events.followReminders', () => this.reminders());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('events.followReminders', 1800000);
  }
  private async publicEvent(id: string) {
    const row = await this.db.client.event.findFirst({
      where: { id, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async status(id: string, userId?: string) {
    const event = await this.publicEvent(id);
    const [followers, mine] = await Promise.all([
      this.db.client.follow.count({ where: { targetType: 'EVENT', targetId: event.id } }),
      userId
        ? this.db.client.follow.findUnique({
            where: {
              userId_targetType_targetId: { userId, targetType: 'EVENT', targetId: event.id },
            },
          })
        : null,
    ]);
    return { following: !!mine, followers };
  }
  async set(id: string, enabled: boolean, req: HttpRequest) {
    const event = await this.publicEvent(id);
    const userId = req.principal!.id;
    await this.db.client.$transaction(async (tx) => {
      await lockAccount(tx, userId, { active: true, sessionId: req.principal!.sessionId });
      const key = { userId, targetType: 'EVENT' as const, targetId: event.id };
      const found = await tx.follow.findUnique({ where: { userId_targetType_targetId: key } });
      if (enabled && !found)
        await tx.follow.create({ data: { ...key, id: ulid(), level: 'INSTANT' } });
      if (!enabled && found) await tx.follow.delete({ where: { userId_targetType_targetId: key } });
    });
    return this.status(event.id, userId);
  }
  async mine(q: PublicContentQueryDto, userId: string, lang: string) {
    const where: Prisma.FollowWhereInput = { userId, targetType: 'EVENT' };
    const [favorites, total] = await Promise.all([
      this.db.client.follow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.follow.count({ where }),
    ]);
    const rows = await this.db.client.event.findMany({
      where: {
        id: { in: favorites.map((f) => f.targetId) },
        deletedAt: null,
        status: { in: ['PUBLISHED', 'ARCHIVED'] },
      },
    });
    const occupied = await this.events.occupied(rows.map((r) => r.id));
    const ordered = favorites.flatMap((f) => rows.find((r) => r.id === f.targetId) ?? []);
    return pageResult(
      await Promise.all(
        ordered.map((r) => this.publicEvents.card(r, lang, occupied.get(r.id) ?? 0)),
      ),
      total,
      q,
    );
  }
  private async deliver(
    event: Event,
    key: string,
    params: (locale: string) => Record<string, string>,
  ) {
    const followers = await this.db.client.follow.findMany({
      where: { targetType: 'EVENT', targetId: event.id, level: 'INSTANT' },
      select: { userId: true },
      take: MAX_RECIPIENTS,
    });
    const [users, locales] = await Promise.all([
      this.db.client.user.findMany({
        where: { id: { in: followers.map((f) => f.userId) }, status: 'ACTIVE' },
      }),
      this.db.client.locale.findMany(),
    ]);
    let sent = 0;
    for (const user of users) {
      await this.notifications.user(key, user, {
        eventName: resolveText(event.name, user.locale, locales).value,
        link: '/events/' + event.slug,
        ...params(user.locale),
      });
      sent++;
    }
    return sent;
  }
  private when(date: Date | null, timezone: string, locale: string) {
    return date
      ? new Intl.DateTimeFormat(locale, {
          timeZone: timezone,
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(date)
      : '';
  }
  /** Sends one reminder per event and timing point; a changed date counts as a new point. */
  async reminders() {
    const now = new Date(),
      soon = new Date(now.getTime() + 3 * 86400000),
      recent = new Date(now.getTime() - 2 * 86400000);
    const events = await this.db.client.event.findMany({
      where: {
        deletedAt: null,
        status: 'PUBLISHED',
        endAt: { gt: now },
        AND: [
          // A plain "not CLOSED" filter would also drop rows without an override (SQL NULL).
          {
            OR: [
              { registrationStatusOverride: null },
              { registrationStatusOverride: { not: 'CLOSED' } },
            ],
          },
          {
            OR: [
              { registrationOpensAt: { lte: now, gt: recent } },
              { registrationClosesAt: { gt: now, lte: soon } },
            ],
          },
        ],
      },
    });
    for (const event of events) {
      const points: [string, string, Date | null][] = [];
      if (
        event.registrationOpensAt &&
        event.registrationOpensAt <= now &&
        event.registrationOpensAt > recent
      )
        points.push(['OPEN:', 'EVENT_REGISTRATION_OPEN', event.registrationOpensAt]);
      if (
        event.registrationClosesAt &&
        event.registrationClosesAt > now &&
        event.registrationClosesAt <= soon
      )
        points.push(['CLOSE:', 'EVENT_REGISTRATION_CLOSING', event.registrationClosesAt]);
      for (const [prefix, key, at] of points) {
        const kind = prefix + Math.floor(at!.getTime() / 1000);
        try {
          await this.db.client.eventNotice.create({ data: { eventId: event.id, kind } });
        } catch (error) {
          if ((error as { code?: string }).code === 'P2002') continue;
          throw error;
        }
        const sent = await this.deliver(event, key, (locale) => ({
          closesAt: this.when(event.registrationClosesAt, event.timezone, locale),
          mode: MODE_TEXT[event.registrationMode][locale.startsWith('zh') ? 0 : 1],
        }));
        await this.db.client.eventNotice.update({
          where: { eventId_kind: { eventId: event.id, kind } },
          data: { sentCount: sent },
        });
        logger.info({ eventId: event.id, kind, sent }, 'Event follower reminder queued');
      }
    }
  }
  /** Operator-triggered update, e.g. a revised charter. */
  async notify(id: string, message: string, actor: AuditActor) {
    const event = await this.events.row(id);
    if (event.deletedAt || event.status === 'DRAFT')
      throw new BizException('INVALID_STATE_TRANSITION');
    const sent = await this.deliver(event, 'EVENT_UPDATE', () => ({ message: message.trim() }));
    await this.audit.write({
      ...actor,
      action: 'event.notify_followers',
      resourceType: 'events',
      resourceId: event.id,
      after: { message, sent },
    });
    return { sent };
  }
}
