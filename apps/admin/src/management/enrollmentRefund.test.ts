import { expect, it, vi } from 'vitest';
import { resources } from './catalog';
import { fieldsFor, queryFor } from './model';

vi.mock('../i18n', () => ({ getLocale: () => 'zh-CN' }));
vi.mock('../api', () => ({ call: vi.fn() }));

it('offers offline reconciliation only for a paid cancellation and binds both required fields', () => {
  const page = resources['/learning/enrollments'];
  const refund = page.actions!.find((a) => a.route === 'enrollments/{id}/refund')!;
  const pending = { status: 'CANCELLED', refundStatus: 'REFUND_PENDING', refundAmountBase: 500 };
  expect(refund.permission).toBe('registration:process');
  expect(refund.allowed!(pending)).toBe(true);
  expect(refund.allowed!({ ...pending, status: 'CONFIRMED' })).toBe(false);
  expect(refund.allowed!({ ...pending, refundStatus: 'REFUNDED' })).toBe(false);
  expect(refund.allowed!({ ...pending, refundAmountBase: 0 })).toBe(false);
  expect(fieldsFor(refund.route, refund.method).required).toEqual(
    expect.arrayContaining(['refundAmountBase', 'refundReference']),
  );
  expect(queryFor(page.list).refundStatus.enum).toContain('REFUND_PENDING');
});
