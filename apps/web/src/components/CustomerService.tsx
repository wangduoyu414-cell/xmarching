'use client';

import { Headset, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import type { CSItem } from '@/lib/types';
import { ServiceContact } from './ServiceContact';

/** 右下角客服浮窗（项目规划 §3.3 第 10 项） */
export function CustomerService({ items }: { items: CSItem[] }) {
  const t = useTranslations('cs');
  if (items.length === 0) return null;
  return (
    <Popover.Root>
      <Popover.Trigger
        className="fixed bottom-5 right-5 z-30 grid size-13 place-items-center rounded-full bg-navy text-white shadow-lg transition-colors hover:bg-navy-dark md:bottom-8 md:right-8"
        aria-label={t('open')}
      >
        <Headset className="size-6" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={12}
          className="z-40 max-h-[70vh] w-72 overflow-y-auto rounded-lg border border-line bg-white p-5 shadow-card"
        >
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold text-navy">{t('title')}</p>
            <Popover.Close
              className="rounded p-1 text-muted hover:text-ink"
              aria-label={t('close')}
            >
              <X className="size-4" aria-hidden="true" />
            </Popover.Close>
          </div>
          {items.map((item) => (
            <section
              key={item.id}
              className="border-t border-line py-3 first-of-type:border-t-0 first-of-type:pt-0"
            >
              <ServiceContact item={item} />
            </section>
          ))}
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
