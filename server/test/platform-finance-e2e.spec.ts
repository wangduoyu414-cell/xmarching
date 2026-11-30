import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Env } from '../src/config/env';
import { Sessions } from '../src/domain/auth/sessions';
import { WechatPayGateway } from '../src/domain/payments/wechat-pay';
import { MarketRoyalties } from '../src/domain/ecosystem/market-royalties';
import { SettlementProviders } from '../src/infra/settlement-provider';
import { Db } from '../src/infra/prisma';
import { PlatformFinance } from '../src/infra/platform-finance';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('native platform finance with isolated provider transport', () => {
  let app: INestApplication,
    db: Db,
    finance: PlatformFinance,
    wx: WechatPayGateway,
    contract: ResponseContract,
    originalFlag: FeatureFlag | null;
  const admin = ulid(),
    role = ulid(),
    user = ulid(),
    person = ulid(),
    creator = ulid(),
    paymentIds = [ulid(), ulid(), ulid()],
    licenseIds = [ulid(), ulid(), ulid()],
    cookies: string[] = [],
    ua = 'finance-' + admin;
  const platformMerchant = '1900000000',
    seller = '1900000001',
    appId = 'wx-finance-fixture';
  const month = new Date(Date.now() + 8 * 3600000);
  month.setUTCDate(1);
  month.setUTCMonth(month.getUTCMonth() - 1);
  const period = month.toISOString().slice(0, 7),
    paidAt = new Date(period + '-15T12:00:00+08:00');
  let accountId = '',
    onboardingReady = false,
    loseFirstSplit = true,
    pendingRecovery = true,
    refundSent = false;
  const splits = new Map<string, { transactionId: string; amount: number; finished: boolean }>();
  let nativeCall: jest.SpyInstance, refundCall: jest.SpyInstance, payout: jest.SpyInstance;
  function http(method: 'get' | 'post', path: string, body?: object) {
    const url = '/api/admin/v1/' + path,
      r = request(app.getHttpServer())[method](url).set({
        Cookie: cookies,
        Origin: 'http://localhost:3002',
        'X-Requested-With': 'xmarching-admin',
        'Idempotency-Key': randomUUID(),
        'User-Agent': ua,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    finance = app.get(PlatformFinance);
    wx = app.get(WechatPayGateway);
    contract = new ResponseContract(document(app));
    const env = app.get(Env),
      originalGet = env.get.bind(env);
    const fixtureEnv: Record<string, string> = {
      WX_PAY_APP_ID: appId,
      WX_PAY_MCH_ID: platformMerchant,
      WX_PLATFORM_RECEIVER_ID: platformMerchant,
      WX_PLATFORM_MAX_COMMISSION_BPS: '3000',
    };
    jest.spyOn(env, 'get').mockImplementation((key) => fixtureEnv[key] ?? originalGet(key));
    jest.spyOn(wx, 'ready').mockReturnValue(true);
    jest.spyOn(wx, 'platformReady').mockReturnValue(true);
    jest.spyOn(app.get(MarketRoyalties), 'monthly').mockResolvedValue(undefined);
    jest.spyOn(app.get(MarketRoyalties), 'recover').mockResolvedValue(undefined);
    payout = jest.spyOn(app.get(SettlementProviders).adapter, 'payout');
    nativeCall = jest.spyOn(wx, 'platformCall').mockImplementation(async (method, path, body) => {
      if (path.includes('/applyments/'))
        return {
          out_request_no: 'fixture-' + creator,
          applyment_state: onboardingReady ? 'FINISH' : 'NEED_SIGN',
          sub_mchid: seller,
        };
      if (path.endsWith('/amounts')) {
        const transaction = decodeURIComponent(path.split('/').at(-2)!);
        const settled = [...splits.values()].find(
          (r) => r.transactionId === transaction && r.finished,
        );
        return { transaction_id: transaction, unsplit_amount: settled ? 0 : 9940 };
      }
      if (method === 'POST') {
        const b = body as {
          out_order_no: string;
          transaction_id: string;
          receivers: { amount: number }[];
        };
        splits.set(b.out_order_no, {
          transactionId: b.transaction_id,
          amount: b.receivers[0].amount,
          finished: !loseFirstSplit,
        });
        if (loseFirstSplit) {
          loseFirstSplit = false;
          throw new Error('Fixture: response lost after channel accepted');
        }
        return {};
      }
      const q = new URL('https://fixture.invalid' + path).searchParams,
        key = q.get('out_order_no')!,
        row = splits.get(key);
      if (!row) return null;
      if (pendingRecovery) {
        pendingRecovery = false;
        return {
          sub_mchid: seller,
          transaction_id: row.transactionId,
          out_order_no: key,
          order_id: 'native-' + key,
          status: 'PROCESSING',
        };
      }
      row.finished = true;
      return {
        sub_mchid: seller,
        transaction_id: row.transactionId,
        out_order_no: key,
        order_id: 'native-' + key,
        status: 'FINISHED',
        receivers: [
          {
            type: 'MERCHANT_ID',
            receiver_account: platformMerchant,
            amount: row.amount,
            result: 'SUCCESS',
          },
        ],
      };
    });
    jest.spyOn(wx, 'bill').mockResolvedValue(
      paymentIds.map((id) => ({
        paymentId: id,
        transactionId: 'txn-' + id,
        amount: 10000,
        currency: 'CNY',
        refund: false,
        feeAmount: 60,
        sellerMerchantId: seller,
      })),
    );
    // Reuse the normal gateway refund response parser; no vendor endpoint is contacted.
    refundCall = jest
      .spyOn(wx as unknown as { call: (...args: unknown[]) => Promise<unknown> }, 'call')
      .mockImplementation(async (_method, path) => {
        const payment = await db.client.payment.findUniqueOrThrow({ where: { id: paymentIds[2] } });
        if (_method === 'POST') refundSent = true;
        if (_method === 'GET' && !refundSent) return null;
        if (String(path).includes('/ecommerce/refunds/'))
          return {
            sub_mchid: seller,
            sp_mchid: platformMerchant,
            out_trade_no: payment.id,
            out_refund_no: payment.refundRequestNo ?? payment.id,
            transaction_id: payment.transactionId,
            refund_id: 'refund-' + payment.id,
            status: 'SUCCESS',
            amount: { total: 10000, refund: 10000, currency: 'CNY' },
          };
        throw new Error('Unexpected live request in finance fixture');
      });
    originalFlag = await db.client.featureFlag.findUnique({ where: { key: 'market' } });
    await db.client.featureFlag.upsert({
      where: { key: 'market' },
      create: { key: 'market', enabled: true },
      update: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Finance fixture',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: ua,
        name: ua,
        builtIn: false,
        permissions: [
          'ecosystem_matching:read',
          'ecosystem_matching:write',
          'ecosystem_market:read',
          'ecosystem_market:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    await db.client.user.create({
      data: {
        id: user,
        nickname: 'Finance fixture',
        status: 'ACTIVE',
        isMinor: false,
        birthDate: new Date('1990-01-01'),
        locale: 'zh-CN',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    await db.client.person.create({
      data: {
        id: person,
        slug: ua.toLowerCase(),
        displayName: ua,
        userId: user,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.verification.create({
      data: {
        id: ulid(),
        subjectType: 'PERSON',
        subjectId: person,
        type: 'REAL_NAME',
        applicantId: user,
        evidenceFileIds: [],
        status: 'APPROVED',
      },
    });
    await db.client.creatorProfile.create({
      data: { id: creator, ownerType: 'PERSON', ownerId: person, displayName: ua },
    });
    await app.get(Sessions).issue(
      'admin',
      admin,
      {
        cookie(n: string, v: string) {
          cookies.push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      ua,
    );
    await app.init();
  }, 60000);
  afterAll(async () => {
    try {
      if (!db) return;
      await db.client.platformSettlement.deleteMany({ where: { paymentId: { in: paymentIds } } });
      await db.client.platformPayoutAccount.deleteMany({ where: { ownerId: creator } });
      await db.client.payment.deleteMany({ where: { id: { in: paymentIds } } });
      await db.client.marketLicense.deleteMany({ where: { id: { in: licenseIds } } });
      await db.client.creatorSettlement.deleteMany({ where: { creatorId: creator } });
      await db.client.creatorProfile.deleteMany({ where: { id: creator } });
      await db.client.verification.deleteMany({ where: { subjectId: person } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.notification.deleteMany({ where: { userId: user } });
      await db.client.user.deleteMany({ where: { id: user } });
      await db.client.auditLog.deleteMany({
        where: {
          OR: [
            { adminId: admin },
            { resourceId: { in: [...paymentIds, ...licenseIds, accountId] } },
          ],
        },
      });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (originalFlag)
        await db.client.featureFlag.update({
          where: { key: 'market' },
          data: { enabled: originalFlag.enabled },
        });
      else await db.client.featureFlag.deleteMany({ where: { key: 'market' } });
    } finally {
      jest.restoreAllMocks();
      await app?.close();
    }
  });
  test('verified onboarding, unknown original request recovery, actual fee monthly settlement and refund stay idempotent', async () => {
    let account = (
      await http('post', 'platform-finance/accounts', {
        ownerType: 'CREATOR',
        ownerId: creator,
        provider: 'WECHAT_PAY',
        applicationNo: 'fixture-' + creator,
      }).expect(200)
    ).body.data;
    accountId = account.id;
    account = (
      await http('post', `platform-finance/accounts/${account.id}/check`, {
        version: account.version,
        action: 'CHECK',
      }).expect(200)
    ).body.data;
    expect(account.status).toBe('PENDING');
    await expect(
      db.client.$transaction((tx) => finance.snapshot(tx, 'CREATOR', creator, 'WECHAT_PAY')),
    ).rejects.toThrow();
    onboardingReady = true;
    account = (
      await http('post', `platform-finance/accounts/${account.id}/check`, {
        version: account.version,
        action: 'CHECK',
      }).expect(200)
    ).body.data;
    expect(account.status).toBe('READY');
    const snapshot = await db.client.$transaction((tx) =>
      finance.snapshot(tx, 'CREATOR', creator, 'WECHAT_PAY'),
    );
    for (let i = 0; i < paymentIds.length; i++) {
      await db.client.payment.create({
        data: {
          id: paymentIds[i],
          businessType: i ? 'MARKET_ORDER' : 'MATCHING_DEAL',
          businessId: i ? licenseIds[i - 1] : ulid(),
          userId: user,
          provider: 'WECHAT_PAY',
          method: 'NATIVE',
          channelMode: 'LIVE',
          merchantKey: snapshot.merchantKey,
          funding: snapshot,
          amount: 10000,
          amountBase: 10000,
          currency: 'CNY',
          status: 'PAID',
          transactionId: 'txn-' + paymentIds[i],
          paidAt,
          expiresAt: paidAt,
          returnUrl: 'http://localhost:3001',
        },
      });
      if (i)
        await db.client.marketLicense.create({
          data: {
            id: licenseIds[i - 1],
            itemId: ulid(),
            creatorId: creator,
            buyerUserId: user,
            teamId: ulid(),
            seasonId: ulid(),
            itemVersion: 1,
            title: ua,
            fileIds: [],
            watermarkCode: ua + '-' + i,
            amount: 10000,
            creatorRateBps: 8000,
            feeRateBps: 999,
            status: 'PAID',
            paymentId: paymentIds[i],
            paidAt,
          },
        });
    }
    await db.client.marketLicense.create({
      data: {
        id: licenseIds[2],
        itemId: ulid(),
        creatorId: creator,
        buyerUserId: user,
        teamId: ulid(),
        seasonId: ulid(),
        itemVersion: 1,
        title: 'Free fixture',
        fileIds: [],
        watermarkCode: ua + '-free',
        amount: 0,
        creatorRateBps: 8000,
        feeRateBps: 0,
        status: 'PAID',
        paidAt,
      },
    });
    let payment = await db.client.payment.findUniqueOrThrow({ where: { id: paymentIds[0] } });
    const fee = await finance.fee(payment);
    expect(fee).toBe(60);
    await expect(finance.settle(payment.id, 1000, fee)).rejects.toThrow('response lost');
    expect(
      (await db.client.platformSettlement.findUniqueOrThrow({ where: { paymentId: payment.id } }))
        .status,
    ).toBe('UNCERTAIN');
    expect((await finance.settle(payment.id, 1000, fee)).status).toBe('PROCESSING');
    expect(await finance.settle(payment.id, 1000, fee)).toMatchObject({
      status: 'SUCCEEDED',
      netAmount: 8940,
    });
    expect(nativeCall.mock.calls.filter((c) => c[0] === 'POST')).toHaveLength(1);
    // A pre-approval refund uses frozen seller funds and the ordinary payment/refund state machine.
    await http('post', `market/licenses/${licenseIds[1]}/refund`, {
      paymentId: paymentIds[2],
      amount: 10000,
      remark: 'Fixture refund',
      restock: false,
    }).expect(200);
    expect(
      (await db.client.payment.findUniqueOrThrow({ where: { id: paymentIds[2] } })).status,
    ).toBe('REFUNDED');
    expect(
      (await db.client.marketLicense.findUniqueOrThrow({ where: { id: licenseIds[1] } })).status,
    ).toBe('REFUNDED');
    const sent = refundCall.mock.calls.find((c) => c[0] === 'POST')!;
    expect(sent[1]).toBe('/v3/ecommerce/refunds/apply');
    expect(sent[2]).toMatchObject({
      sub_mchid: seller,
      transaction_id: 'txn-' + paymentIds[2],
      refund_account: 'REFUND_SOURCE_SUB_MERCHANT',
    });
    expect(sent[2]).not.toHaveProperty('funds_account');
    let statement = (
      await http('post', 'creator-settlements/build', { period }).expect(200)
    ).body.data.find((r: { creatorId: string }) => r.creatorId === creator);
    expect(statement).toMatchObject({
      provider: 'NATIVE',
      gross: 20000,
      refunds: 10000,
      fees: 60,
      net: 9940,
      creatorAmount: 7952,
    });
    statement = (
      await http('post', `creator-settlements/${statement.id}/approve`, {
        version: statement.version,
        decision: 'APPROVE',
        reason: 'Fixture approval',
      }).expect(200)
    ).body.data;
    statement = (
      await http('post', `creator-settlements/${statement.id}/pay`, {
        version: statement.version,
      }).expect(200)
    ).body.data;
    expect(statement.status).toBe('PAID');
    expect(payout).not.toHaveBeenCalled();
    await http('post', `creator-settlements/${statement.id}/pay`, {
      version: statement.version,
    }).expect(200);
    expect(nativeCall.mock.calls.filter((c) => c[0] === 'POST')).toHaveLength(2);
    payment = await db.client.payment.findUniqueOrThrow({ where: { id: paymentIds[1] } });
    expect(payment.channelFeeAmount).toBe(60);
    expect(
      await db.client.platformSettlement.findUniqueOrThrow({ where: { paymentId: payment.id } }),
    ).toMatchObject({ commission: 1988, feeAmount: 60, netAmount: 7952, status: 'SUCCEEDED' });
    await http('get', 'platform-finance/settlements').expect(200);
  }, 60000);
});
