import { describe, expect, it } from 'vitest';
import {
  checkoutSelection,
  matchesAddress,
  matchesCheckout,
  shippingSnapshot,
} from './purchase-selection';

describe('单件商品下单', () => {
  const sku = 'A'.repeat(26);
  it('保留购买数量，不把无效参数转换为另一个订单', () => {
    const params = (extra: string) => new URLSearchParams('sku=' + sku + extra);
    expect(checkoutSelection(params(''))).toEqual({ skuId: sku, quantity: 1 });
    expect(checkoutSelection(params('&qty=99'))).toEqual({ skuId: sku, quantity: 99 });
    for (const extra of [
      '&qty=0',
      '&qty=100',
      '&qty=1.5',
      '&qty=3x',
      '&qty=1&qty=2',
      '&sku=' + sku,
    ])
      expect(checkoutSelection(params(extra))).toBeUndefined();
    expect(checkoutSelection(new URLSearchParams('sku=short'))).toBeUndefined();
  });

  it('报价必须与本次选购的唯一规格及数量一致', () => {
    const item = { skuId: sku, quantity: 2 };
    expect(matchesCheckout([item], sku, 2)).toBe(true);
    expect(matchesCheckout([item], sku, 1)).toBe(false);
    expect(matchesCheckout([item], 'B'.repeat(26), 2)).toBe(false);
    expect(matchesCheckout([], sku, 2)).toBe(false);
    expect(matchesCheckout([item, item], sku, 2)).toBe(false);
  });

  it('已选地址按收件信息复核，提交已确认的独立副本', () => {
    const selected = {
      id: 'A'.repeat(26),
      isDefault: true,
      receiverName: '收件人',
      phone: { countryCode: '+86', number: '13800000000' },
      country: 'CN',
      province: '上海',
      city: '上海',
      addressLine: '测试路 1 号',
    };
    expect(matchesAddress(selected, [{ ...selected, isDefault: false }])).toBe(true);
    expect(matchesAddress(selected, [])).toBe(false);
    for (const patch of [
      { id: 'B'.repeat(26) },
      { receiverName: '其他收件人' },
      { phone: { ...selected.phone, number: '13800000001' } },
      { addressLine: '测试路 2 号' },
      { district: '浦东新区' },
      { postcode: '200000' },
    ])
      expect(matchesAddress(selected, [{ ...selected, ...patch }])).toBe(false);
    const snapshot = shippingSnapshot(selected);
    selected.phone.number = '13800000002';
    expect(snapshot.phone.number).toBe('13800000000');
    expect(snapshot).not.toHaveProperty('id');
    expect(snapshot).not.toHaveProperty('isDefault');
  });
});
