import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Prisma, NewsletterSubscriber } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { sha256, token } from '../../common/crypto';
import { RateLimit } from '../../common/redis-tools';
import { pageResult } from '../../common/pagination';
import { exportTime, workbook } from '../../common/exports';
import { Settings } from '../site/settings';
import { Notifications } from '../notifications/notifications';
import { NewsletterInputDto, SubscriberQueryDto } from './newsletter.dto';
@Injectable()
export class Newsletter {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly settings: Settings,
    private readonly notifications: Notifications,
    private readonly rate: RateLimit,
  ) {}
  view(row: NewsletterSubscriber) {
    return {
      id: row.id,
      email: row.email,
      locale: row.locale,
      status: row.status,
      source: row.source,
      createdAt: row.createdAt,
      confirmedAt: row.confirmedAt,
      unsubscribedAt: row.unsubscribedAt,
    };
  }
  async subscribe(input: NewsletterInputDto, req: HttpRequest) {
    if (!(await this.settings.get<{ newsletter: boolean }>('features')).newsletter)
      throw new BizException('FEATURE_DISABLED');
    if (
      (await this.settings.get<{ newsletter: boolean }>('captcha.scenes')).newsletter &&
      !(await this.providers.captcha.verify({
        ticket: input.captchaTicket,
        ip: req.ip ?? '',
        scene: 'newsletter',
      }))
    )
      throw new BizException('CAPTCHA_FAILED');
    await this.rate.submission('newsletter', req.principal?.id ?? 'ip:' + (req.ip ?? ''));
    const email = input.email.trim().normalize('NFC').toLowerCase();
    if (!(await this.db.client.locale.findFirst({ where: { code: input.locale, enabled: true } })))
      throw new BizException('VALIDATION_FAILED');
    const saved = await this.db.client.$transaction(
      async (tx) => {
        // Unique upsert obtains the email row lock even when two first subscriptions race.
        const row = await tx.newsletterSubscriber.upsert({
          where: { email },
          create: {
            id: ulid(),
            email,
            locale: input.locale,
            status: 'PENDING',
            unsubscribeToken: randomBytes(16).toString('hex'),
            source: input.source,
          },
          update: { email },
        });
        if (row.status === 'ACTIVE') return row;
        const proof = token(),
          hash = sha256(proof);
        // An orphan cache entry cannot confirm without a matching committed database hash.
        await this.redis.client.set('newsletter:confirm:' + hash, row.id, 'EX', 86400);
        const user = req.principal
          ? await tx.user.findUnique({
              where: { id: req.principal.id },
              select: { id: true, verifiedEmailKey: true },
            })
          : null;
        const next = await tx.newsletterSubscriber.update({
          where: { id: row.id },
          data: {
            locale: input.locale,
            status: 'PENDING',
            confirmTokenHash: hash,
            source: input.source ?? row.source,
            userId: user?.verifiedEmailKey === email ? user.id : null,
            unsubscribedAt: null,
            confirmedAt: null,
          },
        });
        const base = this.env.get('WEB_ORIGIN') + '/' + input.locale.toLowerCase();
        await this.notifications.send(
          'NEWSLETTER_CONFIRM',
          'EMAIL',
          email,
          input.locale,
          {
            confirmUrl: base + '/newsletter/confirm?token=' + proof,
            unsubscribeUrl: base + '/newsletter/unsubscribe?token=' + row.unsubscribeToken,
          },
          undefined,
          undefined,
          tx,
        );
        return next;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    return { status: saved.status as 'ACTIVE' | 'PENDING' };
  }
  async confirm(proof: string) {
    const hash = sha256(proof),
      id = await this.redis.client.get('newsletter:confirm:' + hash);
    if (!id)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'token', message: 'Confirmation link expired or invalid' },
      ]);
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM newsletter_subscribers WHERE id=${id} FOR UPDATE`;
        const row = await tx.newsletterSubscriber.findUnique({ where: { id } });
        if (!row || row.confirmTokenHash !== hash || row.status !== 'PENDING')
          throw new BizException('VALIDATION_FAILED');
        await tx.newsletterSubscriber.update({
          where: { id },
          data: {
            status: 'ACTIVE',
            confirmTokenHash: null,
            confirmedAt: new Date(),
            unsubscribedAt: null,
          },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    // Hash clearing commits single use. Expiry removes cache data without a second failure point.
    return { status: 'ACTIVE' as const };
  }
  async unsubscribe(proof: string) {
    const row = await this.db.client.newsletterSubscriber.findUnique({
      where: { unsubscribeToken: proof },
    });
    if (!row) throw new BizException('VALIDATION_FAILED');
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM newsletter_subscribers WHERE id=${row.id} FOR UPDATE`;
        const latest = await tx.newsletterSubscriber.findUniqueOrThrow({ where: { id: row.id } });
        if (latest.status !== 'UNSUBSCRIBED')
          await tx.newsletterSubscriber.update({
            where: { id: row.id },
            data: { status: 'UNSUBSCRIBED', confirmTokenHash: null, unsubscribedAt: new Date() },
          });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return { status: 'UNSUBSCRIBED' as const };
  }
  filter(q: SubscriberQueryDto): Prisma.NewsletterSubscriberWhereInput {
    return { status: q.status, locale: q.locale, ...(q.q ? { email: { contains: q.q } } : {}) };
  }
  async list(q: SubscriberQueryDto) {
    const where = this.filter(q),
      [rows, total] = await Promise.all([
        this.db.client.newsletterSubscriber.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        this.db.client.newsletterSubscriber.count({ where }),
      ]);
    return pageResult(
      rows.map((r) => this.view(r)),
      total,
      q,
    );
  }
  async export(q: SubscriberQueryDto, lang: string) {
    const rows = await this.db.client.newsletterSubscriber.findMany({
      where: this.filter(q),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50001,
    });
    if (rows.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    return {
      buffer: await workbook(
        lang === 'en'
          ? ['Email', 'Language', 'Status', 'Source', 'Subscribed', 'Confirmed']
          : ['邮箱', '语言', '状态', '来源', '订阅时间', '确认时间'],
        rows.map((r) => [
          r.email,
          r.locale,
          r.status,
          r.source,
          exportTime(r.createdAt),
          exportTime(r.confirmedAt),
        ]),
      ),
      count: rows.length,
    };
  }
}
