import { createCipheriv, generateKeyPairSync, sign, verify } from 'node:crypto';
import { Env } from '../src/config/env';
import { AlipayGateway } from '../src/domain/payments/alipay';
import { AlipaySdk } from 'alipay-sdk';
import { WechatPayGateway } from '../src/domain/payments/wechat-pay';
import { alipayStatement, parseStatement } from '../src/domain/payments/statements';
import { Payment } from '../src/generated/prisma/client';
import { ulid } from 'ulid';
import { zipSync, strToU8 } from 'fflate';

const merchant = generateKeyPairSync('rsa', { modulusLength: 2048 });
const platform = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privatePem = merchant.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const publicPem = platform.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const keys: Record<string, string> = {
  ALIPAY_ENV: 'SANDBOX',
  ALIPAY_APP_ID: '2026000000000001',
  ALIPAY_SELLER_ID: '2088000000000001',
  ALIPAY_PRIVATE_KEY: privatePem,
  ALIPAY_PUBLIC_KEY: publicPem,
  WX_PAY_APP_ID: 'wx123456abcdef7890',
  WX_PAY_MCH_ID: '1000000001',
  WX_PAY_SERIAL: 'ABCD12',
  WX_PAY_PUBLIC_KEY_ID: 'PUB_KEY_ID_0001',
  WX_PAY_API_V3_KEY: 'a'.repeat(32),
  WX_PAY_PRIVATE_KEY: privatePem,
  WX_PAY_PUBLIC_KEY: publicPem,
  APP_BASE_URL: 'https://api.example.test',
};
const env = { get: (k: string) => keys[k] || '', isProduction: false } as Env;
const id = ulid();
const row = {
  id,
  businessType: 'ORDER',
  method: 'PC',
  amount: 1005,
  currency: 'CNY',
  returnUrl: 'https://example.test/zh-cn/me/orders/1',
  expiresAt: new Date(Date.now() + 1800000),
} as Payment;
const rsa = (text: string) =>
  sign('RSA-SHA256', Buffer.from(text), platform.privateKey).toString('base64');
