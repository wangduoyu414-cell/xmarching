import { describe, expect, it } from 'vitest';
import { isAvailable, canPay } from './features';

const available = { key: 'companion', available: true };
const unavailable = { key: 'im', available: false };

it('支付通道不可用仍可浏览作品，不能发起收费购买', () => {
  expect(canPay(undefined, 'learning')).toBe(false);
  expect(canPay([{ key: 'learning', available: true }], 'learning')).toBe(true);
  const market = { key: 'market', available: true, missingProviders: ['PAYMENT' as const] };
  expect(isAvailable([market], 'market')).toBe(true);
  expect(canPay([market], 'market')).toBe(false);
});

describe('isAvailable', () => {
  it('服务端明确 available === true 时可用', () => {
    expect(isAvailable([available], 'companion')).toBe(true);
  });

  it('服务端明确 available === false 时不可用（开关没开或外部服务没接通）', () => {
    expect(isAvailable([unavailable], 'im')).toBe(false);
    expect(isAvailable([available, unavailable], 'im')).toBe(false);
  });

  it('列表里没有这个 key 时当作可用（保持现状，服务端仍会拦）', () => {
    expect(isAvailable([available], 'live')).toBe(true);
  });

  it('列表为空、还没返回或请求失败时当作可用，不因抖动藏掉入口', () => {
    expect(isAvailable([], 'companion')).toBe(true);
    expect(isAvailable(undefined, 'companion')).toBe(true);
    expect(isAvailable(null, 'companion')).toBe(true);
  });
});
