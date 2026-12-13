import { describe, expect, it } from 'vitest';
import originals from '../../messages/zh-CN.json';
import { applyWebsite, websiteMetadata, websiteImageSource } from './website';
import { websiteReader } from './website-reader';
import { createTranslator } from 'next-intl';

describe('website publication', () => {
  it('isolates timelines by page and ignores malformed nodes or links', () => {
    const node = { year: '', title: 'Origin', text: 'A {literal}' };
    const merged = applyWebsite(originals, [
      { slot: 'home.storyNodes', value: { nodes: [node, { ...node, year: '2030' }] } },
      { slot: 'about.storyNodes', value: { nodes: [{ ...node, year: 'bad' }] } },
      { slot: 'about.story.y2008.title', value: { text: 'Preserved' } },
      {
        slot: 'home.partnerEvent',
        value: { eventId: '01M6VFPS1MEVTE4K8NN3WN46BN', eventSlug: '../../bad' },
      },
    ]);
    const read = websiteReader(createTranslator({ locale: 'zh-CN', messages: merged }));
    expect(read.raw('home.storyNodes.count')).toBe('2');
    expect(read.raw('home.storyNodes.0.text')).toBe('A {literal}');
    expect(read.raw('home.storyNodes.1.year')).toBe('2030');
    expect(read.raw('about.storyNodes.count')).toBeUndefined();
    expect(read.raw('about.story.y2008.title')).toBe('Preserved');
    expect(read.raw('home.partnerEvent.slug')).toBeUndefined();
  });
  it('uses a single-position override, then site defaults, then originals', () => {
    const site = {
      seo: { title: 'Site', description: 'Summary', keywords: 'keyword' },
      favicon: { url: 'https://example.org/site.png' },
    };
    const merged = applyWebsite(originals, [
      { slot: 'meta.title', value: { text: 'Position' } },
      { slot: 'image.meta.favicon', value: { url: 'https://example.org/position.png' } },
    ]);
    const read = websiteReader(createTranslator({ locale: 'zh-CN', messages: merged }));
    const meta = websiteMetadata(read.raw, site, originals.meta);
    expect(meta).toEqual({
      title: 'Position',
      description: 'Summary',
      keywords: 'keyword',
      icon: 'https://example.org/position.png',
    });
    expect(websiteMetadata(() => undefined, site, originals.meta)).toMatchObject({
      title: 'Site',
      icon: site.favicon.url,
    });
    expect(
      websiteMetadata(
        () => undefined,
        { seo: { title: '', description: ' ', keywords: '' }, favicon: null },
        originals.meta,
      ),
    ).toMatchObject({ ...originals.meta, icon: '/icon.svg' });
    const image = (failed: string[]) =>
      websiteImageSource(meta.icon, site.favicon.url, '/brand/logo.png', failed);
    expect(image([])).toBe(meta.icon);
    expect(image([meta.icon])).toBe(site.favicon.url);
    expect(image([meta.icon, site.favicon.url])).toBe('/brand/logo.png');
  });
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
