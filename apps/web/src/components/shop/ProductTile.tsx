import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ProductCard } from '@/lib/types';
import { FlagTag } from '../brand/FlagTag';
import { Price } from '../Price';
import { ProductImagePlaceholder } from './ProductImagePlaceholder';

/** 商品卡：方图、角标三角旗、分类、宋体名称、黄铜价格（按所选币种），无货时压一条“已售罄” */
export function ProductTile({ product }: { product: ProductCard }) {
  const t = useTranslations('shop');
  return (
    <Link
      href={`/shop/${product.slug}`}
      className="shop-tile group flex h-full min-w-0 flex-col [overflow-wrap:anywhere]"
    >
      <span className="relative block aspect-square overflow-hidden bg-surface">
        {product.cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- 商品图来自 CDN
          <img
            src={product.cover.url}
            alt={product.cover.alt || product.name}
            loading="lazy"
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <ProductImagePlaceholder />
        )}
        {product.badges.length > 0 && (
          <span className="absolute left-0 top-3 flex flex-col items-start gap-1.5">
            {product.badges.map((badge, index) => (
              <FlagTag key={badge} tone={index % 2 ? 'yellow' : 'red'}>
                {badge}
              </FlagTag>
            ))}
          </span>
        )}
        {!product.inStock && (
          <span className="absolute inset-x-0 bottom-0 bg-navy-deep/80 py-1 text-center text-xs tracking-widest text-white">
            {t('soldOut')}
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col p-3 sm:p-4">
        <span className="text-xs text-muted">{product.category.name}</span>
        <span className="mt-1 text-balance font-serif font-bold leading-snug text-ink group-hover:text-navy">
          {product.name}
        </span>
        <span className="mt-auto flex flex-wrap items-baseline gap-1 pt-3">
          {product.hasMultiplePrices && <span className="text-xs text-muted">{t('from')}</span>}
          <Price price={product.price} className="font-num text-xl text-brass-dark" />
        </span>
      </span>
    </Link>
  );
}
