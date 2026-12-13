import { articleFit } from '@xmarching/image-editor/article-fit';
import { clsx } from 'clsx';
import type { ArticleCard } from '@/lib/types';

export function ArticleCover({
  cover,
  placement,
}: {
  cover: ArticleCard['cover'];
  placement: 'lead' | 'tile' | 'detail';
}) {
  if (!cover) return null;
  const full = articleFit(cover.width, cover.height) === 'contain';
  return (
    <div
      className={clsx(
        'relative overflow-hidden',
        placement === 'lead' ? 'aspect-[16/10]' : 'aspect-[2/1]',
        full ? 'bg-navy' : 'bg-navy/10',
        placement === 'detail' &&
          'mb-8 [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]',
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- The catalogue serves public CDN images. */}
      <img
        src={cover.url}
        alt={cover.alt}
        loading={placement === 'detail' ? 'eager' : 'lazy'}
        className={clsx(
          'absolute inset-0 size-full',
          full ? 'object-contain' : 'object-cover',
          !full &&
            placement !== 'detail' &&
            'transition-transform duration-500 group-hover:scale-105',
        )}
      />
    </div>
  );
}
