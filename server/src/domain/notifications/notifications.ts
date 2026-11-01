import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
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
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) =>
    html ? escapeHtml(params[key] ?? '') : (params[key] ?? ''),
  );
}
@Injectable()
export class Notifications {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly settings: Settings,
  ) {}
  async send(
    key: string,
    channel: Channel,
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
    }>('notification.config');
    if (!cfg.channels[key]?.includes(channel)) return;
    const locales = await this.db.client.locale.findMany();
    if (channel === 'SMS')
      locale =
        cfg.smsLocaleByCallingCode[callingCode ?? ''] ?? cfg.smsLocaleByCallingCode['*'] ?? 'en';
    const candidates = await this.db.client.notificationTemplate.findMany({
      where: { key, channel, enabled: true },
    });
    const template = localeChain(locales, locale)
      .map((l) => candidates.find((t) => t.locale === l))
      .find(Boolean);
    if (!template) {
      logger.warn({ key, channel, locale }, 'Notification template unavailable');
      return;
    }
    let html: string | undefined;
    if (channel === 'EMAIL') {
      const basic = await this.settings.get<{ name: unknown; logoFileId: string | null }>(
        'site.basic',
      );
      const contact = await this.settings.get<{ email: string; phone: string; address: unknown }>(
        'site.contact',
      );
      const icp = await this.settings.get<{ icpNumber: string; policeNumber: string }>('site.icp');
      const name = resolveText(basic.name, template.locale, locales).value;
      html = `<html lang="${escapeHtml(template.locale)}"><body><header>${escapeHtml(name)}</header><main>${renderTemplate(template.body, params, true)}</main><footer>${escapeHtml(contact.email)} · ${escapeHtml(contact.phone)}<br>${escapeHtml(resolveText(contact.address, template.locale, locales).value)}<br>${escapeHtml(icp.icpNumber)} ${escapeHtml(icp.policeNumber)}</footer></body></html>`;
    }
    const notification = {
      key,
      channel,
      to,
      locale: template.locale,
      userId,
      params,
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
  async adminAlert(message: string) {
    const settings = await this.db.client.siteSetting.findMany();
    const emails = new Set(
      settings.flatMap((s) => {
        const value = s.value as { adminNotifyEmails?: unknown };
        return Array.isArray(value?.adminNotifyEmails)
          ? value.adminNotifyEmails.filter((v): v is string => typeof v === 'string')
          : [];
      }),
    );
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
