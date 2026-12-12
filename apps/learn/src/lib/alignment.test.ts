import { describe, expect, it } from 'vitest';
import { alignmentOffset } from './alignment';
describe('云合奏对齐拍', () => {
  it('以预备拍第一拍为零点', () => expect(alignmentOffset([2.25], 0.75, 4)).toBe(0));
  it('拍手晚 200 毫秒应剪掉开头', () => expect(alignmentOffset([2.45], 0.75, 4)).toBe(-200));
  it('拍早了在开头补静音', () => expect(alignmentOffset([2.1], 0.75, 4)).toBe(150));
  it('缺拍和半拍外的演奏声都不提供建议', () => {
    expect(alignmentOffset([], 0.75, 4)).toBeNull();
    expect(alignmentOffset([1.5, 2.63, 3, NaN], 0.75, 4)).toBeNull();
  });
  it('双击选离目标拍最近的声音', () => expect(alignmentOffset([1.98, 2.36], 0.75, 4)).toBe(-110));
});
