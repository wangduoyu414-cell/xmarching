import { describe, expect, it } from 'vitest';
import { anchorActive, formatShape, parseShape, type Shape } from './shapes';

const roundTrips: { text: string; shape: Shape }[] = [
  {
    text: 'circle 100 200 30',
    shape: { kind: 'circle', x: 100, y: 200, r: 30 },
  },
  {
    text: 'arrow 10 20 300 400',
    shape: { kind: 'arrow', x1: 10, y1: 20, x2: 300, y2: 400 },
  },
  {
    text: 'line 0 500 1000 500',
    shape: { kind: 'line', x1: 0, y1: 500, x2: 1000, y2: 500 },
  },
  {
    text: 'path 10 20 30 40 50 60',
    shape: {
      kind: 'path',
      points: [
        [10, 20],
        [30, 40],
        [50, 60],
      ],
    },
  },
];

describe('parseShape / formatShape', () => {
  it.each(roundTrips)('$text 解析与格式化往返一致', ({ text, shape }) => {
    expect(parseShape(text)).toEqual(shape);
    expect(formatShape(shape)).toBe(text);
    expect(parseShape(formatShape(shape))).toEqual(shape);
  });

  it.each([
    '',
    'circle 10 20',
    'circle 10 nope 30',
    'circle Infinity 20 30',
    'arrow 10 20 30',
    'line 10 20 30 40 50',
    'path 10 20',
    'path 10 20 30',
    'rectangle 0 0 10 10',
  ])('非法输入 %j 返回 null', (text) => {
    expect(parseShape(text)).toBeNull();
  });
});

describe('anchorActive', () => {
  it('startMs 与 endMs 均为包含边界，区间外不激活', () => {
    const anchor = { startMs: 1000, endMs: 3000 };

    expect(anchorActive(anchor, 999)).toBe(false);
    expect(anchorActive(anchor, 1000)).toBe(true);
    expect(anchorActive(anchor, 2000)).toBe(true);
    expect(anchorActive(anchor, 3000)).toBe(true);
    expect(anchorActive(anchor, 3001)).toBe(false);
  });

  it('未提供 endMs 时，在 startMs 后 2000ms 的包含边界结束', () => {
    const anchor = { startMs: 500 };

    expect(anchorActive(anchor, 499)).toBe(false);
    expect(anchorActive(anchor, 500)).toBe(true);
    expect(anchorActive(anchor, 2500)).toBe(true);
    expect(anchorActive(anchor, 2501)).toBe(false);
  });
});
