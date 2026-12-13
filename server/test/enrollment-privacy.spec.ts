import { AdminEnrollmentsController } from '../src/api/admin/enrollments.controller';
import { Enrollments } from '../src/domain/enrollments/enrollments';
import { HttpRequest } from '../src/common/http';
import { AdminManagement } from '../src/domain/auth/admin-management';
import { ROLES } from '../prisma/seed/roles';

function fixture() {
  const data = {
    id: 'signup',
    no: 'E001',
    userId: 'owner',
    status: 'REFUNDED',
    participants: [],
    quote: { finalBase: 22400, currency: 'CNY' },
    cancelReason: 'Public cancellation',
    adminRemark: 'PRIVATE-admin',
    paymentMethod: 'BANK_TRANSFER',
    paymentRemark: 'PRIVATE-payment',
    refundStatus: 'REFUNDED',
    refundReference: 'PRIVATE-reference',
    refundedBy: 'PRIVATE-processor',
  };
  const logs = [
    { action: 'CONFIRM_PAYMENT', remark: 'PRIVATE-legacy-payment' },
    { action: 'CANCEL', remark: 'PRIVATE-legacy-cancellation' },
    { action: 'REFUND', remark: 'PRIVATE-legacy-refund' },
  ];
  const client = {
    enrollment: {
      findFirst: async () => data,
      findMany: async () => [data],
      count: async () => 1,
      findUnique: async () => data,
      update: async () => data,
    },
    statusLog: { findMany: async () => logs },
    article: { findUniqueOrThrow: async () => ({ title: { en: 'Trip' } }) },
    articleCategory: { findUnique: async () => null },
    locale: { findMany: async () => [] },
    user: { findUniqueOrThrow: async () => ({ id: data.userId, nickname: 'Me' }) },
  };
  const settings = { get: async () => ({}), language: async () => 'en' };
  const audit = { write: jest.fn() };
  const service = new Enrollments(
    { client } as never,
    {} as never,
    settings as never,
    {} as never,
    {} as never,
    { list: async () => [] } as never,
    {} as never,
    {} as never,
    audit as never,
    {} as never,
  );
  const controller = new AdminEnrollmentsController(service, settings as never);
  const request = (permissions: string[]) =>
    ({
      principal: { typ: 'admin', id: 'staff', permissions },
      get: () => '',
    }) as unknown as HttpRequest;
  const viewer = request(ROLES.find((role) => role.code === 'VIEWER')!.permissions);
  const processor = request(['registration:read', 'registration:process']);
  return { controller, service, data, logs, audit, viewer, processor };
}

test('VIEWER detail, every admin list and personal records hide receipt data and private legacy logs', async () => {
  const { controller, service, data, viewer, processor } = fixture();
  expect(viewer.principal!.permissions).toEqual(
    expect.arrayContaining(['registration:read', 'audit:read']),
  );
  const query = { page: 1, pageSize: 20 };
  for (const record of [
    await controller.detail(data.id, viewer),
    (await controller.list(query, viewer)).items[0],
    (await controller.list(query, processor)).items[0],
    (await service.list(query, 'en', data.userId)).items[0],
    await service.detail(data.no, 'en', data.userId),
  ]) {
    expect(JSON.stringify(record)).not.toContain('PRIVATE-');
    for (const key of [
      'paymentRemark',
      'paymentMethod',
      'adminRemark',
      'refundReference',
      'refundedBy',
    ])
      expect(record).not.toHaveProperty(key);
    expect(record.timeline.map((event) => event.remark)).toEqual([null, data.cancelReason, null]);
    expect(record.refundAmountBase).toBe(22400);
  }
});

test('processor detail and processing response preserve the original ledger without copying notes into audit', async () => {
  const { controller, data, processor, logs, audit } = fixture();
  for (const record of [
    await controller.detail(data.id, processor),
    await controller.patch(data.id, { adminRemark: data.adminRemark }, processor),
  ]) {
    expect(record).toMatchObject({
      adminRemark: data.adminRemark,
      paymentRemark: data.paymentRemark,
      paymentMethod: data.paymentMethod,
      refundReference: data.refundReference,
      refundedBy: data.refundedBy,
    });
    expect(record.timeline.map((event) => event.remark)).toEqual(logs.map((event) => event.remark));
  }
  expect(audit.write).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(audit.write.mock.calls)).not.toContain(data.adminRemark);
});

test('enrollment audit responses redact legacy snapshots only on read and leave other resources unchanged', async () => {
  const original = [
    {
      resourceType: 'enrollments',
      adminId: 'operator',
      action: 'enrollment.refund',
      before: {
        status: 'CANCELLED',
        adminRemark: 'PRIVATE-note',
        action: { remark: 'PRIVATE-legacy' },
      },
      after: {
        refundStatus: 'REFUNDED',
        refundReference: 'PRIVATE-ref',
        paymentRemark: 'PRIVATE-pay',
        refundAmountBase: 22400,
        currency: 'CNY',
        refundedBy: 'PRIVATE-processor',
      },
      reason: 'PRIVATE-reason',
    },
    { resourceType: 'enrollments', before: 'PRIVATE-before', after: [{ note: 'PRIVATE-after' }] },
    {
      resourceType: 'orders',
      before: { adminRemark: 'other' },
      after: { status: 'PAID' },
      reason: 'other reason',
    },
  ];
  const snapshot = structuredClone(original);
  const auditLog = { findMany: async () => original, count: async () => original.length };
  const service = new AdminManagement({ client: { auditLog } } as never, {} as never);
  const page = await service.auditLogs({ page: 1, pageSize: 20 });
  expect(page.items[0]).toEqual({
    resourceType: 'enrollments',
    adminId: 'operator',
    action: 'enrollment.refund',
    before: { status: 'CANCELLED' },
    after: { refundStatus: 'REFUNDED', refundAmountBase: 22400, currency: 'CNY' },
    reason: null,
  });
  expect(page.items[1]).toMatchObject({ before: null, after: null, reason: null });
  expect(JSON.stringify(page)).not.toContain('PRIVATE-');
  expect(page.items[2]).toEqual(snapshot[2]);
  expect(original).toEqual(snapshot);
});
