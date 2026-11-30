import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { requestLocale, resolveText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { GraphAccess } from './graph-access';
import { liveScopes } from './live-access';
import { MyEventDeadlineDto, MyEventDto, MyEventsQueryDto } from './my-events.dto';

@Injectable()
export class MyEvents {
  constructor(private readonly access: GraphAccess) {}
  list(p: Principal, q: MyEventsQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        const scopes = await liveScopes(tx, p.id),
          now = new Date();
        const [registrations, teams, locales, matching] = await Promise.all([
          tx.registration.findMany({
            where: { targetType: 'EVENT', teamId: { in: scopes.teams } },
            select: {
              id: true,
              teamId: true,
              targetId: true,
              status: true,
              paymentDeadlineAt: true,
            },
            orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
          }),
          tx.team.findMany({
            where: { id: { in: scopes.teams } },
            select: { id: true, name: true, slug: true },
          }),
          tx.locale.findMany(),
          tx.featureFlag.findUnique({ where: { key: 'matching' } }),
        ]);
        const lang = requestLocale(locales, q.lang),
          prefix = '/' + lang.toLowerCase();
        const seen = new Set<string>();
        const latest = registrations.filter((r) => {
          const key = r.teamId + ':' + r.targetId;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        const events = await tx.event.findMany({
          where: {
            id: { in: latest.map((r) => r.targetId) },
            status: { in: ['PUBLISHED', 'ARCHIVED'] },
            deletedAt: null,
          },
        });
        const visible = latest.filter((r) => events.some((e) => e.id === r.targetId));
        visible.sort((a, b) => {
          const ea = events.find((e) => e.id === a.targetId)!,
            eb = events.find((e) => e.id === b.targetId)!;
          const pastA = ea.endAt < now,
            pastB = eb.endAt < now;
          return (
            Number(pastA) - Number(pastB) ||
            (pastA ? +eb.startAt - +ea.startAt : +ea.startAt - +eb.startAt) ||
            a.id.localeCompare(b.id)
          );
        });
        const selected = visible.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
        const checklists =
          matching?.enabled && selected.length
            ? await tx.seasonChecklist.findMany({
                where: { OR: selected.map((r) => ({ teamId: r.teamId!, eventId: r.targetId })) },
                include: { items: { orderBy: [{ dueDate: 'asc' }, { itemKey: 'asc' }] } },
              })
            : [];
        const items: MyEventDto[] = selected.map((r) => {
          const event = events.find((e) => e.id === r.targetId)!,
            team = teams.find((t) => t.id === r.teamId)!;
          const list = checklists.find((c) => c.teamId === team.id && c.eventId === event.id);
          const done = new Set(
            list?.items.filter((i) => ['DONE', 'SKIPPED'].includes(i.status)).map((i) => i.itemKey),
          );
          const pending = list?.items.filter((i) => !done.has(i.itemKey)) ?? [];
          const next =
            pending.find((i) => (i.dependsOn as string[]).every((key) => done.has(key))) ??
            pending[0];
          const dates: MyEventDeadlineDto[] = [];
          if (r.status === 'AWAITING_PAYMENT' && r.paymentDeadlineAt)
            dates.push({
              kind: 'PAYMENT',
              label: lang.startsWith('zh') ? '报名付款截止' : 'Registration payment due',
              at: r.paymentDeadlineAt.toISOString(),
            });
          if (
            event.registrationClosesAt &&
            event.registrationClosesAt > now &&
            !['CONFIRMED', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(r.status)
          )
            dates.push({
              kind: 'REGISTRATION',
              label: lang.startsWith('zh') ? '报名截止' : 'Registration closes',
              at: event.registrationClosesAt.toISOString(),
            });
          if (next && !['CANCELLED', 'REJECTED', 'REFUNDED'].includes(r.status))
            dates.push({
              kind: 'CHECKLIST',
              label: next.title,
              at: new Date(
                next.dueDate.toISOString().slice(0, 10) + 'T23:59:59.999+08:00',
              ).toISOString(),
            });
          if (event.startAt > now && !['CANCELLED', 'REJECTED', 'REFUNDED'].includes(r.status))
            dates.push({
              kind: 'EVENT_START',
              label: lang.startsWith('zh') ? '赛事开始' : 'Event starts',
              at: event.startAt.toISOString(),
            });
          dates.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
          return {
            id: event.id,
            slug: event.slug,
            name: resolveText(event.name, lang, locales).value,
            startAt: event.startAt.toISOString(),
            endAt: event.endAt.toISOString(),
            timezone: event.timezone,
            team: {
              id: team.id,
              slug: team.slug,
              name: resolveText(team.name, lang, locales).value,
            },
            registration: { id: r.id, status: r.status },
            nextDeadline: dates[0] ?? null,
            checklist: list
              ? {
                  id: list.id,
                  total: list.items.length,
                  completed: list.items.filter((i) => i.status === 'DONE').length,
                  skipped: list.items.filter((i) => i.status === 'SKIPPED').length,
                  nextItem: next
                    ? {
                        id: next.id,
                        title: next.title,
                        dueDate: next.dueDate.toISOString().slice(0, 10),
                      }
                    : null,
                }
              : null,
            webHref: prefix + '/events/' + event.slug,
            learnHref: '/learn/events?eventId=' + event.id + '&teamId=' + team.id,
          };
        });
        return pageResult(items, visible.length, q);
      },
      'ecosystem_graph',
      false,
      'season',
    );
  }
}
