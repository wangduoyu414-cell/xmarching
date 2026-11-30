import { ulid } from 'ulid';
import { PlatformFinance } from '../src/infra/platform-finance';
import { funding, PlatformFunding } from '../src/infra/platform-finance-types';
import { Payment } from '../src/generated/prisma/client';
import { validatePlatformFinance } from '../src/config/platform-finance';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { Audit } from '../src/common/audit';
import { WechatPayGateway } from '../src/domain/payments/wechat-pay';
import { AlipayGateway } from '../src/domain/payments/alipay';

const snapshot: PlatformFunding = {
  mode: 'LIVE',
  provider: 'WECHAT_PAY',
  product: 'WECHAT_ECOMMERCE',
  accountId: ulid(),
  merchantId: '1900000001',
  merchantKey: 'wx-app:1900000000',
  receiverId: '1900000000',
  feeBearer: 'SELLER',
  maxCommissionBps: 3000,
  freezeDays: 180,
};
const payment = {
  id: ulid(),
  provider: 'WECHAT_PAY',
  channelMode: 'LIVE',
  merchantKey: snapshot.merchantKey,
  funding: snapshot,
  transactionId: 'wx-transaction',
  status: 'PAID',
  paidAt: new Date(Date.now() - 86400000),
  amount: 10000,
  channelFeeAmount: 60,
} as unknown as Payment;
const make = (wxCall: jest.Mock, aliCall = jest.fn()) =>
  new PlatformFinance(
    {} as Db,
    { get: () => 'wx-app' } as unknown as Env,
    { platformCall: wxCall } as unknown as WechatPayGateway,
    {
      platformCall: aliCall,
      query: jest
        .fn()
        .mockResolvedValue({ transactionId: payment.transactionId, amount: payment.amount }),
    } as unknown as AlipayGateway,
    {} as Audit,
  );
// Protocol methods are exercised through the same request/response boundary used by the persisted worker.
const wxSettle = (f: PlatformFinance, requestNo = 'original-request') =>
  (
    f as unknown as {
      wxSettle: (
        p: Payment,
        f: PlatformFunding,
        r: string,
        c: number,
        n: number,
      ) => Promise<{ status: string }>;
    }
  ).wxSettle(payment, snapshot, requestNo, 1000, 8940);

