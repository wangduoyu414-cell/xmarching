import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, EventMedia } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { ContentPresentation } from '../content/presentation';
import { TranslationStore } from '../content/translation-store';
import { Events } from './events';
import { EventScheduleChanges } from './schedule-changes';
import {
  ScheduleInputDto,
  SchedulePatchDto,
  EventMediaInputDto,
  EventMediaPatchDto,
} from './event-children.dto';
@Injectable()
export class EventChildren {
  constructor(
    private readonly db: Db,
    private readonly events: Events,
    private readonly audit: Audit,
    private readonly files: Files,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
    private readonly scheduleChanges: EventScheduleChanges,
  ) {}
  private async parent(
    eventId: string,
    tx: Prisma.TransactionClient = this.db.client,
    lock = false,
  ) {
    const row = await this.events.row(eventId, tx, lock);
    if (row.deletedAt) throw new BizException('NOT_FOUND');
    return row;
  }
  private async changed(eventId: string) {
    await this.changes.changed('EVENT', await this.events.row(eventId));
  }
  private async mediaView(row: EventMedia) {
    return { ...row, fileId: await this.presentation.fileRef(row.fileId) };
  }
  async list(eventId: string, type: 'schedule' | 'media') {
    await this.parent(eventId);
    return type === 'schedule'
      ? this.db.client.eventScheduleItem.findMany({
          where: { eventId },
          orderBy: [{ sort: 'asc' }, { startAt: 'asc' }, { id: 'asc' }],
        })
      : Promise.all(
          (
            await this.db.client.eventMedia.findMany({
              where: { eventId },
              orderBy: [{ sort: 'asc' }, { id: 'asc' }],
            })
          ).map((r) => this.mediaView(r)),
        );
  }
  async schedule(
    eventId: string,
    input: ScheduleInputDto | SchedulePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const locales = await this.db.client.locale.findMany();
    if (input.title !== undefined) validateLText(input.title, locales);
    if (input.description !== undefined && input.description !== null)
      validateLText(input.description, locales);
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const event = await this.parent(eventId, tx, true);
        const old = id ? await tx.eventScheduleItem.findFirst({ where: { id, eventId } }) : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        if (
          old &&
          'expectedUpdatedAt' in input &&
          input.expectedUpdatedAt !== undefined &&
          new Date(input.expectedUpdatedAt).getTime() !== old.updatedAt.getTime()
        )
          throw new BizException('VERSION_CONFLICT', 409, {
            updatedAt: old.updatedAt.toISOString(),
          });
        const title = { ...((old?.title as LText) ?? {}), ...input.title };
        validateLText(title, locales, true, 'title');
        const startAt = input.startAt ? new Date(input.startAt) : old!.startAt,
          endAt =
            input.endAt === null
              ? null
              : input.endAt
                ? new Date(input.endAt)
                : (old?.endAt ?? null);
        if (endAt && endAt <= startAt)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'endAt', message: 'End must be after start' },
          ]);
        const teamId = input.teamId === undefined ? (old?.teamId ?? null) : input.teamId;
        if (teamId && !(await tx.team.findFirst({ where: { id: teamId, deletedAt: null } })))
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'teamId', message: 'Unknown team' },
          ]);
        const description =
          input.description === null || (input.description === undefined && !old?.description)
            ? Prisma.DbNull
            : { ...((old?.description as LText) ?? {}), ...input.description };
        const data = {
          startAt,
          endAt,
          title,
          description,
          teamId,
          sort: input.sort ?? old?.sort ?? 0,
        };
        const row = old
          ? await tx.eventScheduleItem.update({
              where: { id },
              data: {
                ...data,
                updatedAt: new Date(Math.max(Date.now(), old.updatedAt.getTime() + 1)),
              },
            })
          : await tx.eventScheduleItem.create({ data: { ...data, id: ulid(), eventId } });
        await this.scheduleChanges.record(tx, event, old, row);
        await this.audit.write(
          {
            ...actor,
            action: 'event.schedule.' + (old ? 'update' : 'create'),
            resourceType: 'event_schedule_items',
            resourceId: row.id,
            before: old ?? undefined,
            after: row,
          },
          tx,
        );
        await tx.event.update({
          where: { id: eventId },
          data: { version: { increment: 1 }, updatedBy: actor.adminId },
        });
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(eventId);
    return saved;
  }
  async media(
    eventId: string,
    input: EventMediaInputDto | EventMediaPatchDto,
    p: Principal,
    actor: AuditActor,
    id?: string,
  ) {
    const locales = await this.db.client.locale.findMany();
    if (input.caption !== undefined && input.caption !== null)
      validateLText(input.caption, locales);
    const saved = await this.db.client.$transaction(
      async (tx) => {
        await this.parent(eventId, tx, true);
        const old = id ? await tx.eventMedia.findFirst({ where: { id, eventId } }) : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        const type = input.type ?? old!.type,
          fileId = input.fileId ?? old!.fileId;
        const file = await this.files.reference(tx, p, fileId, [
          type === 'PHOTO' ? 'CONTENT_IMAGE' : 'DOCUMENT',
        ]);
        if (
          file.bucket !== 'PUBLIC' ||
          (type === 'PHOTO' ? !file.mime.startsWith('image/') : file.mime !== 'application/pdf')
        )
          throw new BizException('FILE_NOT_READY');
        const caption =
          input.caption === null || (input.caption === undefined && !old?.caption)
            ? Prisma.DbNull
            : { ...((old?.caption as LText) ?? {}), ...input.caption };
        const data = { type, fileId: file.id, caption, sort: input.sort ?? old?.sort ?? 0 };
        const row = old
          ? await tx.eventMedia.update({ where: { id }, data })
          : await tx.eventMedia.create({ data: { ...data, id: ulid(), eventId } });
        await this.audit.write(
          {
            ...actor,
            action: 'event.media.' + (old ? 'update' : 'create'),
            resourceType: 'event_media',
            resourceId: row.id,
            before: old ?? undefined,
            after: row,
          },
          tx,
        );
        await tx.event.update({
          where: { id: eventId },
          data: { version: { increment: 1 }, updatedBy: actor.adminId },
        });
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(eventId);
    return this.mediaView(saved);
  }
  async remove(eventId: string, id: string, type: 'schedule' | 'media', actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        const event = await this.parent(eventId, tx, true);
        const old =
          type === 'schedule'
            ? await tx.eventScheduleItem.findFirst({ where: { id, eventId } })
            : await tx.eventMedia.findFirst({ where: { id, eventId } });
        if (!old) throw new BizException('NOT_FOUND');
        if ('startAt' in old) {
          await tx.eventScheduleItem.delete({ where: { id } });
          await this.scheduleChanges.record(tx, event, old, null);
        } else await tx.eventMedia.delete({ where: { id } });
        await this.audit.write(
          {
            ...actor,
            action: 'event.' + type + '.delete',
            resourceType: type === 'schedule' ? 'event_schedule_items' : 'event_media',
            resourceId: id,
            before: old,
          },
          tx,
        );
        await tx.event.update({
          where: { id: eventId },
          data: { version: { increment: 1 }, updatedBy: actor.adminId },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(eventId);
  }
  async sort(
    eventId: string,
    items: { id: string; sort: number }[],
    type: 'schedule' | 'media',
    actor: AuditActor,
  ) {
    await this.db.client.$transaction(
      async (tx) => {
        await this.parent(eventId, tx, true);
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const row =
            type === 'schedule'
              ? await tx.eventScheduleItem.findFirst({ where: { id: item.id, eventId } })
              : await tx.eventMedia.findFirst({ where: { id: item.id, eventId } });
          if (!row) throw new BizException('NOT_FOUND');
          if (type === 'schedule')
            await tx.eventScheduleItem.update({
              where: { id: item.id },
              data: {
                sort: item.sort,
                updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
              },
            });
          else await tx.eventMedia.update({ where: { id: item.id }, data: { sort: item.sort } });
        }
        await this.audit.write(
          {
            ...actor,
            action: 'event.' + type + '.sort',
            resourceType: type === 'schedule' ? 'event_schedule_items' : 'event_media',
            resourceId: eventId,
            after: { items },
          },
          tx,
        );
        await tx.event.update({
          where: { id: eventId },
          data: { version: { increment: 1 }, updatedBy: actor.adminId },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed(eventId);
  }
}
