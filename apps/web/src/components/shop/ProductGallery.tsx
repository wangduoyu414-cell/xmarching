'use client';

import { clsx } from 'clsx';
import { useState } from 'react';
import type { Image } from '@/lib/types';
import { ProductImagePlaceholder } from './ProductImagePlaceholder';

/** 商品图：大图 + 缩略图，点缩略图换大图 */
export function ProductGallery({
  images,
  name,
  landscape = false,
}: {
  images: Image[];
  name: string;
  landscape?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const available = images.filter((image) => !failed.includes(image.id));
  const current = available[index] ?? available[0];
  if (!current) return <ProductImagePlaceholder compact />;
  return (
    <div className="product-gallery">
      <div
        className={clsx(
          'max-h-[min(60svh,36rem)] overflow-hidden card',
          landscape ? 'aspect-[3/2] w-full' : 'aspect-square',
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN */}
        <img
          src={current.url}
          loading={landscape ? 'lazy' : undefined}
          decoding="async"
          alt={current.alt || name}
          onError={() => {
            setFailed((previous) => [...previous, current.id]);
            setIndex(0);
          }}
          className="size-full object-contain"
        />
      </div>
      {available.length > 1 && (
        <ul className="mt-3 grid grid-cols-5 gap-2">
          {available.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                onClick={(event) => {
                  setIndex(i);
                  const gallery = event.currentTarget.closest('.product-gallery');
                  if (!gallery) return;
                  const rect = gallery.getBoundingClientRect();
                  if (
                    rect.height <= window.innerHeight - 88 &&
                    (rect.top < 80 || rect.bottom > window.innerHeight)
                  ) {
                    gallery.scrollIntoView({ block: 'center', behavior: 'instant' });
                  }
                }}
                aria-current={i === index}
                aria-label={`${name} · ${i + 1} / ${available.length}`}
                className={clsx(
                  'block aspect-square w-full overflow-hidden border-2 transition-colors',
                  i === index ? 'border-accent' : 'border-transparent hover:border-line',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN */}
                <img
                  src={image.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-contain"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