test('independent live switches default off and require explicit approved product and receiver', () => {
  const env: Record<string, string> = {},
    errors: string[] = [];
  validatePlatformFinance(env, errors);
  expect(env.WX_PLATFORM_MODE).toBe('OFF');
  expect(env.ALIPAY_PLATFORM_MODE).toBe('OFF');
  expect(errors).toEqual([]);
  validatePlatformFinance({ WX_PLATFORM_MODE: 'LIVE' }, errors);
  expect(errors.some((v) => v.includes('PRODUCT_APPROVED'))).toBe(true);
});
test('snapshot never reinterprets a mock payment, changed merchant or invalid funding product', () => {
  expect(funding({ ...payment, funding: null })).toBeNull();
  expect(funding(payment)).toEqual(snapshot);
  for (const changed of [
    { channelMode: 'MOCK' },
    { merchantKey: 'another-platform' },
    { funding: { ...snapshot, product: 'ALIPAY_ZFT' } },
    { funding: { ...snapshot, freezeDays: 365 } },
  ])
    expect(() => funding({ ...payment, ...changed } as Payment)).toThrow();
});
test('native split queries original request first, preserves PROCESSING and never sends another split', async () => {
  const call = jest.fn().mockResolvedValue({
    sub_mchid: snapshot.merchantId,
    transaction_id: payment.transactionId,
    out_order_no: 'original-request',
    order_id: 'native-order',
    status: 'PROCESSING',
  });
  expect(await wxSettle(make(call))).toMatchObject({ status: 'PROCESSING' });
  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0][0]).toBe('GET');
});
test('first native split checks actual frozen funds, sends only platform commission, and requires released seller balance', async () => {
  const complete = {
    sub_mchid: snapshot.merchantId,
    transaction_id: payment.transactionId,
    out_order_no: 'original-request',
    order_id: 'native-order',
    status: 'FINISHED',
    receivers: [
      {
        type: 'MERCHANT_ID',
        receiver_account: snapshot.receiverId,
        amount: 1000,
        result: 'SUCCESS',
      },
    ],
  };
  const call = jest
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ transaction_id: payment.transactionId, unsplit_amount: 9940 })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(complete)
    .mockResolvedValueOnce({ transaction_id: payment.transactionId, unsplit_amount: 0 });
  expect(await wxSettle(make(call))).toMatchObject({ status: 'SUCCEEDED' });
  expect(call.mock.calls[2][2]).toMatchObject({
    sub_mchid: snapshot.merchantId,
    finish: true,
    receivers: [{ receiver_account: snapshot.receiverId, amount: 1000 }],
  });
  const wrong = jest.fn().mockResolvedValue({ ...complete, sub_mchid: '1900000999' });
  await expect(wxSettle(make(wrong))).rejects.toThrow();
  const unreleased = jest
    .fn()
    .mockResolvedValueOnce(complete)
    .mockResolvedValueOnce({ transaction_id: payment.transactionId, unsplit_amount: 8940 });
  await expect(wxSettle(make(unreleased))).rejects.toThrow('SELLER_FUNDS_NOT_RELEASED');
});
test('finished native split with closed receiver is FAILED, never settled', async () => {
  const call = jest.fn().mockResolvedValue({
    sub_mchid: snapshot.merchantId,
    transaction_id: payment.transactionId,
    out_order_no: 'original-request',
    order_id: 'native-order',
    status: 'FINISHED',
    receivers: [
      {
        type: 'MERCHANT_ID',
        receiver_account: snapshot.receiverId,
        amount: 1000,
        result: 'CLOSED',
      },
    ],
  });
  expect(await wxSettle(make(call))).toMatchObject({ status: 'FAILED' });
});
test('Alipay recovery reads original split and never reconfirms or pays a second monthly aggregate', async () => {
  const call = jest.fn().mockResolvedValue({
    out_request_no: 'original-request',
    royalty_detail_list: [
      {
        operation_type: 'transfer',
        trans_in: '2088000000000001',
        trans_in_type: 'userId',
        amount: '10.00',
        detail_id: 'ali-detail',
        state: 'SUCCESS',
      },
    ],
  });
  const f = make(jest.fn(), call),
    aliSnapshot = {
      ...snapshot,
      provider: 'ALIPAY',
      product: 'ALIPAY_ZFT',
      receiverId: '2088000000000001',
      freezeDays: 365,
    } as PlatformFunding;
  const result = await (
    f as unknown as {
      aliSettle: (p: Payment, f: PlatformFunding, r: string, c: number) => Promise<unknown>;
    }
  ).aliSettle(payment, aliSnapshot, 'original-request', 1000);
  expect(result).toMatchObject({ status: 'SUCCEEDED' });
  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0][0]).toBe('alipay.trade.order.settle.query');
});

test('Alipay first settlement binds native account period balance, confirmation and platform-only commission', async () => {
  const call = jest
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      trade_no: payment.transactionId,
      out_request_no: 'requestC',
      settle_amount: '100.00',
    })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ max_ratio: 30 })
    .mockResolvedValueOnce({ settle_no: 'accepted' })
    .mockResolvedValueOnce({
      out_request_no: 'request',
      royalty_detail_list: [
        {
          operation_type: 'transfer',
          trans_in: '2088000000000001',
          trans_in_type: 'userId',
          amount: '10.00',
          detail_id: 'detail',
          state: 'PROCESSING',
        },
      ],
    });
  const ali = {
    platformCall: call,
    platformTrade: jest.fn().mockResolvedValue({
      trade_no: payment.transactionId,
      trade_status: 'TRADE_SUCCESS',
      total_amount: '100.00',
      trade_settle_info: { trade_unsettled_amount: '100.00' },
    }),
  };
  const f = new PlatformFinance(
    {} as Db,
    {} as Env,
    {} as WechatPayGateway,
    ali as unknown as AlipayGateway,
    {} as Audit,
  );
  const invoke = (
    f as unknown as {
      aliSettle: (p: Payment, f: PlatformFunding, r: string, c: number) => Promise<unknown>;
    }
  ).aliSettle.bind(f);
  const aliSnapshot = {
    ...snapshot,
    provider: 'ALIPAY',
    product: 'ALIPAY_ZFT',
    receiverId: '2088000000000001',
    freezeDays: 90,
  } as PlatformFunding;
  expect(await invoke(payment, aliSnapshot, 'request', 1000)).toMatchObject({
    status: 'PROCESSING',
  });
  expect(call.mock.calls[1][1]).toMatchObject({
    out_request_no: 'requestC',
    settle_info: {
      settle_detail_infos: [
        {
          settle_entity_type: 'SecondMerchant',
          settle_entity_id: snapshot.merchantId,
          amount: '100.00',
        },
      ],
    },
    extend_params: { royalty_freeze: 'true' },
  });
  expect(call.mock.calls[4][1]).toMatchObject({
    out_request_no: 'request',
    royalty_mode: 'sync',
    royalty_parameters: [{ trans_in: aliSnapshot.receiverId, amount: '10.00' }],
    extend_params: { royalty_finish: 'true' },
  });
  call.mockReset().mockResolvedValueOnce(null);
  ali.platformTrade.mockResolvedValueOnce({
    trade_no: payment.transactionId,
    trade_status: 'TRADE_SUCCESS',
    total_amount: '100.00',
    trade_settle_info: { trade_unsettled_amount: '99.99' },
  });
  await expect(invoke(payment, aliSnapshot, 'request', 1000)).rejects.toThrow(
    'SETTLEMENT_CONFIRM_REQUIRES_RECONCILIATION',
  );
  expect(call).toHaveBeenCalledTimes(1);
});

