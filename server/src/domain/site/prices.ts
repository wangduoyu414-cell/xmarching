import { Injectable } from '@nestjs/common';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { Settings } from './settings';
import { priceView } from '../../common/money';
import { BizException } from '../../common/errors/biz.exception';
export interface FxConfig {
  refreshMinutes: number;
  locked: boolean;
  staleAfterCycles: number;
}
@Injectable()
export class Prices {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly env: Env,
  ) {}
  currencies(tx: Prisma.TransactionClient = this.db.client) {
    return tx.currency.findMany({
      where: { enabled: true, ...(!this.env.fxEnabled && { code: 'CNY' }) },
    });
  }
  requireCurrency(code: string) {
    if (!this.env.fxEnabled && code !== 'CNY') throw new BizException('CURRENCY_NOT_SUPPORTED');
  }
  async forPricing(tx: Prisma.TransactionClient = this.db.client) {
    // Existing quote and order contracts require a 26-character reference. All zeros
    // means no conversion was performed and never points at an external snapshot.
    if (!this.env.fxEnabled)
      return { snapshot: { id: '00000000000000000000000000', rates: {}, asOf: new Date() } };
    return this.snapshot(tx);
  }
  async snapshot(tx: Prisma.TransactionClient = this.db.client) {
    if (!this.env.fxEnabled) throw new BizException('CURRENCY_NOT_SUPPORTED');
    const config = await this.settings.get<FxConfig>('fx.config', tx);
    const snapshot = await tx.exchangeRateSnapshot.findFirst({
      where: config.locked ? { isManual: true } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!snapshot) throw new BizException('UPSTREAM_UNAVAILABLE');
    return { snapshot, config };
  }
  private loadDisplayRates() {
    return Promise.all([this.forPricing(), this.currencies()]);
  }
  displayForRequest() {
    let lookup: ReturnType<Prices['loadDisplayRates']> | undefined;
    return async (base: number, overrides: Record<string, number> | null) => {
      lookup ??= this.loadDisplayRates();
      const [{ snapshot }, currencies] = await lookup;
      return priceView(
        base,
        overrides,
        currencies,
        snapshot.rates as Record<string, string>,
        snapshot.asOf,
      );
    };
  }
  view(base: number, overrides: Record<string, number> | null = null) {
    return this.displayForRequest()(base, overrides);
  }
  async validate(
    base: number | null | undefined,
    overrides: Record<string, number> | null | undefined,
  ) {
    if (base !== null && base !== undefined && (!Number.isSafeInteger(base) || base < 0))
      throw new BizException('VALIDATION_FAILED');
    const currencies = await this.db.client.currency.findMany();
    for (const [code, value] of Object.entries(overrides ?? {})) {
      if (code === 'CNY' || !currencies.some((c) => c.code === code))
        throw new BizException('CURRENCY_NOT_SUPPORTED');
      if (!Number.isSafeInteger(value) || value < 0) throw new BizException('VALIDATION_FAILED');
    }
  }
}
