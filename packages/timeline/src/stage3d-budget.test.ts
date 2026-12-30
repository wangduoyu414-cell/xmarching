import { describe, expect, it } from 'vitest';
import { stagePixelRatio } from './stage3d';

describe('舞台绘制缓冲区', () => {
  it('四人队形在手机横竖屏保留双倍精度', () => {
    expect(stagePixelRatio(390, 352, 3, 4)).toBe(2);
    expect(stagePixelRatio(560, 330, 3, 4)).toBe(2);
    expect(stagePixelRatio(560, 330, 1.25, 4)).toBe(1.25);
  });
  it('高像素比桌面避免为大队形重复超采样，保留至少一个物理像素', () => {
    const pixels = (count: number) => {
      const ratio = stagePixelRatio(1140, 500, 2, count);
      return Math.floor(1140 * ratio) * Math.floor(500 * ratio);
    };
    expect(pixels(1)).toBeLessThanOrEqual(1920 * 1080);
    expect(pixels(96)).toBeLessThanOrEqual(1280 * 720);
    expect(pixels(96)).toBeLessThan(pixels(4));
    expect(stagePixelRatio(1920, 1080, 2, 96)).toBe(1);
    expect(stagePixelRatio(1920, 1080, 1, 96)).toBe(1);
  });
});
