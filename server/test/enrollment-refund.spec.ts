import { validate } from 'class-validator';
import { Enrollments } from '../src/domain/enrollments/enrollments';
import { EnrollmentRefundDto } from '../src/domain/enrollments/enrollment.dto';

const admin = {
  typ: 'admin' as const,
  id: 'admin',
  sessionId: 'session',
  permissions: ['registration:process'],
};
const actor = { adminId: admin.id, ip: '', ua: '' };
const receipt = { refundReference: 'BANK-2026-0005', refundAmountBase: 22500 };
function fixture(overrides = {}) {
  const row = {
    id: 'signup',
    status: 'CANCELLED',
    paidAt: new Date(),
    refundStatus: 'REFUND_PENDING',
    quote: { finalBase: 22500, currency: 'CNY' },
    ...overrides,
  };
  const update = jest.fn(async ({ data }: { data: object }) => Object.assign(row, data));
  const tx = {
    $queryRaw: jest.fn(),
    enrollment: { findUnique: jest.fn(async () => row), update },
    statusLog: { create: jest.fn() },
  };
  const audit = { write: jest.fn() };
  const db = { client: { $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)) } };
  const service = new Enrollments(
    db as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    audit as never,
    {} as never,
  );
  jest.spyOn(service, 'view').mockResolvedValue({} as never);
  const record = (input = receipt, p = admin) =>
    service.recordRefund(row.id, input, p, actor, 'en');
  return { record, tx, audit, update, row };
}
test('refund reference must be a receipt number and the whole amount must match the paid quote', async () => {
  for (const refundReference of ['', '   ', 'account 1234', 'https://example.test']) {
    expect(
      await validate(Object.assign(new EnrollmentRefundDto(), receipt, { refundReference })),
    ).not.toHaveLength(0);
  }
  const { record, tx } = fixture();
  await expect(
    record(receipt, { ...admin, permissions: ['registration:read'] }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  expect(tx.$queryRaw).not.toHaveBeenCalled();
  await expect(record({ ...receipt, refundReference: ' ' })).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
  });
  await expect(record({ ...receipt, refundAmountBase: 1 })).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
  });
  expect(tx.enrollment.update).not.toHaveBeenCalled();
});
test.each([
  { paidAt: null },
  { status: 'CONFIRMED' },
  { refundStatus: null },
  { refundedAt: new Date() },
])('ineligible enrollment cannot be reconciled (%j)', async (state) => {
  const { record, update } = fixture(state);
  await expect(record()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  expect(update).not.toHaveBeenCalled();
});
test('one offline refund records the actor, without copying the receipt to the timeline or audit log', async () => {
  const { record, tx, row, audit, update } = fixture();
  await record();
  await expect(record()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  expect(update).toHaveBeenCalledTimes(1);
  expect(row).toMatchObject({
    status: 'REFUNDED',
    refundedBy: admin.id,
    refundReference: receipt.refundReference,
    refundedAt: expect.any(Date),
  });
  expect(tx.statusLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ action: 'REFUND', actorId: admin.id, remark: null }),
  });
  expect(audit.write).toHaveBeenCalledWith(
    expect.objectContaining({ action: 'enrollment.refund', adminId: admin.id }),
    tx,
  );
  expect(JSON.stringify(audit.write.mock.calls[0][0])).not.toContain(receipt.refundReference);
});
test('a receipt previously reconciled against another signup cannot produce a second refund log', async () => {
  const { record, tx, audit, update } = fixture();
  update.mockRejectedValueOnce({ code: 'P2002' });
  await expect(record()).rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
  expect(tx.statusLog.create).not.toHaveBeenCalled();
  expect(audit.write).not.toHaveBeenCalled();
});
