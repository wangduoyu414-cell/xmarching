import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import zhCN from '../../../messages/zh-CN.json';
import { timeZoneLabel } from './time-zone';

describe('timeZoneLabel（活动时间不显示原始时区字符串）', () => {
  it('Asia/Shanghai 在中文显示“北京时间”，英文显示对应译法（取自 learning.beijingTime）', () => {
    expect(zhCN.learning.beijingTime).toBe('北京时间');
    expect(timeZoneLabel('Asia/Shanghai', 'zh-CN', zhCN.learning.beijingTime)).toBe('北京时间');
    expect(en.learning.beijingTime).toBe('Beijing time');
    expect(timeZoneLabel('Asia/Shanghai', 'en', en.learning.beijingTime)).toBe('Beijing time');
  });

  it('其他时区用当前语言的长名称，不出现 Europe/Berlin 这类原始字符串，也不误报成北京时间', () => {
    const label = timeZoneLabel('Europe/Berlin', 'en', 'Beijing time');
    expect(label).not.toContain('Europe/Berlin');
    expect(label).not.toBe('Beijing time');
    expect(label.trim().length).toBeGreaterThan(0);
  });
});
