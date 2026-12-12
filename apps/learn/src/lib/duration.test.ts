import { expect, it } from 'vitest';
import { minutes } from './learn';
it('短课保留秒数，未就绪不虚报时长', () => {
  expect(minutes(undefined)).toBe('');
  expect(minutes(10)).toBe('10 秒');
  expect(minutes(60)).toBe('1 分钟');
  expect(minutes(95)).toBe('1 分 35 秒');
  expect(minutes(3600)).toBe('1 小时');
});
