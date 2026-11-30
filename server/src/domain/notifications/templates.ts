import { wechatFields } from './wechat-rules';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, parseSort } from '../../common/pagination';
import { RichText } from '../content/rich-text';
import { lockConfiguration } from '../site/configuration';
import { Notifications } from './notifications';
import { TemplateInputDto, TemplatePatchDto, TemplateQueryDto } from './templates.dto';
@Injectable()
export class NotificationTemplates {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly rich: RichText,
    private readonly notifications: Notifications,
  ) {}
  async list(q: TemplateQueryDto) {
    const where = { key: q.key, channel: q.channel, locale: q.locale };
    const [rows, total] = await Promise.all([
      this.db.client.notificationTemplate.findMany({
        where,
        orderBy: parseSort(q.sort, ['key'], 'key'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.notificationTemplate.count({ where }),
    ]);
    return pageResult(rows, total, q);
  }
  async detail(id: string) {
    const row = await this.db.client.notificationTemplate.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async save(input: TemplateInputDto | TemplatePatchDto, actor: AuditActor, id?: string) {
    try {
      return await this.db.client.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          if (id)
            await tx.$queryRaw`SELECT id FROM notification_templates WHERE id=${id} FOR UPDATE`;
          const old = id ? await tx.notificationTemplate.findUnique({ where: { id } }) : null;
          if (id && !old) throw new BizException('NOT_FOUND');
          const merged = { ...old, ...input };
          const locale = await tx.locale.findUnique({ where: { code: merged.locale! } });
          if (!locale) throw new BizException('LOCALE_NOT_SUPPORTED');
          const body =
            merged.channel === 'WECHAT_SUBSCRIBE' ? merged.body! : this.rich.clean(merged.body!);
          if (merged.channel === 'WECHAT_SUBSCRIBE') {
            wechatFields(body);
            if (!/^[A-Za-z0-9_-]{1,50}$/.test(merged.providerTemplateCode ?? ''))
              throw new BizException('VALIDATION_FAILED', 400, { field: 'providerTemplateCode' });
          }
          if (!body.trim() || Buffer.byteLength(body, 'utf8') > 65535)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'body', message: 'Use a nonempty template within 65535 UTF-8 bytes' },
            ]);
          const data = { ...input, locale: locale.code, body };
          const saved = old
            ? await tx.notificationTemplate.update({ where: { id: old.id }, data })
            : await tx.notificationTemplate.create({
                data: { ...data, id: ulid() } as Prisma.NotificationTemplateCreateInput,
              });
          await this.audit.write(
            {
              ...actor,
              action: 'notification-template.' + (old ? 'update' : 'create'),
              resourceType: 'notification_templates',
              resourceId: saved.id,
              before: old ?? undefined,
              after: saved,
            },
            tx,
          );
          return saved;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'key', message: 'This notification key, channel and locale already exist' },
        ]);
      throw e;
    }
  }
  async remove(id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM notification_templates WHERE id=${id} FOR UPDATE`;
      const row = await tx.notificationTemplate.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      await tx.notificationTemplate.delete({ where: { id: row.id } });
      await this.audit.write(
        {
          ...actor,
          action: 'notification-template.delete',
          resourceType: 'notification_templates',
          resourceId: row.id,
          before: row,
        },
        tx,
      );
    });
  }
  async test(id: string, to: string, actor: AuditActor) {
    const template = await this.detail(id);
    const recipient = ['INBOX', 'WECHAT_SUBSCRIBE'].includes(template.channel)
      ? await this.db.client.user.findFirst({ where: { id: to, status: 'ACTIVE' } })
      : null;
    if (['INBOX', 'WECHAT_SUBSCRIBE'].includes(template.channel) && !recipient)
      throw new BizException('NOT_FOUND');
    if (template.channel === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))
      throw new BizException('VALIDATION_FAILED');
    if (template.channel === 'SMS' && !/^\+[1-9]\d{6,14}$/.test(to))
      throw new BizException('VALIDATION_FAILED');
    const variables = [
      ...((template.subject ?? '') + ' ' + template.body).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g),
    ].map((m) => m[1]);
    const params = Object.fromEntries(
      variables.map((key) => [
        key,
        key === 'code'
          ? '000000'
          : key === 'minutes'
            ? '5'
            : template.locale === 'zh-CN'
              ? '测试内容'
              : 'Test value',
      ]),
    );
    // Persist delivery and audit together; the existing recovery scheduler enqueues it.
    return this.db.client.$transaction(async (tx) => {
      const result = await this.notifications.deliverTemplate(
        template,
        to,
        params,
        recipient?.id,
        tx,
      );
      await this.audit.write(
        {
          ...actor,
          action: 'notification-template.test',
          resourceType: 'notification_templates',
          resourceId: template.id,
          after: {
            jobId: result.jobId,
            [['INBOX', 'WECHAT_SUBSCRIBE'].includes(template.channel)
              ? 'userId'
              : template.channel === 'EMAIL'
                ? 'email'
                : 'phone']: recipient?.id ?? to,
          },
        },
        tx,
      );
      return { ...result, skipped: false };
    });
  }
}
