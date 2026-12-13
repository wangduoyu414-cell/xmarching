import { ImageOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

/** 没有商品实拍时，仅显示图像状态，避免将装饰图误认为商品。 */
export function ProductImagePlaceholder({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('shop');
  return (
    <span
      className={
        compact
          ? 'mt-4 inline-flex items-center gap-2 text-sm text-muted'
          : 'flex size-full flex-col items-center justify-center gap-2 bg-surface px-3 text-center text-sm text-muted [overflow-wrap:anywhere]'
      }
    >
      <ImageOff
        className={compact ? 'size-4 shrink-0 text-faint' : 'size-7 text-faint'}
        strokeWidth={1.5}
        aria-hidden="true"
      />
      {t('imagePending')}
    </span>
  );
}
