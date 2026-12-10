import { describe, expect, it } from 'vitest';
import { greeting, greetingForHour } from './learn';

describe('greetingForHour', () => {
  it.each([
    [0, '夜深了'],
    [4, '夜深了'],
    [5, '早上好'],
    [10, '早上好'],
    [11, '中午好'],
    [12, '中午好'],
    [13, '下午好'],
    [17, '下午好'],
    [18, '晚上好'],
    [23, '晚上好'],
  ])('%i 点 → %s', (hour, expected) => {
    expect(greetingForHour(hour)).toBe(expected);
  });
});

describe('greeting', () => {
  it('按传入时间的本地小时取问候（与 greetingForHour 一致）', () => {
    const now = new Date(2026, 11, 10, 9, 30);
    expect(greeting(now)).toBe(greetingForHour(9));
    expect(greeting(now)).toBe('早上好');
  });
});