function headers(raw: string) {
  const t = String(Math.floor(Date.now() / 1000)),
    n = 'test-nonce';
  return {
    'wechatpay-timestamp': t,
    'wechatpay-nonce': n,
    'wechatpay-serial': keys.WX_PAY_PUBLIC_KEY_ID,
    'wechatpay-signature': rsa([t, n, raw, ''].join('\n')),
  };
}
afterEach(() => jest.restoreAllMocks());
test('Alipay signs desktop and mobile cashiers in CNY and verifies/signature-binds seller, app, order and amount', async () => {
  const g = new AlipayGateway(env);
  expect(g.ready()).toBe(true);
  for (const method of ['PC', 'WAP']) {
    const action = await g.start({ ...row, method });
    const u = new URL(action.url!);
    expect(u.host).toBe('openapi-sandbox.dl.alipaydev.com');
    expect(u.searchParams.get('method')).toBe(
      method === 'PC' ? 'alipay.trade.page.pay' : 'alipay.trade.wap.pay',
    );
    expect(JSON.parse(u.searchParams.get('biz_content')!)).toMatchObject({
      out_trade_no: id,
      total_amount: '10.05',
    });
  }
  const body: Record<string, string> = {
    app_id: keys.ALIPAY_APP_ID,
    seller_id: keys.ALIPAY_SELLER_ID,
    out_trade_no: id,
    trade_no: 'alipay-123',
    trade_status: 'TRADE_SUCCESS',
    total_amount: '10.05',
  };
  const form = {
    ...body,
    sign_type: 'RSA2',
    sign: rsa(
      Object.keys(body)
        .sort()
        .map((k) => k + '=' + body[k])
        .join('&'),
    ),
  };
  expect(g.notification(form)).toMatchObject({ paymentId: id, amount: 1005, status: 'PAID' });
  expect(() => g.notification({ ...form, total_amount: '10.06' })).toThrow();
  expect(() => g.notification({ ...form, seller_id: '2088000000000002' })).toThrow();
  jest
    .spyOn(AlipaySdk.prototype, 'exec')
    .mockResolvedValueOnce({ code: '40004', msg: 'closed', sub_code: 'ACQ.TRADE_STATUS_ERROR' })
    .mockResolvedValueOnce({
      code: '10000',
      msg: 'success',
      out_trade_no: id,
      trade_status: 'TRADE_CLOSED',
    });
  await expect(g.close(row)).resolves.toBe(true);
});
test('WeChat validates its response signature, supports QR, H5 and JSAPI and signs JSAPI for the actual app', async () => {
  const g = new WechatPayGateway(env);
  expect(g.ready()).toBe(true);
  const transport = jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input)),
      auth = new Headers(init?.headers).get('authorization')!;
    const field = (name: string) => new RegExp(name + '="([^"]+)"').exec(auth)![1];
    expect(
      verify(
        'RSA-SHA256',
        Buffer.from(
          [
            'POST',
            url.pathname,
            field('timestamp'),
            field('nonce_str'),
            String(init!.body),
            '',
          ].join('\n'),
        ),
        merchant.publicKey,
        Buffer.from(field('signature'), 'base64'),
      ),
    ).toBe(true);
    const d = url.pathname.endsWith('native')
      ? { code_url: 'weixin://wxpay/bizpayurl?pr=fixture' }
      : url.pathname.endsWith('h5')
        ? { h5_url: 'https://wx.tenpay.com/cgi-bin/mmpayweb-bin/checkmweb?prepay_id=test' }
        : { prepay_id: 'test-prepaid' };
    const raw = JSON.stringify(d);
    return new Response(raw, { headers: headers(raw) });
  });
  expect((await g.start({ ...row, method: 'NATIVE' }, '127.0.0.1')).kind).toBe('qr');
  expect((await g.start({ ...row, method: 'H5' }, '127.0.0.1')).url).toContain('redirect_url=');
  const js = (await g.start({ ...row, method: 'JSAPI' }, '127.0.0.1', 'verified-open-id'))
    .parameters!;
  expect(
    verify(
      'RSA-SHA256',
      Buffer.from([js.appId, js.timeStamp, js.nonceStr, js.package, ''].join('\n')),
      merchant.publicKey,
      Buffer.from(js.paySign, 'base64'),
    ),
  ).toBe(true);
  await expect(g.start({ ...row, method: 'JSAPI' }, '127.0.0.1')).rejects.toThrow();
  transport.mockResolvedValue(new Response('{}', { headers: headers('tampered') }));
  await expect(g.start({ ...row, method: 'NATIVE' }, '127.0.0.1')).rejects.toThrow();
});
test('WeChat decrypts only verified notifications and rejects wrong recipients or changed ciphertext', () => {
  const g = new WechatPayGateway(env),
    n = '0123456789ab',
    aad = 'transaction';
  const tx = {
    appid: keys.WX_PAY_APP_ID,
    mchid: keys.WX_PAY_MCH_ID,
    out_trade_no: id,
    transaction_id: 'wx1',
    trade_state: 'SUCCESS',
    amount: { total: 1005, currency: 'CNY' },
  };
  function notice(record: unknown) {
    const cipher = createCipheriv(
      'aes-256-gcm',
      Buffer.from(keys.WX_PAY_API_V3_KEY),
      Buffer.from(n),
    );
    cipher.setAAD(Buffer.from(aad));
    return JSON.stringify({
      event_type: 'TRANSACTION.SUCCESS',
      resource: {
        algorithm: 'AEAD_AES_256_GCM',
        nonce: n,
        associated_data: aad,
        ciphertext: Buffer.concat([
          cipher.update(JSON.stringify(record)),
          cipher.final(),
          cipher.getAuthTag(),
        ]).toString('base64'),
      },
    });
  }
  const raw = notice(tx);
  expect(g.notification(headers(raw), raw)).toMatchObject({
    paymentId: id,
    transactionId: 'wx1',
    amount: 1005,
  });
  expect(() => g.notification(headers(raw), raw + ' ')).toThrow();
  const wrong = notice({ ...tx, mchid: 'somebody-else' });
  expect(() => g.notification(headers(wrong), wrong)).toThrow();
});
test('bill parsing rejects incomplete columns and reads all detail files', () => {
  expect(() => parseStatement('商户订单号,订单金额\n' + id + ',10.05', true)).toThrow();
  const csv =
    '商户订单号,支付宝交易号,业务类型,商户退款单号,订单金额\n' + id + ',ali1,交易,,10.05\n';
  expect(() => parseStatement(csv.replace('10.05', '-10.05'), false)).toThrow();
  expect(() => parseStatement(csv.replace('交易,,', '未知,,'), false)).toThrow();
  expect(parseStatement(csv, false)[0]).toMatchObject({
    paymentId: id,
    amount: 1005,
    transactionId: 'ali1',
  });
  expect(
    alipayStatement(
      Buffer.from(
        zipSync({ 'part1.csv': strToU8(csv), 'part2.csv': strToU8(csv.replace(id, ulid())) }),
      ),
    ),
  ).toHaveLength(2);
  expect(() =>
    alipayStatement(Buffer.from(zipSync({ 'unknown.csv': strToU8('no-header') }))),
  ).toThrow();
});

