import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArticleCover } from './ArticleCover';

const photo = { id: 'portrait', url: '/photo.jpg', alt: '人物原照', width: 900, height: 882 };

describe('资讯封面', () => {
  it.each(['lead', 'tile', 'detail'] as const)('%s 位置保留完整人像', (placement) => {
    const html = renderToStaticMarkup(<ArticleCover placement={placement} cover={photo} />);
    expect(html).toContain('object-contain');
    expect(html).not.toContain('scale-105');
  });

  it('宽图铺满，缺少尺寸时保守显示，未配图不留空框', () => {
    const tile = (width: number | null) =>
      renderToStaticMarkup(<ArticleCover placement="tile" cover={{ ...photo, width }} />);
    expect(tile(1176)).toContain('object-cover');
    expect(tile(null)).toContain('object-contain');
    expect(renderToStaticMarkup(<ArticleCover placement="tile" cover={null} />)).toBe('');
  });
});
