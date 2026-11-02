import { Injectable } from '@nestjs/common';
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
  ) {}
  async snapshot(tx: Prisma.TransactionClient = this.db.client) {
    const config = await this.settings.get<FxConfig>('fx.config', tx);
    const snapshot = await tx.exchangeRateSnapshot.findFirst({
      where: config.locked ? { isManual: true } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!snapshot) throw new BizException('UPSTREAM_UNAVAILABLE');
    return { snapshot, config };
  }
  async view(base: number, overrides: Record<string, number> | null = null) {
    const [{ snapshot }, currencies] = await Promise.all([
      this.snapshot(),
      this.db.client.currency.findMany({ where: { enabled: true } }),
    ]);
    return priceView(
      base,
      overrides,
      currencies,
      snapshot.rates as Record<string, string>,
      snapshot.asOf,
    );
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