test('Alipay prioritizes a verified application-scoped receiver OpenID and rejects an unbound alias', async () => {
  const call = jest.fn().mockResolvedValue({
    out_request_no: 'request',
    royalty_detail_list: [
      {
        operation_type: 'transfer',
        trans_in: 'wrong-legacy-uid',
        trans_in_open_id: 'verified-open-id',
        trans_in_type: 'userId',
        amount: '10.00',
        detail_id: 'detail',
        state: 'SUCCESS',
      },
    ],
  });
  const f = make(jest.fn(), call),
    invoke = (
      f as unknown as {
        aliSettle: (p: Payment, f: PlatformFunding, r: string, c: number) => Promise<unknown>;
      }
    ).aliSettle.bind(f);
  const aliSnapshot = {
    ...snapshot,
    provider: 'ALIPAY',
    product: 'ALIPAY_ZFT',
    receiverId: '2088000000000001',
    receiverOpenId: 'verified-open-id',
    freezeDays: 90,
  } as PlatformFunding;
  expect(await invoke(payment, aliSnapshot, 'request', 1000)).toMatchObject({
    status: 'SUCCEEDED',
  });
  await expect(
    invoke(payment, { ...aliSnapshot, receiverOpenId: undefined }, 'request', 1000),
  ).rejects.toThrow('RECEIVER_OPENID_REQUIRES_VERIFIED_BINDING');
});

test('an existing payment accepts the same READY seller after the daily check expires, but never another or suspended seller', async () => {
  const row = {
    id: snapshot.accountId,
    provider: snapshot.provider,
    merchantId: snapshot.merchantId,
    status: 'READY',
    ownerType: 'CREATOR',
    ownerId: 'creator',
    checkedAt: new Date(Date.now() - 2 * 86400000),
  };
  const tx = {
    platformPayoutAccount: {
      findUnique: jest.fn().mockResolvedValue(row),
      findMany: jest.fn().mockResolvedValue([row]),
    },
  };
  const f = new PlatformFinance(
    {} as Db,
    {} as Env,
    { platformReady: () => true } as WechatPayGateway,
    {} as AlipayGateway,
    {} as Audit,
  );
  const typedTx =
    tx as unknown as import('../src/generated/prisma/client').Prisma.TransactionClient;
  expect(await f.anyAccount(typedTx, 'CREATOR', 'creator')).toBe(false);
  expect(await f.validReceiptAccount(typedTx, payment, 'CREATOR', 'creator')).toBe(true);
  tx.platformPayoutAccount.findUnique.mockResolvedValueOnce({ ...row, status: 'SUSPENDED' });
  expect(await f.validReceiptAccount(typedTx, payment, 'CREATOR', 'creator')).toBe(false);
  tx.platformPayoutAccount.findUnique.mockResolvedValueOnce({ ...row, merchantId: '1900000999' });
  expect(await f.validReceiptAccount(typedTx, payment, 'CREATOR', 'creator')).toBe(false);
});
