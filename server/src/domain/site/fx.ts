import { DAILY_FX_MINUTES } from '../../infra/frankfurter';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import Decimal from 'decimal.js';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { Providers } from '../../infra/providers';
import { RedisStore } from '../../infra/redis';
import { Jobs } from '../../jobs/jobs';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult, parseSort } from '../../common/pagination';
import { logger } from '../../common/logging';
import { Notifications } from '../notifications/notifications';
import { Prices, FxConfig } from './prices';
import { Settings } from './settings';
export function fxRefreshMinutes(config: FxConfig, provider = 'MOCK') {
  return Math.max(config.refreshMinutes, provider === 'FRANKFURTER' ? DAILY_FX_MINUTES : 1);
}
export function ratesAreStale(asOf: Date, config: FxConfig, now = new Date(), provider = 'MOCK') {
  return (
    !config.locked &&
    now.getTime() - asOf.getTime() >
      fxRefreshMinutes(config, provider) * config.staleAfterCycles * 60000
  );
}
@Injectable()
export class ExchangeRates implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly prices: Prices,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly audit: Audit,
    private readonly redis: RedisStore,
    private readonly notifications: Notifications,
  ) {
    jobs.register('fx.refresh', async () => {
      if (this.enabled) return this.refresh(false);
      return { skipped: true };
    });
  }
  get enabled() {
    return this.env.fxEnabled;
  }
  private requireEnabled() {
    if (!this.enabled) throw new BizException('NOT_FOUND');
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.reschedule();
  }
  async reschedule() {
    if (!this.enabled) return this.jobs.unschedule('fx.refresh');
    const config = await this.settings.get<FxConfig>('fx.config');
    await this.jobs.schedule(
      'fx.refresh',
      fxRefreshMinutes(config, this.env.get('FX_PROVIDER')) * 60000,
    );
  }
  private async staleAlert() {
    try {
      await this.notifications.alertOnce('fx-stale-alert', 600, 'Exchange rates are stale');
      logger.error({ service: 'fx' }, 'Exchange rates are stale');
    } catch {
      // Alert delivery must not hide the last usable rates or replace a provider error.
      logger.error({ service: 'fx' }, 'Exchange rate alert delivery failed');
    }
  }
  async clockKey() {
    this.requireEnabled();
    const { snapshot, config } = await this.prices.snapshot();
    return (
      snapshot.id +
      ':' +
      snapshot.asOf.toISOString() +
      ':' +
      ratesAreStale(snapshot.asOf, config, new Date(), this.env.get('FX_PROVIDER'))
    );
  }
  async current(admin = false) {
    this.requireEnabled();
    const [{ snapshot, config }, currencies] = await Promise.all([
      this.prices.snapshot(),
      this.db.client.currency.findMany({ where: { enabled: true } }),
    ]);
    const stale = ratesAreStale(snapshot.asOf, config, new Date(), this.env.get('FX_PROVIDER')),
      rates = snapshot.rates as Record<string, string>;
    if (stale) await this.staleAlert();
    const view = {
      base: 'CNY' as const,
      rates: Object.fromEntries(
        currencies
          .filter((c) => c.code !== 'CNY' && rates[c.code])
          .map((c) => [c.code, rates[c.code]]),
      ),
      rounding: Object.fromEntries(currencies.map((c) => [c.code, c.roundingUnit])),
      exponents: Object.fromEntries(currencies.map((c) => [c.code, c.exponent])),
      updatedAt: snapshot.asOf,
      stale,
    };
    return admin
      ? { ...view, snapshotId: snapshot.id, source: snapshot.source, isManual: snapshot.isManual }
      : view;
  }
  async list(q: PaginationDto) {
    this.requireEnabled();
    const [rows, total] = await Promise.all([
      this.db.client.exchangeRateSnapshot.findMany({
        orderBy: parseSort(q.sort, ['createdAt', 'asOf'], '-createdAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.exchangeRateSnapshot.count(),
    ]);
    return pageResult(rows, total, q);
  }
  async validate(raw: Record<string, string>, tx: Prisma.TransactionClient) {
    const currencies = await tx.currency.findMany(),
      rates: Record<string, string> = {};
    for (const [code, value] of Object.entries(raw)) {
      if (code === 'CNY' || !currencies.some((c) => c.code === code))
        throw new BizException('CURRENCY_NOT_SUPPORTED');
      if (typeof value !== 'string' || value.length > 64 || !/^\d+(?:\.\d+)?$/.test(value))
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'rates.' + code, message: 'A positive decimal string is required' },
        ]);
      const rate = new Decimal(value);
      if (!rate.isFinite() || !rate.isPositive() || rate.isZero())
        throw new BizException('VALIDATION_FAILED');
      const rounded = rate.toSignificantDigits(8, Decimal.ROUND_HALF_UP);
      const currency = currencies.find((c) => c.code === code)!;
      // Every persisted base price is a signed INT in CNY minor units. Reject
      // rates that cannot represent even that supported range as safe JSON integers.
      const upper = rounded
        .mul(2147483647)
        .div(100)
        .mul(new Decimal(10).pow(currency.exponent))
        .plus(currency.roundingUnit);
      if (!upper.isFinite() || upper.gt(Number.MAX_SAFE_INTEGER))
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'rates.' + code, message: 'Rate exceeds the supported monetary range' },
        ]);
      rates[code] = rounded.toFixed();
    }
    for (const c of currencies.filter((c) => c.enabled && c.code !== 'CNY'))
      if (!rates[c.code])
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'rates.' + c.code, message: 'Rate required for every enabled currency' },
        ]);
    return rates;
  }
  private async lock(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES ('fx-write',0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
  }
  private async changed() {
    await this.jobs.revalidate(['fx', 'events', 'products', 'articles']);
    await this.redis.client.del('fx-stale-alert');
  }
  async manual(raw: Record<string, string>, actor: AuditActor) {
    this.requireEnabled();
    const row = await this.db.client.$transaction(
      async (tx) => {
        await this.lock(tx);
        const rates = await this.validate(raw, tx);
        const saved = await tx.exchangeRateSnapshot.create({
          data: {
            id: ulid(),
            base: 'CNY',
            rates,
            source: 'MANUAL',
            asOf: new Date(),
            isManual: true,
            createdBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'fx.manual',
            resourceType: 'exchange_rate_snapshots',
            resourceId: saved.id,
            after: saved,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changed();
    return row;
  }
  async refresh(force = true, actor?: AuditActor) {
    this.requireEnabled();
    let wrote = false;
    try {
      const row = await this.db.client.$transaction(
        async (tx) => {
          await this.lock(tx);
          const config = (await tx.siteSetting.findUniqueOrThrow({ where: { key: 'fx.config' } }))
            .value as unknown as FxConfig;
          const latest = await tx.exchangeRateSnapshot.findFirst({
            where: config.locked ? { isManual: true } : {},
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          });
          if (config.locked) {
            if (!latest) throw new BizException('UPSTREAM_UNAVAILABLE');
            if (actor)
              await this.audit.write(
                {
                  ...actor,
                  action: 'fx.refresh',
                  resourceType: 'exchange_rate_snapshots',
                  resourceId: latest.id,
                  after: { locked: true, skipped: true },
                },
                tx,
              );
            return latest;
          }
          if (
            !force &&
            latest &&
            (latest.isManual || latest.source === this.env.get('FX_PROVIDER')) &&
            Date.now() - latest.createdAt.getTime() <
              fxRefreshMinutes(config, this.env.get('FX_PROVIDER')) * 60000
          )
            return latest;
          const currencies = await tx.currency.findMany({
            where: { enabled: true, code: { not: 'CNY' } },
          });
          let timer: ReturnType<typeof setTimeout> | undefined;
          const fetched = await Promise.race([
            this.providers.fx.fetchRates({ base: 'CNY', symbols: currencies.map((c) => c.code) }),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('FX timeout')), 20000);
            }),
          ]).finally(() => clearTimeout(timer));
          if (
            !(fetched.asOf instanceof Date) ||
            !Number.isFinite(fetched.asOf.getTime()) ||
            fetched.asOf.getTime() > Date.now() + 60000
          )
            throw new Error('Invalid FX timestamp');
          const rates = await this.validate(fetched.rates, tx);
          const saved = await tx.exchangeRateSnapshot.create({
            data: {
              id: ulid(),
              base: 'CNY',
              rates,
              source: this.env.get('FX_PROVIDER'),
              asOf: fetched.asOf,
              isManual: false,
              createdBy: actor?.adminId,
            },
          });
          await this.audit.write(
            {
              adminId: actor?.adminId ?? null,
              ip: actor?.ip ?? '',
              ua: actor?.ua ?? 'job:fx.refresh',
              action: 'fx.refresh',
              resourceType: 'exchange_rate_snapshots',
              resourceId: saved.id,
              after: saved,
            },
            tx,
          );
          wrote = true;
          return saved;
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000 },
      );
      if (wrote) await this.changed();
      return row;
    } catch (error) {
      if (error instanceof BizException && error.code === 'UPSTREAM_UNAVAILABLE') throw error;
      logger.error({ service: 'fx' }, 'Exchange rate refresh failed');
      try {
        const { snapshot, config } = await this.prices.snapshot();
        if (ratesAreStale(snapshot.asOf, config, new Date(), this.env.get('FX_PROVIDER')))
          await this.staleAlert();
      } catch {
        await this.staleAlert();
      }
      throw new BizException('UPSTREAM_UNAVAILABLE');
    }
  }
  async cleanup() {
    if (!this.enabled) return { removed: 0 };
    const config = await this.settings.get<{ fxSnapshotDays: number }>('retention.config');
    return this.db.client.$transaction(
      async (tx) => {
        await this.lock(tx);
        const latest = await tx.exchangeRateSnapshot.findFirst({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const manual = await tx.exchangeRateSnapshot.findFirst({
          where: { isManual: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const retained = [latest?.id, manual?.id].filter((id): id is string => !!id);
        const cutoff = new Date(Date.now() - config.fxSnapshotDays * 86400000);
        // Exclude referenced rows before LIMIT: a protected oldest batch must not
        // starve later unreferenced snapshots forever.
        const candidates = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT s.id FROM exchange_rate_snapshots s
        WHERE s.created_at < ${cutoff}
        ${retained.length ? Prisma.sql`AND s.id NOT IN (${Prisma.join(retained)})` : Prisma.empty}
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.rate_snapshot_id=s.id)
        AND NOT EXISTS (SELECT 1 FROM registrations r WHERE JSON_UNQUOTE(JSON_EXTRACT(r.quote,'$.rateSnapshotId'))=s.id)
        ORDER BY s.created_at,s.id LIMIT 500 FOR UPDATE
      `);
        const result = await tx.exchangeRateSnapshot.deleteMany({
          where: { id: { in: candidates.map((r) => r.id) } },
        });
        return { removed: result.count };
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
  }
}
