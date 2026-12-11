import { describe, expect, it } from 'vitest';
import { regionName } from './region';

describe('regionName（代码 → 省级名称，不认识的给空串）', () => {
  it('认得的省级代码返回名称，大小写不敏感', () => {
    expect(regionName('CN-BJ')).toBe('北京');
    expect(regionName('cn-bj')).toBe('北京');
    expect(regionName('Cn-Sh')).toBe('上海');
    expect(regionName('CN-TW')).toBe('台湾');
    expect(regionName('CN-XJ')).toBe('新疆');
  });

  it('null、undefined、空串与未知代码都返回空串（页面原样不显示）', () => {
    expect(regionName(null)).toBe('');
    expect(regionName(undefined)).toBe('');
    expect(regionName('')).toBe('');
    expect(regionName('CN-XX')).toBe('');
    expect(regionName('BJ')).toBe('');
  });
});
