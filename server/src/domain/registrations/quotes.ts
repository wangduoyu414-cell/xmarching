import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { Db } from '../../infra/prisma';
import { Event, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { priceView } from '../../common/money';
import { Prices } from '../site/prices';
import { Settings } from '../site/settings';
import { registrationStatus } from '../events/event-state';
import { EventDivisionDto } from '../events/event.dto';
import { RegistrationQuoteDto, RegistrationQuoteInputDto } from './registration.dto';
export function checkedAmount(amount: Decimal | number) {
  const n = new Decimal(amount).toNumber();
  if (!Number.isSafeInteger(n) || n < 0 || n > 2147483647)
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'amount', message: 'Amount exceeds supported range' },
    ]);
  return n;
}
@Injectable()
export class RegistrationQuotes {
  constructor(
    private readonly db: Db,
    private readonly prices: Prices,
    private readonly settings: Settings,
  ) {}
  async requireFeature(tx: Prisma.TransactionClient = this.db.client) {
    if (
      !(await this.settings.get<{ eventOnlineRegistration: boolean }>('features', tx))
        .eventOnlineRegistration
    )
      throw new BizException('FEATURE_DISABLED');
  }
  async requireOpen(
    event: Event,
    tx: Prisma.TransactionClient = this.db.client,
    excludeId?: string,
  ) {
    await this.requireFeature(tx);
    if (event.status !== 'PUBLISHED' || event.deletedAt) throw new BizException('NOT_FOUND');
    if (event.registrationMode !== 'ONLINE')
      throw new BizException('REGISTRATION_CLOSED', 422, { reason: 'CONTACT_ONLY' });
    const { quotaCountsSubmitted } = await this.settings.get<{ quotaCountsSubmitted: boolean }>(
      'registration.config',
      tx,
    );
    const occupied = await tx.registration.count({
      where: {
        targetType: 'EVENT',
        targetId: event.id,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        status: {
          in: quotaCountsSubmitted
            ? ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED']
            : ['AWAITING_PAYMENT', 'CONFIRMED'],
        },
      },
    });
    this.requireWindow(event, occupied);
    return occupied;
  }
  requireWindow(event: Event, occupied: number, now = new Date()) {
    const status = registrationStatus(event, occupied, now);
    if (status === 'FULL') throw new BizException('REGISTRATION_FULL');
    if (status !== 'OPEN') throw new BizException('REGISTRATION_CLOSED', 422, { reason: status });
  }
  async quote(input: RegistrationQuoteInputDto, userId: string) {
    if (!input.registrationNo) await this.requireFeature();
    const entry = input.registrationNo
      ? await this.db.client.registration.findFirst({
          where: { no: input.registrationNo, userId, targetType: 'EVENT', targetId: input.eventId },
          select: { id: true, status: true },
        })
      : null;
    if (input.registrationNo && !entry) throw new BizException('NOT_FOUND');
    if (entry && !['SUBMITTED', 'REJECTED'].includes(entry.status))
      throw new BizException('INVALID_STATE_TRANSITION');
    const event = await this.db.client.event.findUnique({ where: { id: input.eventId } });
    if (!event) throw new BizException('NOT_FOUND');
    const occupied =
      entry?.status === 'SUBMITTED'
        ? null
        : await this.requireOpen(event, this.db.client, entry?.id);
    const { quote } = await this.calculate(event, userId, input);
    if (occupied !== null) this.requireWindow(event, occupied);
    return quote;
  }
  async calculate(
    event: Event,
    userId: string,
    input: RegistrationQuoteInputDto,
    tx: Prisma.TransactionClient = this.db.client,
  ) {
    const divisions = event.divisions as unknown as EventDivisionDto[];
    const division = divisions.find((d) => d.code === input.divisionCode);
    if ((divisions.length && !division) || (input.divisionCode && !division))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'divisionCode', message: 'Select an event division' },
      ]);
    const now = new Date();
    const valid = {
      status: 'APPROVED' as const,
      validFrom: { lte: now },
      OR: [{ validTo: null }, { validTo: { gt: now } }],
    };
    this.prices.requireCurrency(input.displayCurrency);
    const [own, byNo, currency, { snapshot }] = await Promise.all([
      tx.membership.findFirst({ where: { userId, ...valid } }),
      input.memberNo
        ? tx.membership.findFirst({ where: { memberNo: input.memberNo, ...valid } })
        : null,
      tx.currency.findFirst({ where: { code: input.displayCurrency, enabled: true } }),
      this.prices.forPricing(tx),
    ]);
    if (input.memberNo && !byNo) throw new BizException('MEMBER_NO_INVALID');
    if (!currency) throw new BizException('CURRENCY_NOT_SUPPORTED');
    const member = own ?? byNo;
    const level = member
      ? await tx.membershipLevel.findUniqueOrThrow({ where: { id: member.levelId } })
      : null;
    const rate = member
      ? (event.memberDiscountRate ?? level?.registrationDiscountRate ?? null)
      : null;
    const unitPriceBase = division?.priceBase ?? event.priceBase ?? 0;
    const quantity = event.feeUnit === 'PER_PERSON' ? input.memberCount : 1;
    const subtotalBase = checkedAmount(new Decimal(unitPriceBase).mul(quantity));
    const finalBase = checkedAmount(
      new Decimal(subtotalBase)
        .mul(rate?.toString() ?? 1)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
    );
    const overrides = {
      ...(event.priceOverrides as Record<string, number> | null),
      ...division?.priceOverrides,
    };
    const fixed = overrides[currency.code];
    let amount: number;
    if (currency.code !== 'CNY' && fixed !== undefined)
      amount = checkedAmount(
        new Decimal(fixed)
          .mul(quantity)
          .mul(rate?.toString() ?? 1)
          .div(currency.roundingUnit)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
          .mul(currency.roundingUnit),
      );
    else {
      const view = priceView(
        finalBase,
        null,
        [currency],
        snapshot.rates as Record<string, string>,
        snapshot.asOf,
      );
      if (view.display[currency.code] === undefined) throw new BizException('UPSTREAM_UNAVAILABLE');
      amount = checkedAmount(view.display[currency.code]);
    }
    const quote: RegistrationQuoteDto = {
      feeUnit: event.feeUnit,
      unitPriceBase,
      quantity,
      subtotalBase,
      discountRate: rate ? Number(rate) : null,
      discountSource: rate ? (own ? 'OWN' : 'MEMBER_NO') : 'NONE',
      finalBase,
      display: { currency: currency.code, amount },
      rateSnapshotId: snapshot.id,
      rateUpdatedAt: snapshot.asOf.toISOString(),
    };
    return { quote, membershipId: member?.id ?? null, memberNo: member?.memberNo ?? null };
  }
}
