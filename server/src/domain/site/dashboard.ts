import { businessRange } from '../../common/date-range';
import { Revenue } from '../orders/revenue';
import { RevenueQueryDto } from '../orders/revenue.dto';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { Settings, businessDate } from './settings';
import { Prices } from './prices';
import { ratesAreStale } from './fx';
import { DashboardQueryDto } from './dashboard.dto';
import { TranslationStore, TranslatableType, textFields } from '../content/translation-store';
import { translationStatus } from '../content/translation-meta';
export { businessRange as dashboardRange } from '../../common/date-range';
// Unpublished drafts and disabled dictionaries do not contribute.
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
  'TEAM',
  'WORK',
  'VOTE_CAMPAIGN',
];
@Injectable()
export class Dashboard {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly prices: Prices,
    private readonly store: TranslationStore,
    private readonly revenue: Revenue,
    private readonly env: Env,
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
    const range = businessRange(q),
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
        this.env.fxEnabled ? this.prices.snapshot() : null,
        this.translations(),
      ]);
    const [
      submitted,
      registrationAwaiting,
      confirmed,
      pendingOrders,
      orderAwaiting,
      orderRevenue,
      registrationRevenue,
      pendingMessages,
    ] = await Promise.all([
      this.db.client.registration.count({ where: { status: 'SUBMITTED' } }),
      this.db.client.registration.count({ where: { status: 'AWAITING_PAYMENT' } }),
      this.db.client.registration.count({
        where: {
          status: 'CONFIRMED',
          OR: [
            { paidAt: { not: null, ...range } },
            { paidAt: null, approvedAt: { not: null, ...range } },
          ],
        },
      }),
      this.db.client.order.count({ where: { status: 'PENDING_CONFIRM' } }),
      this.db.client.order.count({ where: { status: 'AWAITING_PAYMENT' } }),
      this.revenue.totals(Object.assign(new RevenueQueryDto(), q, { source: 'ORDER' })),
      this.revenue.totals(Object.assign(new RevenueQueryDto(), q, { source: 'REGISTRATION' })),
      this.db.client.message.count({ where: { status: 'PENDING' } }),
    ]);
    const [validToday, flaggedPending] = await Promise.all([
      this.db.client.voteRecord.count({
        where: { status: 'VALID', voteDate: new Date(businessDate() + 'T00:00:00Z') },
      }),
      this.db.client.voteRecord.count({ where: { status: 'FLAGGED' } }),
    ]);
    return {
      users: { total, newInRange },
      memberships: { pending, approved },
      registrations: {
        submitted,
        awaitingPayment: registrationAwaiting,
        confirmedInRange: confirmed,
      },
      orders: {
        pendingConfirm: pendingOrders,
        awaitingPayment: orderAwaiting,
        paidInRange: orderRevenue.summary.paidCount,
      },
      revenue: {
        ordersNetBase: orderRevenue.summary.netBase,
        registrationsNetBase: registrationRevenue.summary.netBase,
      },
      messages: { pending: pendingMessages },
      votes: { validToday, flaggedPending },
      sms: { sentToday, dailyCap: sms.globalDaily },
      fx: fx
        ? {
            updatedAt: fx.snapshot.asOf,
            stale: ratesAreStale(
              fx.snapshot.asOf,
              fx.config,
              new Date(),
              this.env.get('FX_PROVIDER'),
            ),
            locked: fx.config.locked,
          }
        : undefined,
      translations,
    };
  }
}
