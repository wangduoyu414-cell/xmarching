import Decimal from 'decimal.js';
import { orgMonthEnd, orgPrice } from '../src/domain/ecosystem/org-billing';
describe('organization pricing and term boundaries', () => {
  test('uses minor units and applies a single promotion', () => {
    expect(orgPrice(12000)).toEqual({ months: 12, listPrice: 12000, payAmount: 12000 });
    expect(
      orgPrice(12000, { kind: 'FREE', value: new Decimal(0), durationMonths: 12 }).payAmount,
    ).toBe(0);
    expect(
      orgPrice(101, { kind: 'DISCOUNT_RATE', value: new Decimal('0.8'), durationMonths: 6 }),
    ).toEqual({ months: 6, listPrice: 51, payAmount: 41 });
    expect(
      orgPrice(12000, { kind: 'FIXED_PRICE', value: new Decimal(999), durationMonths: 12 })
        .payAmount,
    ).toBe(999);
  });
  test('clamps renewal dates at month end without spilling into March', () => {
    expect(orgMonthEnd(new Date('2028-01-31T03:20:00Z'), 1).toISOString()).toBe(
      '2028-02-29T03:20:00.000Z',
    );
    expect(orgMonthEnd(new Date('2028-02-29T03:20:00Z'), 12).toISOString()).toBe(
      '2029-02-28T03:20:00.000Z',
    );
  });
});
