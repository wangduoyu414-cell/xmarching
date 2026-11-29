import { CompanionSources } from './companion-sources';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { ChecklistTemplate, SeasonChecklistItem } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { GraphAccess, GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { currentMemberWhere, recordActivity } from './activity-facts';
import { schoolName, schoolNotice, schoolRecord } from './school-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { PlanListQueryDto } from './shared.dto';
import {
  ChecklistTemplateInputDto,
  ChecklistTemplatePatchDto,
  ChecklistItemPatchDto,
  SeasonChecklistInputDto,
  ChecklistQueryDto,
} from './matching.dto';

export function checklistDate(start: Date, leadDays: number) {
  if (!Number.isInteger(leadDays) || leadDays < 0 || leadDays > 3650)
    throw new BizException('VALIDATION_FAILED');
  const day = new Date(+start + 8 * 3600000).toISOString().slice(0, 10);
  return new Date(+new Date(day + 'T00:00:00Z') - leadDays * 86400000);
}
export function checklistDependencies(
  rows: { itemKey: string; dependsOn: unknown; enabled: boolean }[],
) {
  const map = new Map(rows.map((r) => [r.itemKey, r])),
    done = new Set<string>(),
    visiting = new Set<string>();
  function visit(key: string) {
    if (done.has(key)) return;
    if (visiting.has(key))
      throw new BizException('VALIDATION_FAILED', 422, { reason: 'CHECKLIST_DEPENDENCY_CYCLE' });
    const row = map.get(key)!;
    visiting.add(key);
    for (const dependency of row.dependsOn as string[]) {
      const dep = map.get(dependency);
      if (!dep || (row.enabled && !dep.enabled))
        throw new BizException('VALIDATION_FAILED', 422, {
          reason: 'CHECKLIST_DEPENDENCY_MISSING',
        });
      visit(dependency);
    }
    visiting.delete(key);
    done.add(key);
  }
  for (const row of rows) visit(row.itemKey);
}
export async function generateChecklist(
  tx: GraphTx,
  teamId: string,
  eventId: string,
  templateIds?: string[],
) {
  const old = await tx.seasonChecklist.findUnique({
    where: { teamId_eventId: { teamId, eventId } },
  });
  if (old) return old;
  const event = await tx.event.findFirst({ where: { id: eventId, deletedAt: null } });
  if (!event) throw new BizException('NOT_FOUND');
  const templates = await tx.checklistTemplate.findMany({
    where: {
      enabled: true,
      ...(templateIds?.length ? { id: { in: [...new Set(templateIds)] } } : {}),
    },
    orderBy: { itemKey: 'asc' },
  });
  if (templateIds?.length && templates.length !== new Set(templateIds).size)
    throw new BizException('NOT_FOUND');
  if (!templates.length) return null;
  checklistDependencies(templates);
  const row = await tx.seasonChecklist.create({
    data: { id: ulid(), teamId, eventId, eventDate: checklistDate(event.startAt, 0) },
  });
  if (templates.length)
    await tx.seasonChecklistItem.createMany({
      data: templates.map((t) => ({
        id: ulid(),
        checklistId: row.id,
        itemKey: t.itemKey,
        title: t.title,
        categoryCode: t.categoryCode,
        dependsOn: t.dependsOn as string[],
        cardIds: t.cardIds as string[],
        dueDate: checklistDate(event.startAt, t.leadDays),
      })),
    });
  return row;
}
export async function checklistRequest(
  tx: GraphTx,
  id: string,
  buyerType: string,
  buyerId: string,
  categoryCode: string,
  eventId?: string | null,
  requestId?: string,
) {
  const row = await tx.seasonChecklistItem.findUnique({
    where: { id },
    include: { checklist: true },
  });
  if (!row || buyerType !== 'TEAM' || row.checklist.teamId !== buyerId)
    throw new BizException('NOT_FOUND');
  if (
    row.categoryCode !== categoryCode ||
    (eventId && row.checklist.eventId !== eventId) ||
    (row.requestId && row.requestId !== requestId) ||
    (row.requestId !== requestId && ['DONE', 'SKIPPED'].includes(row.status))
  )
    throw new BizException('INVALID_STATE_TRANSITION');
  return row;
}
const templateView = (r: ChecklistTemplate) => ({
  ...schoolRecord(r),
  itemKey: r.itemKey,
  title: r.title,
  ...(r.categoryCode ? { categoryCode: r.categoryCode } : {}),
  leadDays: r.leadDays,
  dependsOn: r.dependsOn,
  cardIds: r.cardIds,
  enabled: r.enabled,
});
const itemView = (r: SeasonChecklistItem) => ({
  id: r.id,
  checklistId: r.checklistId,
  itemKey: r.itemKey,
  title: r.title,
  ...(r.categoryCode ? { categoryCode: r.categoryCode } : {}),
  dependsOn: r.dependsOn,
  cardIds: r.cardIds,
  dueDate: r.dueDate.toISOString().slice(0, 10),
  status: r.status,
  ...(r.assigneeUserId ? { assigneeUserId: r.assigneeUserId } : {}),
  ...(r.requestId ? { requestId: r.requestId } : {}),
  version: r.version,
});

@Injectable()
export class Checklists implements OnApplicationBootstrap {
  constructor(
    private readonly access: GraphAccess,
    private readonly sources: CompanionSources,
    private readonly policies: EcosystemPolicies,
    private readonly jobs: Jobs,
  ) {
    jobs.register('checklists.remind', () => this.remind());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('checklists.remind', 3600000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_matching', write, 'matching');
  }
  async templates(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = {
        ...(id ? { id } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q } }, { itemKey: { contains: q.q } }] } : {}),
      };
      if (id) {
        const r = await tx.checklistTemplate.findUnique({ where: { id } });
        if (!r) throw new BizException('NOT_FOUND');
        return templateView(r);
      }
      const [rows, total] = await Promise.all([
        tx.checklistTemplate.findMany({
          where,
          orderBy: { itemKey: 'asc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.checklistTemplate.count({ where }),
      ]);
      return pageResult(rows.map(templateView), total, q);
    });
  }
  async saveTemplate(
    p: Principal,
    input: ChecklistTemplateInputDto | ChecklistTemplatePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.checklistTemplate.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || input.version !== old.version))
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as ChecklistTemplateInputDto;
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(v.itemKey) || (old && old.itemKey !== v.itemKey))
        throw new BizException('VALIDATION_FAILED');
      checklistDate(new Date(), v.leadDays);
      if (v.categoryCode && !(await tx.orgCategory.count({ where: { code: v.categoryCode } })))
        throw new BizException('NOT_FOUND');
      for (const cardId of new Set(v.cardIds)) {
        const card = await tx.knowledgeCard.findUnique({ where: { id: cardId } });
        if (!card || !(await this.sources.cardSource(tx, card)))
          throw new BizException('VALIDATION_FAILED', 400, {
            reason: 'CURRENT_PUBLIC_CARD_REQUIRED',
          });
      }
      const data = {
        itemKey: v.itemKey,
        title: schoolName(v.title),
        categoryCode: v.categoryCode || null,
        leadDays: v.leadDays,
        dependsOn: [...new Set(v.dependsOn)],
        cardIds: [...new Set(v.cardIds)],
        enabled: v.enabled,
      };
      const others = await tx.checklistTemplate.findMany({ where: id ? { id: { not: id } } : {} });
      if (others.some((r) => r.itemKey === v.itemKey))
        throw new BizException('INVALID_STATE_TRANSITION');
      checklistDependencies([...others, data]);
      const row = old
        ? await tx.checklistTemplate.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.checklistTemplate.create({ data: { ...data, id: ulid() } });
      await this.access.log(
        tx,
        p,
        actor,
        'checklist.template_save',
        'checklist_templates',
        row.id,
        old,
        row,
      );
      return templateView(row);
    });
  }
  private async member(tx: GraphTx, userId: string, teamId: string) {
    return !!(await tx.teamMember.count({ where: { ...currentMemberWhere(userId), teamId } }));
  }
  private async allowed(tx: GraphTx, p: Principal, teamId: string) {
    const team = await this.access.team(tx, teamId);
    if (team.mergedIntoId) throw new BizException('NOT_FOUND');
    if (await this.access.teamAllowed(tx, p, teamId)) return true;
    if (p.typ === 'user' && (await this.member(tx, p.id, teamId))) return false;
    throw new BizException('FORBIDDEN');
  }
  private async view(tx: GraphTx, id: string) {
    const r = await tx.seasonChecklist.findUniqueOrThrow({
      where: { id },
      include: { items: { orderBy: [{ dueDate: 'asc' }, { itemKey: 'asc' }] } },
    });
    return {
      id: r.id,
      teamId: r.teamId,
      eventId: r.eventId,
      eventDate: r.eventDate.toISOString().slice(0, 10),
      createdAt: r.createdAt.toISOString(),
      items: r.items.map(itemView),
    };
  }
  async create(p: Principal, teamId: string, input: SeasonChecklistInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const team = await this.access.manageTeam(tx, p, teamId);
      if (team.mergedIntoId) throw new BizException('NOT_FOUND');
      if (p.typ === 'user' && policyMinor(await tx.user.findUniqueOrThrow({ where: { id: p.id } })))
        throw new BizException('FORBIDDEN');
      const old = await tx.seasonChecklist.findUnique({
        where: { teamId_eventId: { teamId, eventId: input.eventId } },
      });
      const row = await generateChecklist(tx, teamId, input.eventId, input.templateIds);
      if (!row)
        throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'NO_ENABLED_TEMPLATES' });
      if (!old)
        await this.access.log(
          tx,
          p,
          actor,
          'checklist.create',
          'season_checklists',
          row.id,
          null,
          row,
        );
      return this.view(tx, row.id);
    });
  }
  async list(p: Principal, q: ChecklistQueryDto, teamId?: string) {
    return this.run(p, false, async (tx) => {
      const team = teamId ?? q.teamId;
      if (p.typ !== 'admin' && !team) throw new BizException('FORBIDDEN');
      if (team) await this.allowed(tx, p, team);
      const teams = await tx.team.findMany({
        where: { ...(team ? { id: team } : {}), deletedAt: null, mergedIntoId: null },
        select: { id: true },
      });
      const events = await tx.event.findMany({
        where: { ...(q.eventId ? { id: q.eventId } : {}), deletedAt: null },
        select: { id: true },
      });
      const where = {
        teamId: { in: teams.map((t) => t.id) },
        eventId: { in: events.map((e) => e.id) },
      };
      const [rows, total] = await Promise.all([
        tx.seasonChecklist.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.seasonChecklist.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((r) => this.view(tx, r.id))), total, q);
    });
  }
  async get(p: Principal, id: string, teamId?: string) {
    return this.run(p, false, async (tx) => {
      const r = await tx.seasonChecklist.findUnique({ where: { id } });
      if (!r || (teamId && r.teamId !== teamId)) throw new BizException('NOT_FOUND');
      await this.allowed(tx, p, r.teamId);
      if (!(await tx.event.count({ where: { id: r.eventId, deletedAt: null } })))
        throw new BizException('NOT_FOUND');
      return this.view(tx, id);
    });
  }
  async assignees(p: Principal, q: ChecklistQueryDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin' || !q.checklistId) throw new BizException('VALIDATION_FAILED');
      const list = await tx.seasonChecklist.findUnique({ where: { id: q.checklistId } });
      if (!list) throw new BizException('NOT_FOUND');
      const year = new Date(Date.now() + 8 * 3600000).getUTCFullYear();
      const members = await tx.teamMember.findMany({
        where: {
          teamId: list.teamId,
          status: 'CONFIRMED',
          graduatedAt: null,
          AND: [
            { OR: [{ fromYear: null }, { fromYear: { lte: year } }] },
            { OR: [{ toYear: null }, { toYear: { gte: year } }] },
          ],
        },
        select: { userId: true },
      });
      const where = {
        id: { in: members.map((m) => m.userId).filter((id): id is string => !!id) },
        status: 'ACTIVE' as const,
        ...(q.q ? { nickname: { contains: q.q } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.user.findMany({
          where,
          select: { id: true, nickname: true },
          orderBy: { id: 'asc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.user.count({ where }),
      ]);
      return pageResult(
        rows.map((r) => ({ id: r.id, displayName: r.nickname || '未填写昵称' })),
        total,
        q,
      );
    });
  }
  async items(p: Principal, q: ChecklistQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      if (id) {
        const row = await tx.seasonChecklistItem.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        return itemView(row);
      }
      const where = {
        ...(q.checklistId ? { checklistId: q.checklistId } : {}),
        ...(q.status ? { status: q.status } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.seasonChecklistItem.findMany({
          where,
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.seasonChecklistItem.count({ where }),
      ]);
      return pageResult(rows.map(itemView), total, q);
    });
  }
  async updateItem(p: Principal, id: string, v: ChecklistItemPatchDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await tx.seasonChecklistItem.findUnique({
        where: { id },
        include: { checklist: true },
      });
      if (!old) throw new BizException('NOT_FOUND');
      const manager = await this.allowed(tx, p, old.checklist.teamId);
      if (!(await tx.event.count({ where: { id: old.checklist.eventId, deletedAt: null } })))
        throw new BizException('NOT_FOUND');
      if (old.version !== v.version) throw new BizException('VERSION_CONFLICT');
      if (
        !manager &&
        (old.assigneeUserId !== p.id ||
          v.assigneeUserId !== undefined ||
          v.dueDate !== undefined ||
          v.requestId !== undefined)
      )
        throw new BizException('FORBIDDEN');
      if (
        v.assigneeUserId &&
        (!(await this.member(tx, v.assigneeUserId, old.checklist.teamId)) ||
          !(await tx.user.count({ where: { id: v.assigneeUserId, status: 'ACTIVE' } })))
      )
        throw new BizException('VALIDATION_FAILED');
      if (v.dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate))
        throw new BizException('VALIDATION_FAILED');
      if (v.status && ['DOING', 'DONE'].includes(v.status)) {
        const dependencies = old.dependsOn as string[];
        if (
          (await tx.seasonChecklistItem.count({
            where: {
              checklistId: old.checklistId,
              itemKey: { in: dependencies },
              status: { in: ['DONE', 'SKIPPED'] },
            },
          })) !== dependencies.length
        )
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'CHECKLIST_DEPENDENCIES_PENDING',
          });
      }
      if (v.requestId !== undefined && v.requestId !== old.requestId) {
        if (old.requestId) throw new BizException('INVALID_STATE_TRANSITION');
        const r = v.requestId
          ? await tx.matchingRequest.findUnique({ where: { id: v.requestId } })
          : null;
        if (!r) throw new BizException('NOT_FOUND');
        await checklistRequest(tx, id, r.buyerType, r.buyerId, r.categoryCode, r.eventId, r.id);
        if (r.checklistItemId && r.checklistItemId !== id)
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.matchingRequest.update({
          where: { id: r.id },
          data: { checklistItemId: id, eventId: old.checklist.eventId, version: { increment: 1 } },
        });
      }
      const row = await tx.seasonChecklistItem.update({
        where: { id },
        data: {
          status: v.status,
          assigneeUserId: v.assigneeUserId,
          dueDate: v.dueDate ? new Date(v.dueDate + 'T00:00:00Z') : undefined,
          requestId: v.requestId,
          version: { increment: 1 },
          ...(v.assigneeUserId !== undefined || v.dueDate !== undefined
            ? { remindedAt: null }
            : {}),
        },
      });
      if (row.status === 'DONE' && old.status !== 'DONE')
        await recordActivity(tx, {
          type: 'checklist_item_done',
          ...(p.typ === 'user' ? { userId: p.id } : {}),
          targetType: 'CHECKLIST_ITEM',
          targetId: id,
          dedupeKey: id,
        });
      await this.access.log(
        tx,
        p,
        actor,
        'checklist.item_update',
        'season_checklist_items',
        id,
        old,
        row,
      );
      return itemView(row);
    });
  }
  async remind() {
    let sent = 0,
      cursor: string | undefined;
    for (;;) {
      const batch = await this.remindBatch(cursor);
      sent += batch.sent;
      if (!batch.more) return { sent };
      cursor = batch.cursor;
    }
  }
  private async remindBatch(cursor?: string) {
    return this.access.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (!(await tx.featureFlag.count({ where: { key: 'matching', enabled: true } })))
          return { sent: 0, more: false, cursor: undefined };
        const today = checklistDate(new Date(), 0),
          upper = new Date(+today + 30 * 86400000);
        const items = await tx.seasonChecklistItem.findMany({
          where: {
            ...(cursor ? { id: { gt: cursor } } : {}),
            status: { in: ['TODO', 'DOING'] },
            remindedAt: null,
            dueDate: { lte: upper },
          },
          include: { checklist: true },
          orderBy: { id: 'asc' },
          take: 200,
        });
        let sent = 0;
        for (const item of items) {
          const team = await tx.team.findFirst({
              where: { id: item.checklist.teamId, deletedAt: null, mergedIntoId: null },
            }),
            event = await tx.event.findFirst({
              where: { id: item.checklist.eventId, deletedAt: null, endAt: { gte: new Date() } },
            });
          if (!team || !event) continue;
          const days = (
            await this.policies.forScope(tx, 'matching.checklistReminderDays', {
              scopeType: 'TEAM',
              scopeId: team.id,
            })
          ).value.number!;
          if (+item.dueDate > +today + days * 86400000) continue;
          const roles = await tx.scopeRole.findMany({
            where: {
              ...activeRoles(),
              OR: [
                { scopeType: 'TEAM', scopeId: team.id, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
                ...(team.schoolId
                  ? [{ scopeType: 'SCHOOL', scopeId: team.schoolId, role: 'SCHOOL_ADMIN' }]
                  : []),
              ],
            },
            select: { userId: true },
          });
          const users = new Set(roles.map((r) => r.userId).filter((id): id is string => !!id));
          if (item.assigneeUserId && (await this.member(tx, item.assigneeUserId, team.id)))
            users.add(item.assigneeUserId);
          for (const userId of [...users].sort()) {
            await schoolNotice(
              tx,
              userId,
              'checklist_due',
              '赛季清单待办提醒',
              item.title,
              `/learn/teams/${team.id}/checklists/${item.checklistId}`,
            );
            sent++;
          }
          if (users.size)
            await tx.seasonChecklistItem.update({
              where: { id: item.id },
              data: { remindedAt: new Date() },
            });
        }
        return { sent, more: items.length === 200, cursor: items.at(-1)?.id };
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
  }
}
