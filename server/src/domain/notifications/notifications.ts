import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { RedisStore } from '../../infra/redis';
import { Db } from '../../infra/prisma';
import { Providers } from '../../infra/providers';
import { NotificationTemplate } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Jobs } from '../../jobs/jobs';
import { Settings } from '../site/settings';
import { localeChain, resolveText } from '../../common/i18n';
import { logger } from '../../common/logging';
import { Prisma, User } from '../../generated/prisma/client';
import { Channel } from '../auth/user.dto';
const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function renderTemplate(template: string, params: Record<string, string>, html = false) {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) => {
    const value = Object.hasOwn(params, key) && typeof params[key] === 'string' ? params[key] : '';
    return html ? escapeHtml(value) : value;
  });
}
@Injectable()
export class Notifications {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly settings: Settings,
    private readonly providers: Providers,
    private readonly redis: RedisStore,
  ) {}
  async send(
    key: string,
    channel: Channel | 'INBOX',
    to: string,
    locale: string,
    params: Record<string, string> = {},
    userId?: string,
    callingCode?: string,
    tx?: Prisma.TransactionClient,
  ) {
    const cfg = await this.settings.get<{
      channels: Record<string, string[]>;
      smsLocaleByCallingCode: Record<string, string>;
    }>('notification.config', tx);
    if (!cfg.channels[key]?.includes(channel)) return;
    const client = tx ?? this.db.client;
    const locales = await client.locale.findMany();
    if (channel === 'SMS')
      locale =
        cfg.smsLocaleByCallingCode[callingCode ?? ''] ?? cfg.smsLocaleByCallingCode['*'] ?? 'en';
    const candidates = await client.notificationTemplate.findMany({
      where: { key, channel, enabled: true },
    });
    const template = localeChain(locales, locale)
      .map((l) => candidates.find((t) => t.locale === l))
      .find(Boolean);
    if (!template) {
      logger.warn({ key, channel, locale }, 'Notification template unavailable');
      return;
    }
    return this.deliverTemplate(template, to, params, userId, tx);
  }
  async deliverTemplate(
    template: NotificationTemplate,
    to: string,
    params: Record<string, string> = {},
    userId?: string,
    tx?: Prisma.TransactionClient,
  ) {
    if (template.channel === 'INBOX' || template.channel === 'WECHAT_SUBSCRIBE') {
      if (!userId) throw new BizException('VALIDATION_FAILED');
      await (tx ?? this.db.client).notification.create({
        data: {
          id: ulid(),
          userId,
          key: template.key,
          title: renderTemplate(template.subject ?? template.key, params).slice(0, 200),
          body:
            template.channel === 'WECHAT_SUBSCRIBE'
              ? '服务号订阅通知测试；仍须真实授权与订阅额度。'
              : renderTemplate(template.body, params),
          link: params.link?.startsWith('/') && !params.link.startsWith('//') ? params.link : null,
        },
      });
      return { jobId: null };
    }
    const channel = template.channel,
      key = template.key;
    const client = tx ?? this.db.client;
    const locales = await client.locale.findMany();
    let html: string | undefined;
    if (channel === 'EMAIL') {
      const basic = await this.settings.get<{ name: unknown; logoFileId: string | null }>(
        'site.basic',
        tx,
      );
      const contact = await this.settings.get<{ email: string; phone: string; address: unknown }>(
        'site.contact',
        tx,
      );
      const icp = await this.settings.get<{ icpNumber: string; policeNumber: string }>(
        'site.icp',
        tx,
      );
      const name = resolveText(basic.name, template.locale, locales).value;
      const logo = basic.logoFileId
        ? await client.file.findFirst({
            where: {
              id: basic.logoFileId,
              status: 'READY',
              bucket: 'PUBLIC',
              mime: { startsWith: 'image/' },
            },
          })
        : null;
      const image = logo
        ? `<img src="${escapeHtml(this.providers.storage.publicUrl(logo.objectKey))}" alt="${escapeHtml(name)}" width="160">`
        : '';
      html = `<html lang="${escapeHtml(template.locale)}"><body><header>${image}<strong>${escapeHtml(name)}</strong></header><main>${renderTemplate(template.body, params, true)}</main><footer>${escapeHtml(contact.email)} · ${escapeHtml(contact.phone)}<br>${escapeHtml(resolveText(contact.address, template.locale, locales).value)}<br>${escapeHtml(icp.icpNumber)} ${escapeHtml(icp.policeNumber)}</footer></body></html>`;
    }
    const notification = {
      key,
      channel,
      to,
      locale: template.locale,
      userId,
      params,
      providerTemplateCode: template.providerTemplateCode ?? undefined,
      subject: renderTemplate(template.subject ?? key, params),
      html,
      text: renderTemplate(template.body, params),
    };
    return tx ? this.jobs.prepare(notification, tx) : this.jobs.notify(notification);
  }
  async user(
    key: string,
    user: User,
    params: Record<string, string> = {},
    tx?: Prisma.TransactionClient,
  ) {
    try {
      await this.send(key, 'INBOX', user.id, user.locale, params, user.id, undefined, tx);
      if (user.verifiedEmailKey)
        await this.send(
          key,
          'EMAIL',
          user.verifiedEmailKey,
          user.locale,
          params,
          user.id,
          undefined,
          tx,
        );
      if (user.verifiedPhoneKey)
        await this.send(
          key,
          'SMS',
          user.verifiedPhoneKey,
          user.locale,
          params,
          user.id,
          user.phoneCountryCode ?? undefined,
          tx,
        );
    } catch (error) {
      if (tx) throw error;
      logger.error({ key, userId: user.id }, 'Notification enqueue failed');
    }
  }
  async alertOnce(key: string, seconds: number, message: string) {
    const owner = ulid();
    if (!(await this.redis.client.set(key, owner, 'EX', seconds, 'NX'))) return;
    try {
      await this.adminAlert(message, true);
    } catch (error) {
      await this.redis.client.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
        1,
        key,
        owner,
      );
      throw error;
    }
  }
  async adminAlert(message: string, strict = false) {
    const settings = await this.db.client.siteSetting.findMany();
    const emails = new Set(
      settings.flatMap((s) => {
        const value = s.value as { adminNotifyEmails?: unknown };
        return Array.isArray(value?.adminNotifyEmails)
          ? value.adminNotifyEmails.filter((v): v is string => typeof v === 'string')
          : [];
      }),
    );
    if (strict) {
      // Persist the whole alert atomically. Queue recovery is independent of durability,
      // so a Redis enqueue failure cannot produce duplicate recipient deliveries.
      await this.db.client.$transaction(
        async (tx) => {
          for (const email of emails) {
            const prepared = await this.send(
              'ADMIN_ALERT',
              'EMAIL',
              email,
              'zh-CN',
              { message },
              undefined,
              undefined,
              tx,
            );
            if (!prepared) throw new Error('Admin alert could not be prepared');
          }
        },
        { timeout: 30000 },
      );
      return;
    }
    for (const email of emails) {
      try {
        await this.send('ADMIN_ALERT', 'EMAIL', email, 'zh-CN', { message });
      } catch {
        logger.error({ key: 'ADMIN_ALERT' }, 'Notification enqueue failed');
      }
    }
  }
  async original(key: string, user: User, channel: Channel) {
    const to = channel === 'SMS' ? user.verifiedPhoneKey : user.verifiedEmailKey;
    if (!to) return;
    try {
      await this.send(
        key,
        channel,
        to,
        user.locale,
        {},
        user.id,
        user.phoneCountryCode ?? undefined,
      );
    } catch {
      logger.error({ key, userId: user.id }, 'Notification enqueue failed');
    }
  }
}
