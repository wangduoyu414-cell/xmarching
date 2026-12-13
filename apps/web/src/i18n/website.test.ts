import { describe, expect, it } from 'vitest';
import originals from '../../messages/zh-CN.json';
import { applyWebsite } from './website';
import { websiteReader } from './website-reader';
import { createTranslator } from 'next-intl';

describe('website publication', () => {
  it('retains immutable originals and separates shared placements', () => {
    expect(applyWebsite(originals, [])).toBe(originals);
    const entries = [
      { slot: 'home.storyTitle', value: { text: '新标题' } },
      { slot: 'nav.experts', value: { text: '新导航' } },
      { slot: 'home.tileEn.events', value: { text: 'Season {year}' } },
      {
        slot: 'image.home.baseHall',
        value: { url: 'https://static.example/hall.webp', alt: '排练厅' },
      },
    ];
    const merged = applyWebsite(originals, entries);
    const read = websiteReader(createTranslator({ locale: 'zh-CN', messages: merged }));
    expect(merged.home.storyTitle).toBe('新标题');
    expect(read.raw('about.storyTitle')).toBe(originals.home.storyTitle);
    expect(read.raw('home.tile.experts')).toBe(originals.nav.experts);
    expect(read.raw('footer.quick.experts')).toBe(originals.nav.experts);
    expect(read.raw('image.home.baseHall.alt')).toBe('排练厅');
    expect(read.raw('image.education.photoHall.src')).toBeUndefined();
    expect(read.text('home.tileEn.events', '', { year: 2026 })).toBe('Season 2026');
    expect(originals.home.storyTitle).not.toBe(merged.home.storyTitle);
    expect(originals).not.toHaveProperty('image.home.baseHall');
  });
  it('does not introduce unsafe paths or executable links', () => {
    const result = applyWebsite(originals, [
      { slot: 'home.__proto__.unwanted', value: { text: 'value' } },
      { slot: 'image.home.events', value: { url: 'javascript:void(0)' } },
    ]);
    expect({}).not.toHaveProperty('unwanted');
    expect(result).not.toHaveProperty('image.home.events');
  });
});
