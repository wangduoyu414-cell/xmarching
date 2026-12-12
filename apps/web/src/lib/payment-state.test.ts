import { describe, expect, it } from 'vitest';
import { receiptMessage, supportedMethods } from './payment-state';

describe('收款回执与报名状态分开', () => {
  it('没有付款记录、付款失败和关闭都不能显示已收到款项', () => {
    expect(receiptMessage(null)).toBeNull();
    for (const status of ['CREATED', 'CLOSED', 'FAILED'] as const)
      expect(receiptMessage({ status, exception: null })).toBeNull();
  });
  it('异常到账单独提示，退款中的状态优先于原异常', () => {
    expect(receiptMessage({ status: 'PAID', exception: null })).toBe('received');
    for (const exception of ['LATE_RECEIPT', 'REFUND_LATE_CLOSED']) {
      expect(receiptMessage({ status: 'PAID', exception })).toBe('lateReceipt');
      expect(receiptMessage({ status: 'REFUNDING', exception })).toBe('refunding');
    }
    expect(receiptMessage({ status: 'REFUNDED', exception: 'LATE_RECEIPT_REFUNDED' })).toBe(
      'refunded',
    );
  });
  it('只提供适配当前设备且已配置的方式，有在途交易时沿用原方式', () => {
    const methods = ['PC', 'NATIVE', 'H5', 'WAP', 'JSAPI', 'PAYPAL', 'unknown'];
    expect(supportedMethods(methods, 'Windows')).toEqual(['PC', 'NATIVE']);
    expect(supportedMethods(methods, 'iPhone')).toEqual(['H5', 'WAP']);
    expect(supportedMethods(methods, 'MicroMessenger')).toEqual(['WAP', 'JSAPI']);
    expect(supportedMethods(methods, 'Android', 'H5')).toEqual(['H5']);
    expect(supportedMethods(methods, 'Android', 'NATIVE')).toEqual([]);
  });
});
