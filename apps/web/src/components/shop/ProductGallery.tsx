'use client';

import { clsx } from 'clsx';
import { useState } from 'react';
import type { Image } from '@/lib/types';
import { ProductImagePlaceholder } from './ProductImagePlaceholder';

/** 商品图：大图 + 缩略图，点缩略图换大图 */
export function ProductGallery({ images, name }: { images: Image[]; name: string }) {
  const [index, setIndex] = useState(0);
  const current = images[index] ?? images[0];
  if (!current) return <ProductImagePlaceholder compact />;
  return (
    <div>
      <div className="aspect-square overflow-hidden card">
        {/* eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN */}
        <img src={current.url} alt={current.alt || name} className="size-full object-cover" />
      </div>
      {images.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2">
          {images.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === index}
                aria-label={`${i + 1} / ${images.length}`}
                className={clsx(
                  'block aspect-square w-full overflow-hidden border-2 transition-colors',
                  i === index ? 'border-accent' : 'border-transparent hover:border-line',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN */}
                <img src={image.url} alt="" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
