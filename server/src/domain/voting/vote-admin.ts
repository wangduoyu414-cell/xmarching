import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, parseSort } from '../../common/pagination';
import { TranslationStore } from '../content/translation-store';
import { ContentCatalog } from '../content/catalog';
import { VoteItemInputDto, VoteItemPatchDto, VoteRecordsQueryDto } from './vote.dto';
@Injectable()
export class VoteAdmin {
  constructor(
    private readonly db: Db,
    private readonly catalog: ContentCatalog,
    private readonly audit: Audit,
    private readonly changes: TranslationStore,
  ) {}
  async items(campaignId: string) {
    await this.catalog.row('VOTE_CAMPAIGN', campaignId);
    return this.db.client.voteItem.findMany({
      where: { campaignId },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
  }
  async saveItem(
    campaignId: string,
    input: VoteItemInputDto | VoteItemPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    let result;
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          const campaign = await this.catalog.row('VOTE_CAMPAIGN', campaignId, tx, true);
          if (campaign.deletedAt || campaign.status === 'CANCELLED')
            throw new BizException('INVALID_STATE_TRANSITION');
          const old = id
            ? await tx.voteItem.findFirst({ where: { id, campaignId: campaign.id } })
            : null;
          if (id && !old) throw new BizException('NOT_FOUND');
          // A candidate is either a work (a performance video) or a team (popularity of the team itself).
          const wantsTeam = input.teamId !== undefined || (!input.workId && !!old?.teamId);
          if (input.workId && input.teamId)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'teamId', message: 'Choose either a work or a team' },
            ]);
          let target: { workId: string | null; teamId: string | null };
          if (wantsTeam) {
            const team = await tx.team.findFirst({
              where: { id: input.teamId ?? old?.teamId ?? '', deletedAt: null },
            });
            if (!team) throw new BizException('NOT_FOUND');
            if (campaign.status === 'PUBLISHED' && team.status !== 'PUBLISHED')
              throw new BizException('INVALID_STATE_TRANSITION');
            target = { workId: null, teamId: team.id };
          } else {
            const work = await tx.work.findFirst({
              where: { id: input.workId ?? old?.workId ?? '', deletedAt: null },
            });
            if (!work) throw new BizException('NOT_FOUND');
            if (campaign.seasonId && work.seasonId !== campaign.seasonId)
              throw new BizException('VALIDATION_FAILED', 400, [
                { field: 'workId', message: 'Work must belong to campaign season' },
              ]);
            if (
              campaign.status === 'PUBLISHED' &&
              (work.status !== 'PUBLISHED' || !work.publishedAt || work.publishedAt > new Date())
            )
              throw new BizException('INVALID_STATE_TRANSITION');
            target = { workId: work.id, teamId: null };
          }
          if (
            old &&
            (old.workId !== target.workId || old.teamId !== target.teamId) &&
            ((campaign.startAt as Date) <= new Date() ||
              (await tx.voteRecord.count({ where: { itemId: old.id } })))
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          const row = old
            ? await tx.voteItem.update({
                where: { id: old.id },
                data: { ...target, sort: input.sort },
              })
            : await tx.voteItem.create({
                data: {
                  id: ulid(),
                  campaignId: campaign.id,
                  ...target,
                  sort: input.sort ?? 0,
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: 'vote_item.' + (old ? 'update' : 'create'),
              resourceType: 'vote_items',
              resourceId: row.id,
              before: old ?? undefined,
              after: row,
            },
            tx,
          );
          return { row, campaign };
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          {
            field: input.teamId ? 'teamId' : 'workId',
            message: 'Candidate already nominated',
          },
        ]);
      throw error;
    }
    await this.changes.changed('VOTE_CAMPAIGN', result.campaign);
    return result.row;
  }
  async removeItem(campaignId: string, id: string, actor: AuditActor) {
    const campaign = await this.db.client.$transaction(
      async (tx) => {
        const c = await this.catalog.row('VOTE_CAMPAIGN', campaignId, tx, true);
        if (c.deletedAt || (c.startAt as Date) <= new Date())
          throw new BizException('INVALID_STATE_TRANSITION');
        const row = await tx.voteItem.findFirst({ where: { id, campaignId: c.id } });
        if (!row) throw new BizException('NOT_FOUND');
        if (await tx.voteRecord.count({ where: { itemId: row.id } }))
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.voteItem.delete({ where: { id: row.id } });
        await this.audit.write(
          {
            ...actor,
            action: 'vote_item.delete',
            resourceType: 'vote_items',
            resourceId: row.id,
            before: row,
          },
          tx,
        );
        return c;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('VOTE_CAMPAIGN', campaign);
  }
  async sortItems(campaignId: string, items: { id: string; sort: number }[], actor: AuditActor) {
    const campaign = await this.db.client.$transaction(
      async (tx) => {
        const c = await this.catalog.row('VOTE_CAMPAIGN', campaignId, tx, true);
        if (c.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const row = await tx.voteItem.findFirst({ where: { id: item.id, campaignId: c.id } });
          if (!row) throw new BizException('NOT_FOUND');
          await tx.voteItem.update({ where: { id: row.id }, data: { sort: item.sort } });
        }
        await this.audit.write(
          {
            ...actor,
            action: 'vote_item.sort',
            resourceType: 'vote_campaigns',
            resourceId: c.id,
            after: items,
          },
          tx,
        );
        return c;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('VOTE_CAMPAIGN', campaign);
  }
  /**
   * 把本季已确认报名的队伍一次加为候选（队伍人气投票）。只加已发布的队伍档案，已在候选里的不重复加。
   */
  async importTeams(campaignId: string, actor: AuditActor) {
    const result = await this.db.client.$transaction(
      async (tx) => {
        const campaign = await this.catalog.row('VOTE_CAMPAIGN', campaignId, tx, true);
        if (campaign.deletedAt || campaign.status === 'CANCELLED')
          throw new BizException('INVALID_STATE_TRANSITION');
        if (!campaign.seasonId)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'seasonId', message: 'Set the campaign season before importing teams' },
          ]);
        const events = await tx.event.findMany({
          where: { seasonId: String(campaign.seasonId), deletedAt: null },
          select: { id: true },
        });
        const registrations = await tx.registration.findMany({
          where: {
            targetType: 'EVENT',
            targetId: { in: events.map((e) => e.id) },
            status: 'CONFIRMED',
            teamId: { not: null },
          },
          select: { teamId: true },
        });
        const teamIds = [...new Set(registrations.map((r) => r.teamId!))];
        const [teams, existing, last] = await Promise.all([
          tx.team.findMany({ where: { id: { in: teamIds }, deletedAt: null } }),
          tx.voteItem.findMany({ where: { campaignId: campaign.id, teamId: { in: teamIds } } }),
          tx.voteItem.aggregate({ where: { campaignId: campaign.id }, _max: { sort: true } }),
        ]);
        let sort = last._max.sort ?? 0,
          created = 0,
          skipped = 0;
        for (const team of teams.sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))) {
          if (existing.some((e) => e.teamId === team.id)) continue;
          if (team.status !== 'PUBLISHED') {
            skipped++;
            continue;
          }
          await tx.voteItem.create({
            data: { id: ulid(), campaignId: campaign.id, teamId: team.id, sort: ++sort },
          });
          created++;
        }
        skipped += teamIds.length - teams.length;
        await this.audit.write(
          {
            ...actor,
            action: 'vote_item.import_teams',
            resourceType: 'vote_campaigns',
            resourceId: campaign.id,
            after: { created, existing: existing.length, skipped },
          },
          tx,
        );
        return { campaign, created, existing: existing.length, skipped };
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
    await this.changes.changed('VOTE_CAMPAIGN', result.campaign);
    return { created: result.created, existing: result.existing, skipped: result.skipped };
  }
  async stats(id: string) {
    const rows = await this.items(id),
      [works, teams, voters] = await Promise.all([
        this.db.client.work.findMany({
          where: { id: { in: rows.flatMap((i) => (i.workId ? [i.workId] : [])) } },
          select: { id: true, title: true },
        }),
        this.db.client.team.findMany({
          where: { id: { in: rows.flatMap((i) => (i.teamId ? [i.teamId] : [])) } },
          select: { id: true, name: true },
        }),
        this.db.client.voteRecord.groupBy({
          by: ['userId'],
          where: { campaignId: id, status: 'VALID' },
        }),
      ]);
    return {
      items: rows.map((i) => ({
        itemId: i.id,
        workTitle: ((i.workId
          ? works.find((w) => w.id === i.workId)?.title
          : teams.find((t) => t.id === i.teamId)?.name) ?? {}) as Record<string, string>,
        targetType: i.teamId ? 'TEAM' : 'WORK',
        voteCount: i.voteCount,
        flaggedCount: i.flaggedCount,
      })),
      totalValid: rows.reduce((n, i) => n + i.voteCount, 0),
      totalFlagged: rows.reduce((n, i) => n + i.flaggedCount, 0),
      uniqueVoters: voters.length,
    };
  }
  async records(id: string, q: VoteRecordsQueryDto) {
    await this.catalog.row('VOTE_CAMPAIGN', id);
    const where: Prisma.VoteRecordWhereInput = {
      campaignId: id,
      status: q.status,
      itemId: q.itemId,
      userId: q.userId,
      ip: q.ip,
      deviceId: q.deviceId,
      voteDate: q.date ? new Date(q.date + 'T00:00:00Z') : undefined,
    };
    const [rows, total] = await Promise.all([
      this.db.client.voteRecord.findMany({
        where,
        orderBy: parseSort(q.sort, ['createdAt'], '-createdAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.voteRecord.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ({ ...r, voteDate: r.voteDate.toISOString().slice(0, 10) })),
      total,
      q,
    );
  }
}
