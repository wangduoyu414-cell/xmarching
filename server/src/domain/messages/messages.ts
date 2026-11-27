import { acquisitionCode } from '../marketing/sources';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Message, Prisma } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { RateLimit } from '../../common/redis-tools';
import { Audit, AuditActor } from '../../common/audit';
import { pageResult } from '../../common/pagination';
import { lockAccount } from '../auth/account-state';
import { Consents } from '../auth/consents';
import { Settings } from '../site/settings';
import { businessRange } from '../../common/date-range';
import { Notifications } from '../notifications/notifications';
import { MessageInputDto, MessageQueryDto } from './message.dto';
@Injectable()
export class Messages {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly notifications: Notifications,
    private readonly rate: RateLimit,
    private readonly audit: Audit,
  ) {}
  async view(row: Message, admin = false) {
    const value = {
      id: row.id,
      category: row.category,
      subject: row.subject,
      content: row.content,
      relatedType: row.relatedType,
      relatedId: row.relatedId,
      status: row.status,
      reply: row.reply,
      repliedAt: row.repliedAt,
      createdAt: row.createdAt,
    };
    if (!admin) return value;
    const [user, author] = await Promise.all([
      this.db.client.user.findUniqueOrThrow({
        where: { id: row.userId },
        select: { id: true, nickname: true },
      }),
      row.repliedBy
        ? this.db.client.admin.findUnique({
            where: { id: row.repliedBy },
            select: { displayName: true },
          })
        : null,
    ]);
    return {
      ...value,
      user,
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      repliedByName: author?.displayName ?? null,
    };
  }
  async list(q: MessageQueryDto, userId?: string) {
    const where: Prisma.MessageWhereInput = {
      userId,
      status: q.status,
      category: q.category,
      createdAt: businessRange(q),
      ...(q.q
        ? {
            OR: [
              { subject: { contains: q.q } },
              { content: { contains: q.q } },
              { contactName: { contains: q.q } },
              { contactEmail: { contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.message.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.message.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r, !userId))), total, q);
  }
  async detail(id: string, userId?: string) {
    const row = await this.db.client.message.findFirst({ where: { id, userId } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row, !userId);
  }
  private async related(tx: Prisma.TransactionClient, input: MessageInputDto, userId: string) {
    if (Boolean(input.relatedType) !== Boolean(input.relatedId))
      throw new BizException('VALIDATION_FAILED');
    if (!input.relatedId) return null;
    const id = input.relatedId;
    let row: { id: string } | null = null;
    switch (input.relatedType) {
      case 'EVENT':
        row = await tx.event.findFirst({
          where: { id, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
        });
        break;
      case 'ARTICLE':
        row = await tx.article.findFirst({
          where: { id, deletedAt: null, status: 'PUBLISHED', publishedAt: { lte: new Date() } },
        });
        break;
      case 'PRODUCT':
        row = await tx.product.findFirst({ where: { id, deletedAt: null, status: 'ON_SALE' } });
        break;
      case 'ORDER':
        row = await tx.order.findFirst({ where: { userId, OR: [{ id }, { orderNo: id }] } });
        break;
      case 'REGISTRATION':
        row = await tx.registration.findFirst({ where: { userId, OR: [{ id }, { no: id }] } });
        break;
    }
    if (!row) throw new BizException('NOT_FOUND');
    return row.id;
  }
  async create(input: MessageInputDto, req: HttpRequest, lang: string) {
    if (!(await this.settings.get<{ messages: boolean }>('features')).messages)
      throw new BizException('FEATURE_DISABLED');
    await this.rate.submission('message', req.principal!.id);
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const user = await lockAccount(tx, req.principal!.id, {
          active: true,
          sessionId: req.principal!.sessionId,
        });
        if ((await this.consents.pending(user.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        const moderation = await this.settings.get<{ sensitiveWords: string[] }>(
          'moderation.config',
          tx,
        );
        if (
          moderation.sensitiveWords.some((w) =>
            input.subject.toLowerCase().includes(w.toLowerCase()),
          )
        )
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'subject', message: 'Subject contains a blocked word' },
          ]);
        const relatedId = await this.related(tx, input, user.id);
        const row = await tx.message.create({
          data: {
            sourceCode: await acquisitionCode(tx, req),
            ...input,
            id: ulid(),
            userId: user.id,
            relatedId,
            contactName: input.contactName ?? user.realName ?? user.nickname,
            contactPhone:
              input.contactPhone ??
              (user.phone && user.phoneCountryCode ? user.phoneCountryCode + user.phone : null),
            contactEmail: input.contactEmail?.toLowerCase() ?? user.email,
            status: 'PENDING',
            locale: lang,
          },
        });
        const config = await this.settings.get<{ adminNotifyEmails: string[] }>(
          'message.config',
          tx,
        );
        for (const email of config.adminNotifyEmails)
          await this.notifications.send(
            'ADMIN_NEW_MESSAGE',
            'EMAIL',
            email,
            'zh-CN',
            {
              subject: row.subject,
              messageId: row.id,
              content: row.content,
              link: '/messages/' + row.id,
            },
            undefined,
            undefined,
            tx,
          );
        return row;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    return this.view(saved);
  }
  async process(id: string, reply: string | undefined, actor: AuditActor) {
    const found = await this.db.client.message.findUnique({ where: { id } });
    if (!found) throw new BizException('NOT_FOUND');
    const saved = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${found.userId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM messages WHERE id=${found.id} FOR UPDATE`;
        const row = await tx.message.findUniqueOrThrow({ where: { id: found.id } });
        if (reply !== undefined && row.status === 'CLOSED')
          throw new BizException('INVALID_STATE_TRANSITION');
        if (reply !== undefined && !reply.trim()) throw new BizException('VALIDATION_FAILED');
        const next = await tx.message.update({
          where: { id: row.id },
          data:
            reply === undefined
              ? { status: 'CLOSED' }
              : { status: 'REPLIED', reply, repliedAt: new Date(), repliedBy: actor.adminId },
        });
        await this.audit.write(
          {
            ...actor,
            action: reply === undefined ? 'message.close' : 'message.reply',
            resourceType: 'messages',
            resourceId: row.id,
            before: { status: row.status, reply: row.reply },
            after: { status: next.status, reply: next.reply },
          },
          tx,
        );
        if (reply !== undefined) {
          const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
          if (user.status !== 'DELETED')
            await this.notifications.user(
              'MESSAGE_REPLIED',
              user,
              { subject: row.subject, reply, link: '/me/messages/' + row.id },
              tx,
            );
        }
        return next;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    return this.view(saved, true);
  }
}