test('platform checkout signs seller-bound WeChat partner and Alipay account-period requests, and rejects missing snapshots', async () => {
  const nativeKeys: Record<string, string> = {
    ...keys,
    PAYMENT_MODE: 'GATEWAY',
    ALIPAY_ENV: 'LIVE',
    WX_PLATFORM_MODE: 'LIVE',
    WX_PLATFORM_PRODUCT_APPROVED: 'true',
    WX_PLATFORM_RECEIVER_REGISTERED: 'true',
    WX_PLATFORM_RECEIVER_ID: keys.WX_PAY_MCH_ID,
    WX_PLATFORM_MAX_COMMISSION_BPS: '3000',
    ALIPAY_PLATFORM_MODE: 'LIVE',
    ALIPAY_PLATFORM_PRODUCT_APPROVED: 'true',
    ALIPAY_PLATFORM_RECEIVER_REGISTERED: 'true',
    ALIPAY_PLATFORM_RECEIVER_ID: keys.ALIPAY_SELLER_ID,
    ALIPAY_PLATFORM_MAX_COMMISSION_BPS: '3000',
    ALIPAY_PLATFORM_FREEZE_DAYS: '90',
  };
  const nativeEnv = { get: (key: string) => nativeKeys[key] ?? '', isProduction: false } as Env;
  const wx = new WechatPayGateway(nativeEnv),
    ali = new AlipayGateway(nativeEnv),
    accountId = ulid(),
    merchantId = '1900000001';
  const wxPayment = {
    ...row,
    businessType: 'MARKET_ORDER',
    provider: 'WECHAT_PAY',
    channelMode: 'LIVE',
    method: 'NATIVE',
    merchantKey: wx.merchantKey,
    funding: {
      mode: 'LIVE',
      provider: 'WECHAT_PAY',
      product: 'WECHAT_ECOMMERCE',
      accountId,
      merchantId,
      merchantKey: wx.merchantKey,
      receiverId: keys.WX_PAY_MCH_ID,
      feeBearer: 'SELLER',
      maxCommissionBps: 3000,
      freezeDays: 180,
    },
  } as Payment;
  const transport = jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    expect(new URL(String(url)).pathname).toBe('/v3/pay/partner/transactions/native');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      sp_appid: keys.WX_PAY_APP_ID,
      sp_mchid: keys.WX_PAY_MCH_ID,
      sub_mchid: merchantId,
      settle_info: { profit_sharing: true },
      amount: { total: row.amount, currency: 'CNY' },
    });
    expect(JSON.parse(String(init?.body))).not.toHaveProperty('mchid');
    const raw = JSON.stringify({ code_url: 'weixin://wxpay/fixture' });
    return new Response(raw, { status: 200, headers: headers(raw) });
  });
  expect(await wx.start(wxPayment, '127.0.0.1')).toMatchObject({ kind: 'qr' });
  await expect(wx.start({ ...wxPayment, funding: null }, '127.0.0.1')).rejects.toThrow();
  expect(transport).toHaveBeenCalledTimes(1);
  const aliPayment = {
    ...wxPayment,
    provider: 'ALIPAY',
    method: 'PC',
    merchantKey: ali.merchantKey,
    funding: {
      ...(wxPayment.funding as object),
      provider: 'ALIPAY',
      product: 'ALIPAY_ZFT',
      merchantKey: ali.merchantKey,
      receiverId: keys.ALIPAY_SELLER_ID,
      freezeDays: 90,
    },
  } as Payment;
  const cashier = await ali.start(aliPayment),
    url = new URL(cashier.url!);
  expect(url.hostname).toBe('openapi.alipay.com');
  expect(JSON.parse(url.searchParams.get('biz_content')!)).toMatchObject({
    sub_merchant: { merchant_id: merchantId, merchant_type: 'alipay' },
    settle_info: {
      settle_period_time: '90d',
      settle_detail_infos: [
        {
          trans_in_type: 'defaultSettle',
          settle_entity_type: 'SecondMerchant',
          settle_entity_id: merchantId,
          amount: '10.05',
        },
      ],
    },
  });
  for (const operation of ['start', 'close', 'refund', 'queryRefund'] as const)
    await expect(ali[operation]({ ...aliPayment, funding: null })).rejects.toThrow();
});
