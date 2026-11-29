import { settlementAmounts } from '../src/domain/ecosystem/settlement-rules';
import { SettlementProviders } from '../src/infra/settlement-provider';
test('commission uses integer minor units with half-up rounding and conserves the total', () => {
  expect(settlementAmounts(101, 2.5)).toEqual({ grossAmount: 101, commission: 3, netAmount: 98 });
  expect(settlementAmounts(125000, 0)).toEqual({
    grossAmount: 125000,
    commission: 0,
    netAmount: 125000,
  });
  expect(settlementAmounts(100, 100)).toEqual({ grossAmount: 100, commission: 100, netAmount: 0 });
  for (const [gross, rate] of [
    [0, 0],
    [1.5, 2],
    [2147483648, 0],
    [100, -1],
    [100, 101],
  ])
    expect(() => settlementAmounts(gross, rate)).toThrow();
});
test('mock split retries preserve the same provider request and reject inconsistent totals', async () => {
  const adapter = new SettlementProviders().adapter,
    input = {
      requestNo: 'stable-request',
      paymentId: 'payment',
      accountRef: 'mock-org:org',
      grossAmount: 101,
      commission: 3,
      netAmount: 98,
      currency: 'CNY',
    };
  expect(await adapter.split(input)).toEqual(await adapter.split(input));
  await expect(adapter.split({ ...input, netAmount: 99 })).rejects.toThrow();
});
