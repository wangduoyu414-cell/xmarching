import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Notifications } from '../notifications/notifications';
import { RegistrationDocumentInputDto } from './registration.dto';

/**
 * 赛后资料：章程规定评委录音点评和证书赛后发给各队。组委会在后台把文件挂到对应报名上，
 * 领队在「我的报名」里下载（私有文件，每次签发 5 分钟有效的链接）。
 */
@Injectable()
export class RegistrationDocuments {
  constructor(
    private readonly db: Db,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly audit: Audit,
    private readonly notifications: Notifications,
  ) {}
  private async registration(id: string) {
    const row = await this.db.client.registration.findFirst({ where: { id, targetType: 'EVENT' } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async list(registrationId: string) {
    await this.registration(registrationId);
    const rows = await this.db.client.registrationDocument.findMany({
      where: { registrationId },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    });
    const files = await this.db.client.file.findMany({
      where: { id: { in: rows.map((r) => r.fileId) } },
    });
    return rows.map((r) => {
      const f = files.find((f) => f.id === r.fileId);
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        name: f?.originalName ?? '',
        mime: f?.mime ?? '',
        size: f?.size ?? 0,
        createdAt: r.createdAt,
      };
    });
  }
  async add(
    registrationId: string,
    input: RegistrationDocumentInputDto,
    p: Principal,
    actor: AuditActor,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM registrations WHERE id=${registrationId} FOR UPDATE`;
        const registration = await tx.registration.findFirst({
          where: { id: registrationId, targetType: 'EVENT' },
        });
        if (!registration) throw new BizException('NOT_FOUND');
        if (!['CONFIRMED', 'AWAITING_PAYMENT'].includes(registration.status))
          throw new BizException('INVALID_STATE_TRANSITION');
        const file = await this.files.reference(tx, p, input.fileId, ['REGISTRATION_DOCUMENT']);
        if (file.bucket !== 'PRIVATE') throw new BizException('FILE_NOT_READY');
        const count = await tx.registrationDocument.count({ where: { registrationId } });
        if (count >= 20)
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'fileId', message: 'At most 20 documents per registration' },
          ]);
        const saved = await tx.registrationDocument.create({
          data: {
            id: ulid(),
            registrationId,
            kind: input.kind,
            fileId: file.id,
            title: input.title.trim(),
            sort: count,
            createdBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'registration.document.create',
            resourceType: 'registration_documents',
            resourceId: saved.id,
            after: saved,
          },
          tx,
        );
        const [user, event, locales] = await Promise.all([
          tx.user.findUniqueOrThrow({ where: { id: registration.userId } }),
          tx.event.findUniqueOrThrow({ where: { id: registration.targetId } }),
          tx.locale.findMany(),
        ]);
        await this.notifications.user(
          'REGISTRATION_DOCUMENT_READY',
          user,
          {
            no: registration.no,
            eventName: resolveText(event.name, user.locale, locales).value,
            teamName: registration.teamName,
            title: saved.title,
            link: '/me/registrations/' + registration.no,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return (await this.list(registrationId)).find((d) => d.id === row.id)!;
  }
  async remove(registrationId: string, id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      const row = await tx.registrationDocument.findFirst({ where: { id, registrationId } });
      if (!row) throw new BizException('NOT_FOUND');
      await tx.registrationDocument.delete({ where: { id } });
      await this.audit.write(
        {
          ...actor,
          action: 'registration.document.delete',
          resourceType: 'registration_documents',
          resourceId: id,
          before: row,
        },
        tx,
      );
    });
  }
  /** Signed link for the registration owner. */
  async url(no: string, id: string, userId: string) {
    const registration = await this.db.client.registration.findFirst({
      where: { no, userId, targetType: 'EVENT' },
    });
    if (!registration) throw new BizException('NOT_FOUND');
    const doc = await this.db.client.registrationDocument.findFirst({
      where: { id, registrationId: registration.id },
    });
    if (!doc) throw new BizException('NOT_FOUND');
    const file = await this.db.client.file.findFirst({
      where: { id: doc.fileId, status: 'READY' },
    });
    if (!file || file.bucket !== 'PRIVATE') throw new BizException('NOT_FOUND');
    return {
      url: await this.providers.storage.signGetUrl(file.bucket, file.objectKey, 300),
      expiresAt: new Date(Date.now() + 300000),
    };
  }
}
