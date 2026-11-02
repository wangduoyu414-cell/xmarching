import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { TransactionRetention } from '../src/jobs/transaction-retention';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P2 transaction dashboard and PII retention', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    snapshotId: string,
    seasonId: string,
    eventId: string,
    userId: string;
  const ids: string[] = [],
    run = ulid();
  const id = () => {
    const value = ulid();
    ids.push(value);
    return value;
  };
  const contact = {
      name: 'Contact retained',
      phone: { countryCode: '+86', number: '13800000000' },
      email: 'contact@example.test',
    },
    shipping = {
      receiverName: 'Receiver retained',
      phone: contact.phone,
      country: 'CN',
      province: '上海',
      city: '上海',
      addressLine: 'Private address',
    };
  const day = new Date('2004-05-03T00:00:00Z'),
    old = new Date('2000-01-01T00:00:00Z');
  const order = (extra: Partial<Prisma.OrderCreateInput> = {}) =>
    db.client.order.create({
      data: {
        id: id(),
        orderNo: 'O' + ulid().slice(-18),
        userId,
        status: 'COMPLETED',
        subtotalBase: 1000,
        shippingFeeBase: 0,
        discountBase: 0,
        totalBase: 1000,
        displayCurrency: 'CNY',
        displayTotal: 1000,
        rateSnapshotId: snapshotId,
        contact,
        shipping,
        stockLocked: true,
        restocked: false,
        locale: 'en',
        paidAmount: 1000,
        paidCurrency: 'CNY',
        paidAmountBase: 1000,
        paidAt: day,
        completedAt: day,
        ...extra,
      },
    });
  const registration = (extra: Partial<Prisma.RegistrationCreateInput> = {}) =>
    db.client.registration.create({
      data: {
        id: id(),
        no: 'R' + ulid().slice(-18),
        targetType: 'EVENT',
        targetId: eventId,
        userId,
        teamName: 'Archived team',
        teamNameKey: 'archived team',
        country: 'CN',
        city: '上海',
        leaderName: 'Leader retained',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: 'leader@example.test',
        memberCount: 10,
        needInvitationLetter: false,
        attachments: [],
        quote: {},
        status: 'CONFIRMED',
        approvedAt: day,
        paidAmount: 2000,
        paidCurrency: 'CNY',
        paidAmountBase: 2000,
        paidAt: day,
        locale: 'en',
        submittedAt: day,
        ...extra,
      },
    });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'linkage_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'LinkageTestPassword123';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const a = await db.client.admin.update({
      where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
      data: { mustChangePassword: false },
    });
    admin = [];
    await app
      .get(Sessions)
      .issue(
        'admin',
        a.id,
        { cookie: (n: string, v: string) => admin.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'P2 linkage',
      );
    userId = id();
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'Transaction test',
        locale: 'en',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    snapshotId = (await db.client.exchangeRateSnapshot.findFirstOrThrow()).id;
    const used = (await db.client.season.findMany()).map((s) => s.year);
    seasonId = id();
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
        name: {},
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    eventId = id();
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'retention-' + run.toLowerCase(),
        seasonId,
        name: { en: 'Archived event' },
        summary: {},
        description: {},
        startAt: old,
        endAt: new Date(+old + 86400000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'ARCHIVED',
        seo: {},
      },
    });
  });
  afterAll(async () => {
    if (db) {
      const where = { id: { in: ids } };
      await db.client.statusLog.deleteMany({ where: { entityId: { in: ids } } });
      await db.client.message.deleteMany({ where });
      await db.client.order.deleteMany({ where });
      await db.client.registration.deleteMany({ where });
      await db.client.event.deleteMany({ where });
      await db.client.season.deleteMany({ where });
      await db.client.user.deleteMany({ where });
    }
    await app?.close();
  });
  test('dashboard uses live pending queues, receipt counts and same-date revenue totals', async () => {
    const path = '/api/admin/v1/dashboard?from=2004-05-03&to=2004-05-03',
      before = (await api.get(path).set('Cookie', admin).expect(200)).body.data;
    await order({
      status: 'PENDING_CONFIRM',
      paidAt: null,
      paidAmount: null,
      paidAmountBase: null,
      paidCurrency: null,
      completedAt: null,
    });
    await order({
      status: 'AWAITING_PAYMENT',
      paidAt: null,
      paidAmount: null,
      paidAmountBase: null,
      paidCurrency: null,
      completedAt: null,
    });
    await order();
    await order({ status: 'REFUNDED', refundAmount: 250, refundAmountBase: 250, refundedAt: day });
    await registration({
      status: 'SUBMITTED',
      paidAt: null,
      paidAmount: null,
      paidAmountBase: null,
      paidCurrency: null,
      approvedAt: null,
    });
    await registration({
      status: 'AWAITING_PAYMENT',
      paidAt: null,
      paidAmount: null,
      paidAmountBase: null,
      paidCurrency: null,
    });
    await registration();
    await db.client.message.create({
      data: {
        id: id(),
        userId,
        category: 'GENERAL',
        subject: 'Pending queue',
        content: 'Message for dashboard',
        status: 'PENDING',
        locale: 'en',
      },
    });
    const after = (await api.get(path).set('Cookie', admin).expect(200)).body.data;
    expect(after.orders).toEqual({
      pendingConfirm: before.orders.pendingConfirm + 1,
      awaitingPayment: before.orders.awaitingPayment + 1,
      paidInRange: before.orders.paidInRange + 2,
    });
    expect(after.registrations).toEqual({
      submitted: before.registrations.submitted + 1,
      awaitingPayment: before.registrations.awaitingPayment + 1,
      confirmedInRange: before.registrations.confirmedInRange + 1,
    });
    expect(after.revenue).toEqual({
      ordersNetBase: before.revenue.ordersNetBase + 1750,
      registrationsNetBase: before.revenue.registrationsNetBase + 2000,
    });
    expect(after.messages.pending).toBe(before.messages.pending + 1);
  });
  test('retention anonymizes only completed old transactions and preserves financial records', async () => {
    const expired = await order({
        completedAt: old,
        buyerRemark: 'Private note',
        adminRemark: 'Private admin note',
      }),
      active = await order({ status: 'PAID', completedAt: null, paidAt: old }),
      recent = await order({ completedAt: new Date() }),
      refund = await registration({
        status: 'REFUNDED',
        refundedAt: old,
        refundAmount: 500,
        refundAmountBase: 500,
        remark: 'Contact note',
      }),
      late = await registration({ paidAt: new Date(), approvedAt: new Date() });
    await db.client.statusLog.create({
      data: {
        id: id(),
        entityType: 'ORDER',
        entityId: expired.id,
        toStatus: 'COMPLETED',
        action: 'COMPLETE',
        actorType: 'SYSTEM',
        remark: 'Contact note',
      },
    });
    await app.get(TransactionRetention).cleanup(3);
    const result = await db.client.order.findUniqueOrThrow({ where: { id: expired.id } });
    expect(result).toMatchObject({
      paidAmountBase: 1000,
      totalBase: 1000,
      status: 'COMPLETED',
      contact: { name: '[匿名]', phone: { number: '' }, email: null },
      shipping: { country: 'CN', addressLine: '' },
      buyerRemark: null,
      adminRemark: null,
    });
    expect((await db.client.order.findUniqueOrThrow({ where: { id: active.id } })).contact).toEqual(
      contact,
    );
    expect((await db.client.order.findUniqueOrThrow({ where: { id: recent.id } })).contact).toEqual(
      contact,
    );
    expect(
      await db.client.registration.findUniqueOrThrow({ where: { id: refund.id } }),
    ).toMatchObject({
      leaderName: '[匿名]',
      leaderPhone: '',
      leaderEmail: '',
      paidAmountBase: 2000,
      refundAmountBase: 500,
      remark: null,
    });
    expect(
      (await db.client.registration.findUniqueOrThrow({ where: { id: late.id } })).leaderName,
    ).toBe('Leader retained');
    expect(
      (await db.client.statusLog.findFirstOrThrow({ where: { entityId: expired.id } })).remark,
    ).toBeNull();
    expect(await app.get(TransactionRetention).cleanup(3)).toEqual({ orders: 0, registrations: 0 });
  });
});
