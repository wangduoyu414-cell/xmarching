'use client';
import { useTranslations } from 'next-intl';
export function AccountPager({
  page,
  total,
  size,
  onChange,
}: {
  page: number;
  total: number;
  size: number;
  onChange: (p: number) => void;
}) {
  const t = useTranslations('accountTools');
  if (page === 1 && total <= size) return null;
  return (
    <nav className="mt-5 flex items-center gap-4">
      <button className="btn btn-outline" disabled={page === 1} onClick={() => onChange(page - 1)}>
        {t('previous')}
      </button>
      <span>
        {page} / {Math.max(page, Math.ceil(total / size))}
      </span>
      <button
        className="btn btn-outline"
        disabled={page * size >= total}
        onClick={() => onChange(page + 1)}
      >
        {t('next')}
      </button>
    </nav>
  );
}
