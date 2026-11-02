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
          const work = await tx.work.findFirst({
            where: { id: input.workId ?? old?.workId, deletedAt: null },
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
          if (
            old &&
            old.workId !== work.id &&
            ((campaign.startAt as Date) <= new Date() ||
              (await tx.voteRecord.count({ where: { itemId: old.id } })))
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          const row = old
            ? await tx.voteItem.update({
                where: { id: old.id },
                data: { workId: work.id, sort: input.sort },
              })
            : await tx.voteItem.create({
                data: {
                  id: ulid(),
                  campaignId: campaign.id,
                  workId: work.id,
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
          { field: 'workId', message: 'Work already nominated' },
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
  async stats(id: string) {
    const rows = await this.items(id),
      [works, voters] = await Promise.all([
        this.db.client.work.findMany({
          where: { id: { in: rows.map((i) => i.workId) } },
          select: { id: true, title: true },
        }),
        this.db.client.voteRecord.groupBy({
          by: ['userId'],
          where: { campaignId: id, status: 'VALID' },
        }),
      ]);
    return {
      items: rows.map((i) => ({
        itemId: i.id,
        workTitle: works.find((w) => w.id === i.workId)?.title ?? {},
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
