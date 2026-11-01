import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { Settings, businessDate } from './settings';
import { Prices } from './prices';
import { ratesAreStale } from './fx';
import { DashboardQueryDto } from './dashboard.dto';
import { TranslationStore, TranslatableType, textFields } from '../content/translation-store';
import { translationStatus } from '../content/translation-meta';
export function dashboardRange(q: DashboardQueryDto): Prisma.DateTimeFilter {
  const dateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  for (const s of [q.from, q.to])
    if (s && !dateOnly(s) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s))
      throw new BizException('VALIDATION_FAILED');
  const from = q.from ? new Date(q.from + (dateOnly(q.from) ? 'T00:00:00+08:00' : '')) : undefined;
  const to = q.to
    ? new Date(
        new Date(q.to + (dateOnly(q.to) ? 'T00:00:00+08:00' : '')).getTime() +
          (dateOnly(q.to) ? 86400000 : 0),
      )
    : undefined;
  if (
    (from && !Number.isFinite(+from)) ||
    (to && !Number.isFinite(+to)) ||
    (from && to && (dateOnly(q.to!) ? from >= to : from > to))
  )
    throw new BizException('VALIDATION_FAILED');
  return {
    ...(from ? { gte: from } : {}),
    ...(to ? (dateOnly(q.to!) ? { lt: to } : { lte: to }) : {}),
  };
}
// Only content exposed in P1 contributes; unpublished drafts and disabled dictionaries do not.
const PUBLISHED_TYPES: TranslatableType[] = [
  'ARTICLE',
  'ARTICLE_CATEGORY',
  'PAGE',
  'SEASON',
  'EVENT',
  'BANNER',
  'PARTNER',
  'ABOUT_STAT',
  'BASE',
  'LEADER',
  'EXPERT',
  'EXPERT_SPECIALTY',
  'MEMBERSHIP_LEVEL',
  'PRODUCT_CATEGORY',
  'PRODUCT',
  'CUSTOMER_SERVICE',
  'CURRENCY',
  'COUNTRY',
];
@Injectable()
export class Dashboard {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly prices: Prices,
    private readonly store: TranslationStore,
  ) {}
  async translations() {
    const locales = await this.db.client.locale.findMany({
      where: { enabled: true },
      orderBy: [{ sort: 'asc' }, { code: 'asc' }],
    });
    const counts = new Map(
      locales.map((l) => [l.code, { locale: l.code, missing: 0, outdated: 0 }]),
    );
    const now = new Date();
    for (const type of PUBLISHED_TYPES) {
      const def = this.store.definition(type);
      for await (const row of this.store.scan(type)) {
        if ('enabled' in row && !row.enabled) continue;
        if (
          'status' in row &&
          ![
            'PUBLISHED',
            ...(type === 'EVENT' ? ['ARCHIVED'] : []),
            ...(type === 'PRODUCT' ? ['ON_SALE'] : []),
          ].includes(String(row.status))
        )
          continue;
        if (type === 'ARTICLE' && (!(row.publishedAt instanceof Date) || row.publishedAt > now))
          continue;
        let content = row;
        if (type === 'PAGE') {
          if (!row.currentVersion) continue;
          const snapshot = await this.db.client.pageVersion.findFirst({
            where: {
              pageKey: String(row.key),
              versionNo: Number(row.currentVersion),
              publishedAt: { lte: now },
            },
          });
          if (!snapshot) continue;
          content = {
            ...row,
            title: snapshot.title,
            content: snapshot.content,
            translationMeta: snapshot.translationMeta,
          };
        }
        const fields = textFields(content, def);
        // Banner text is optional, but populated source fields still need translations.
        const required = fields.filter(
          (f) =>
            def.required.includes(f.pattern) ||
            (def.required.length === 0 && Object.values(f.value).some((v) => v.trim())),
        );
        if (!required.length) continue;
        const statuses = translationStatus(
          required.map((f) => f.value),
          content.translationMeta,
          locales,
        );
        for (const [locale, status] of Object.entries(statuses)) {
          const item = counts.get(locale)!;
          if (status === 'MISSING') item.missing++;
          else if (status === 'OUTDATED') item.outdated++;
        }
      }
    }
    return [...counts.values()];
  }
  async view(q: DashboardQueryDto) {
    const range = dashboardRange(q),
      start = new Date(businessDate() + 'T00:00:00+08:00'),
      end = new Date(start.getTime() + 86400000);
    const [total, newInRange, pending, approved, sentToday, sms, fx, translations] =
      await Promise.all([
        this.db.client.user.count(),
        this.db.client.user.count({ where: { createdAt: range } }),
        this.db.client.membership.count({ where: { status: 'PENDING' } }),
        this.db.client.membership.count({ where: { status: 'APPROVED' } }),
        this.db.client.notificationDelivery.count({
          where: { channel: 'SMS', status: 'SENT', sentAt: { gte: start, lt: end } },
        }),
        this.settings.get<{ globalDaily: number }>('sms.limits'),
        this.prices.snapshot(),
        this.translations(),
      ]);
    return {
      users: { total, newInRange },
      memberships: { pending, approved },
      registrations: { submitted: 0, awaitingPayment: 0, confirmedInRange: 0 },
      orders: { pendingConfirm: 0, awaitingPayment: 0, paidInRange: 0 },
      revenue: { ordersNetBase: 0, registrationsNetBase: 0 },
      messages: { pending: 0 },
      votes: { validToday: 0, flaggedPending: 0 },
      sms: { sentToday, dailyCap: sms.globalDaily },
      fx: {
        updatedAt: fx.snapshot.asOf,
        stale: ratesAreStale(fx.snapshot.asOf, fx.config),
        locked: fx.config.locked,
      },
      translations,
    };
  }
}
