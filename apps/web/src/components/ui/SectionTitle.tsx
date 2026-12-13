import { websiteReader } from '@/i18n/website-reader';
import { clsx } from 'clsx';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/**
 * 栏目标题：黑体粗体题名 + 灰色西文小标题（英文页面不重复），右侧可放码线链接，下方一条码线，
 * 放在 Reveal 里时码线从左向右画出。
 */
export function SectionTitle({
  title,
  en: originalEn,
  captionSlot,
  align = 'left',
  tone = 'dark',
  action,
}: {
  title: string;
  en: string;
  captionSlot?: string;
  align?: 'left' | 'center';
  tone?: 'dark' | 'light';
  action?: ReactNode;
}) {
  const slots = websiteReader(useTranslations());
  const en = captionSlot ? slots.text('captions.' + captionSlot, originalEn) : originalEn;
  const showEnglish = useLocale() !== 'en' && en !== title;
  const light = tone === 'light';
  const center = align === 'center';
  return (
    <div
      className={clsx(
        'edition-heading relative mb-8 flex flex-wrap items-baseline gap-x-4 gap-y-1 pb-4 md:mb-10',
        light && 'edition-heading-light',
        center && 'justify-center text-center',
      )}
    >
      <h2
        className={clsx(
          'min-w-0 font-serif text-2xl font-bold leading-snug [overflow-wrap:anywhere] md:text-[1.75rem]',
          light ? 'text-white' : 'text-navy',
        )}
      >
        {title}
      </h2>
      {showEnglish && (
        <span
          lang="en"
          className={clsx(
            'edition-english min-w-0 font-num text-sm font-semibold uppercase [overflow-wrap:anywhere]',
            light ? 'text-white/80' : 'text-faint',
          )}
        >
          {en}
        </span>
      )}
      {action && !center && (
        <span className="ml-auto flex min-w-0 flex-wrap items-baseline gap-5 [overflow-wrap:anywhere]">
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
