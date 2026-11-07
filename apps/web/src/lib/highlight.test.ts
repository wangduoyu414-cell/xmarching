import { describe, expect, it } from 'vitest';
import { highlightParts } from './highlight';

describe('highlightParts', () => {
  it('拆出命中的词', () => {
    expect(highlightParts('欧洲<mark>行进</mark>艺术')).toEqual([
      { text: '欧洲', hit: false },
      { text: '行进', hit: true },
      { text: '艺术', hit: false },
    ]);
  });

  it('还原转义，不把文字当标签', () => {
    expect(highlightParts('&lt;b&gt;A &amp; <mark>B</mark>&#39;s')).toEqual([
      { text: '<b>A & ', hit: false },
      { text: 'B', hit: true },
      { text: "'s", hit: false },
    ]);
  });
});
