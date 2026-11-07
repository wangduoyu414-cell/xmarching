import { clsx } from 'clsx';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';

/**
 * 栏目标题：码数编号 + 宋体题名 + 西文小标题（英文页面不重复），下方一条码线，
 * 放在 Reveal 里时码线从左向右画出（docs/04 §4“栏目标题”）。
 */
export function SectionTitle({
  title,
  en,
  align = 'left',
  tone = 'dark',
  action,
  yard,
  note,
}: {
  title: string;
  en: string;
  align?: 'left' | 'center';
  tone?: 'dark' | 'light';
  action?: ReactNode;
  /** 码数编号，如 10、20 */
  yard?: number;
  /** 右侧的手写批注（只在大屏显示，纯装饰） */
  note?: string;
}) {
  const showEnglish = useLocale() !== 'en' && en !== title;
  const light = tone === 'light';
  const center = align === 'center';
  return (
    <div
      className={clsx(
        'relative mb-8 flex flex-wrap items-baseline gap-x-4 gap-y-1 pb-4 md:mb-10',
        center && 'justify-center text-center',
      )}
    >
      {yard !== undefined && (
        <span
          aria-hidden="true"
          className={clsx(
            'font-num text-[1.75rem] leading-none tracking-wide',
            light ? 'text-brass-light' : 'text-brass',
          )}
        >
          {String(yard).padStart(2, '0')}
        </span>
      )}
      <h2
        className={clsx(
          'font-serif text-2xl font-bold leading-snug md:text-[1.75rem]',
          light ? 'text-white' : 'text-navy',
        )}
      >
        {title}
      </h2>
      {showEnglish && (
        <span
          lang="en"
          className={clsx(
            'font-display text-base italic md:text-lg',
            light ? 'text-white/60' : 'text-muted',
          )}
        >
          {en}
        </span>
      )}
      {(note || action) && !center && (
        <span className="ml-auto flex items-baseline gap-5">
          {note && (
            <span
              aria-hidden="true"
              className={clsx(
                'hidden font-hand text-xl lg:inline',
                light ? 'text-brass-light' : 'text-brass-dark',
              )}
            >
              {note}
            </span>
          )}
          {action}
        </span>
      )}
      <span
        aria-hidden="true"
        className={clsx(
          'yard-line absolute inset-x-0 bottom-0 h-px',
          light ? 'bg-white/40' : 'bg-navy/70',
        )}
      />
      <span
        aria-hidden="true"
        className={clsx(
          'absolute inset-x-0 bottom-px h-1.5',
          light ? 'yard-ticks-light' : 'yard-ticks',
        )}
      />
    </div>
  );
}
