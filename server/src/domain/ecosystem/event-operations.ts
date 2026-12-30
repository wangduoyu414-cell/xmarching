import { Injectable } from '@nestjs/common';
import { isURL } from 'class-validator';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { LiveProviders } from '../../infra/live-provider';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx, graphText } from './graph-access';
import { contentPackEvent } from './content-pack-sources';
import { EcosystemOperations, requireOperator } from './operations';
import { communityText } from './community-rules';
import { EventOperationsInputDto } from './event-operations.dto';
import { clinicLiveAudience } from './clinic-live';
import { EVENT_DUTIES, eventDutyImpact } from './event-duty-impact';
export { EVENT_DUTIES } from './event-duty-impact';
export function broadcastUrl(value?: string | null) {
  if (!value?.trim()) return null;
  const url = value.trim();
  if (
    !isURL(url, {
      protocols: ['https'],
      require_protocol: true,
      require_valid_protocol: true,
      allow_protocol_relative_urls: false,
      disallow_auth: true,
    }) ||
    new URL(url).hash
  )
    throw new BizException('VALIDATION_FAILED', 400, {
      reason: 'PUBLIC_HTTPS_STREAM_URL_REQUIRED',
    });
  return url;
}
export function broadcastPhase(start: Date, end: Date, now = new Date()) {
  return now < start ? 'UPCOMING' : now < end ? 'ONGOING' : 'ENDED';
}
@Injectable()
export class EventOperations {
  constructor(
    private readonly graph: GraphAccess,
    private readonly ops: EcosystemOperations,
    private readonly jobs: Jobs,
    private readonly providers: LiveProviders,
  ) {}
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(
      p,
      async (tx) => {
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        return fn(tx);
      },
      'ecosystem_season',
      write,
      'season',
    );
  }
  private async event(tx: GraphTx, id: string) {
    const event = await tx.event.findFirst({ where: { id, deletedAt: null } });
    if (!event) throw new BizException('NOT_FOUND');
    return event;
  }
  private async live(tx: GraphTx, id: string) {
    if (!(await clinicLiveAudience(tx, id))) return null;
    return tx.liveSession.findFirst({
      where: {
        id,
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        courseId: null,
        status: { in: ['SCHEDULED', 'LIVE'] },
        endAt: { gt: new Date() },
      },
    });
  }
  private async view(tx: GraphTx, id: string) {
    const event = await this.event(tx, id),
      row = await tx.eventBroadcast.findUnique({ where: { eventId: id } });
    return {
      id,
      eventId: id,
      eventName: resolveText(event.name, 'zh-CN', await tx.locale.findMany()).value,
      mode: row?.mode ?? 'OFF',
      liveSessionId: row?.liveSessionId ?? null,
      cdnUrl: row?.cdnUrl ?? null,
      fallbackUrl: row?.fallbackUrl ?? null,
      notice: row?.notice ?? {},
      escalation: row?.escalation ?? '',
      version: row?.version ?? 0,
    };
  }
  get(p: Principal, id: string) {
    return this.run(p, false, (tx) => this.view(tx, id));
  }
  impact(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR SHARE`;
      const event = await this.event(tx, id);
      const tasks = await tx.opsTask.findMany({
        where: {
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: { in: EVENT_DUTIES.map((d) => `event:${id}:${d.key}`) },
        },
      });
      const owners = await tx.admin.findMany({
        where: { id: { in: tasks.flatMap((t) => (t.assigneeAdminId ? [t.assigneeAdminId] : [])) } },
        select: { id: true, displayName: true, status: true, deletedAt: true },
      });
      return {
        eventId: id,
        eventVersion: event.version,
        startAt: event.startAt.toISOString(),
        endAt: event.endAt.toISOString(),
        timezone: event.timezone,
        duties: eventDutyImpact(event, tasks).map((duty) => {
          const owner = owners.find((a) => a.id === duty.assigneeAdminId);
          return {
            ...duty,
            assigneeName: owner?.displayName ?? null,
            assigneeActive: !!owner && owner.status === 'ACTIVE' && !owner.deletedAt,
          };
        }),
      };
    });
  }
  async save(p: Principal, id: string, input: EventOperationsInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      await this.event(tx, id);
      const old = await tx.eventBroadcast.findUnique({ where: { eventId: id } });
      if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
      const cdnUrl = broadcastUrl(input.cdnUrl),
        fallbackUrl = broadcastUrl(input.fallbackUrl),
        liveSessionId = input.liveSessionId?.trim() || null;
      if (input.mode === 'CDN' && !cdnUrl)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'CDN_URL_REQUIRED' });
      if (input.mode === 'RTC' && liveSessionId && !(await this.live(tx, liveSessionId)))
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'PUBLIC_PLATFORM_LIVE_REQUIRED',
        });
      if (input.mode === 'RTC' && !liveSessionId)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'LIVE_SESSION_REQUIRED' });
      const notice = graphText(input.notice, false);
      if (Object.values(notice).some((v) => v.length > 1000))
        throw new BizException('VALIDATION_FAILED');
      const data = {
        mode: input.mode,
        cdnUrl,
        fallbackUrl,
        liveSessionId,
        notice,
        escalation: input.escalation.trim() ? communityText(input.escalation, 4000) : '',
        updatedBy: actor.adminId,
      };
      await tx.eventBroadcast.upsert({
        where: { eventId: id },
        create: { eventId: id, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'event.broadcast',
        'EVENT_BROADCAST',
        id,
        old,
        data,
        communityText(input.reason, 500),
      );
      return this.view(tx, id);
    });
    await this.jobs.revalidate(['events', 'event:' + id]);
    return result;
  }
  prepare(p: Principal, id: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await requireOperator(tx, p.id, true);
      const event = await this.event(tx, id),
        title = resolveText(event.name, 'zh-CN', await tx.locale.findMany()).value,
        taskIds: string[] = [];
      for (const d of EVENT_DUTIES) {
        const task = await this.ops.enqueue(tx, {
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: 'event:' + id + ':' + d.key,
          title: (title + ' · ' + d.title).slice(0, 200),
          priority: 3,
          slaDueAt: new Date(
            +(d.anchor === 'start' ? event.startAt : event.endAt) + d.offset,
          ).toISOString(),
        });
        taskIds.push(task.id);
      }
      await this.graph.log(tx, p, actor, 'event.prepare', 'EVENT', id, null, { taskIds });
      return { eventId: id, taskIds };
    });
  }
  async broadcast(id: string, lang: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'season');
      const context = await contentPackEvent(tx, id);
      if (!context) throw new BizException('NOT_FOUND');
      const { event } = context,
        row = await tx.eventBroadcast.findUnique({ where: { eventId: id } }),
        phase = broadcastPhase(event.startAt, event.endAt),
        liveEnabled = (await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled;
      const live = row?.liveSessionId ? await this.live(tx, row.liveSessionId) : null;
      const mode =
        !liveEnabled || phase !== 'ONGOING'
          ? 'OFF'
          : row?.mode === 'CDN' && row.cdnUrl
            ? 'CDN'
            : row?.mode === 'RTC' && live?.status === 'LIVE'
              ? 'RTC'
              : 'OFF';
      return {
        eventId: id,
        phase,
        mode,
        notice: row ? resolveText(row.notice, lang, await tx.locale.findMany()).value : '',
        requiresLogin: mode === 'RTC',
        provider: mode === 'RTC' ? this.providers.rtc.provider : mode === 'CDN' ? 'CDN' : 'NONE',
        version: row?.version ?? 0,
        ...(mode === 'RTC' ? { liveSessionId: live!.id } : {}),
        ...(mode === 'CDN' ? { url: row!.cdnUrl! } : {}),
        ...(mode !== 'OFF' && row?.fallbackUrl ? { fallbackUrl: row.fallbackUrl } : {}),
      };
    });
  }
}
