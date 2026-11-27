import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, SeasonDocument } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { ContentPresentation } from '../content/presentation';
import { TranslationStore } from '../content/translation-store';
import { SeasonDocumentInputDto, SeasonDocumentPatchDto } from './season.dto';

/** 赛季文件：章程、年度规划等，挂在赛季上而不是某一场赛事上。 */
@Injectable()
export class SeasonDocuments {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly files: Files,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
  ) {}
  private async season(id: string, tx: Prisma.TransactionClient = this.db.client, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM seasons WHERE id=${id} FOR UPDATE`;
    const row = await tx.season.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async view(row: SeasonDocument) {
    return { ...row, fileId: await this.presentation.fileRef(row.fileId) };
  }
  private async touch(seasonId: string, tx: Prisma.TransactionClient, adminId: string | null) {
    await tx.season.update({
      where: { id: seasonId },
      data: { version: { increment: 1 }, updatedBy: adminId },
    });
  }
  private async changed(seasonId: string) {
    await this.changes.changed('SEASON', await this.season(seasonId));
  }
  async list(seasonId: string) {
    await this.season(seasonId);
    const rows = await this.db.client.seasonDocument.findMany({
      where: { seasonId },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(rows.map((r) => this.view(r)));
  }
  async save(
    seasonId: string,
    input: SeasonDocumentInputDto | SeasonDocumentPatchDto,
    p: Principal,
    actor: AuditActor,
    id?: string,
  ) {
    const locales = await this.db.client.locale.findMany();
    if (input.title !== undefined && input.title !== null) validateLText(input.title, locales);
    const saved = await this.db.client.$transaction(
      async (tx) => {
        await this.season(seasonId, tx, true);
        const old = id ? await tx.seasonDocument.findFirst({ where: { id, seasonId } }) : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        const fileId = input.fileId ?? old?.fileId;
        if (!fileId) throw new BizException('VALIDATION_FAILED');
        const file = await this.files.reference(tx, p, fileId, ['DOCUMENT']);
        if (file.bucket !== 'PUBLIC' || file.mime !== 'application/pdf')
          throw new BizException('FILE_NOT_READY');
        const title = { ...((old?.title as LText) ?? {}), ...(input.title ?? {}) };
        validateLText(title, locales, true, 'title');
        const data = { fileId: file.id, title, sort: input.sort ?? old?.sort ?? 0 };
        const row = old
          ? await tx.seasonDocument.update({ where: { id }, data })
          : await tx.seasonDocument.create({ data: { ...data, id: ulid(), seasonId } });
        await this.audit.write(
          {
            ...actor,
            action: 'season.document.' + (old ? 'update' : 'create'),
            resourceType: 'season_documents',
            resourceId: row.id,
            before: old ?? undefined,
            after: row,
          },
          tx,
        );
        await this.touch(seasonId, tx, actor.adminId);
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(seasonId);
    return this.view(saved);
  }
  async remove(seasonId: string, id: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await this.season(seasonId, tx, true);
        const old = await tx.seasonDocument.findFirst({ where: { id, seasonId } });
        if (!old) throw new BizException('NOT_FOUND');
        await tx.seasonDocument.delete({ where: { id } });
        await this.audit.write(
          {
            ...actor,
            action: 'season.document.delete',
            resourceType: 'season_documents',
            resourceId: id,
            before: old,
          },
          tx,
        );
        await this.touch(seasonId, tx, actor.adminId);
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(seasonId);
  }
  async sort(seasonId: string, items: { id: string; sort: number }[], actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await this.season(seasonId, tx, true);
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          if (!(await tx.seasonDocument.findFirst({ where: { id: item.id, seasonId } })))
            throw new BizException('NOT_FOUND');
          await tx.seasonDocument.update({ where: { id: item.id }, data: { sort: item.sort } });
        }
        await this.audit.write(
          {
            ...actor,
            action: 'season.document.sort',
            resourceType: 'season_documents',
            resourceId: seasonId,
            after: { items },
          },
          tx,
        );
        await this.touch(seasonId, tx, actor.adminId);
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(seasonId);
  }
}
