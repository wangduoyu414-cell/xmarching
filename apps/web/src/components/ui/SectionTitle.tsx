import { clsx } from 'clsx';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';

/**
 * 区块标题：当前语言主标题 + 英文小标题（英文页面只显示英文），下方红色短线（协作文档 §2.1）。
 */
export function SectionTitle({
  title,
  en,
  align = 'left',
  tone = 'dark',
  action,
}: {
  title: string;
  en: string;
  align?: 'left' | 'center';
  tone?: 'dark' | 'light';
  action?: ReactNode;
}) {
  const showEnglish = useLocale() !== 'en';
  const center = align === 'center';
  return (
    <div
      className={clsx(
        'mb-8 flex gap-3 md:mb-10',
        center
          ? 'justify-center text-center'
          : 'flex-col items-start sm:flex-row sm:items-end sm:justify-between sm:gap-4',
      )}
    >
      <div className={clsx(center && 'flex flex-col items-center')}>
        <h2
          className={clsx(
            'text-2xl font-bold md:text-3xl',
            tone === 'light' ? 'text-white' : 'text-navy',
          )}
        >
          {title}
          {showEnglish && (
            <span
              className={clsx(
                'mt-1 block text-lg font-semibold sm:mt-0 sm:ml-2 sm:inline sm:text-[length:inherit]',
                tone === 'light' ? 'text-white/60' : 'text-navy/70',
              )}
            >
              <span aria-hidden="true" className="hidden sm:inline">
                /
              </span>
              <span lang="en">{en}</span>
            </span>
          )}
        </h2>
        <span className="mt-3 block h-1 w-12 bg-accent" aria-hidden="true" />
      </div>
      {action && !center && <div className="shrink-0 sm:pb-3">{action}</div>}
    </div>
  );
}
