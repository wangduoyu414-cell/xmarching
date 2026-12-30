'use client';

import { Headset, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import type { CSItem } from '@/lib/types';
import { Link } from '@/i18n/navigation';
import { useSite } from './providers/AppProviders';
import { ServiceContact } from './ServiceContact';

/** 窄屏将入口收进固定页头，避免遮住播放器和表单操作。 */
export function CustomerService({ items, inline }: { items: CSItem[]; inline: boolean }) {
  const t = useTranslations('cs');
  const messages = useSite().features.messages;
  const me = useTranslations('me');
  if (!messages && items.length === 0) return null;
  return (
    <Popover.Root>
      <Popover.Trigger
        className={
          inline
            ? 'customer-inline grid size-11 shrink-0 place-items-center rounded text-ink hover:text-navy'
            : 'customer-floating fixed bottom-3 right-3 z-30 grid size-11 place-items-center rounded-full bg-navy text-white shadow-lg transition-colors hover:bg-navy-dark sm:bottom-5 sm:right-5 sm:size-13 md:bottom-8 md:right-8'
        }
        aria-label={t('open')}
      >
        <Headset className={inline ? 'size-5' : 'size-6'} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={inline ? 'bottom' : 'top'}
          collisionPadding={12}
          align="end"
          sideOffset={12}
          aria-label={t('title')}
          className="z-40 max-h-[min(75dvh,var(--radix-popover-content-available-height))] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-lg border border-line bg-white px-4 pb-4 shadow-card [overflow-wrap:anywhere]"
        >
          <div className="sticky top-0 z-10 mb-3 flex items-center justify-between border-b border-line bg-white py-1">
            <p className="font-semibold text-navy">{t('title')}</p>
            <Popover.Close
              className="grid size-11 place-items-center rounded text-muted hover:text-ink"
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
          {messages && (
            <Popover.Close asChild>
              <Link href="/me/messages" className="btn btn-navy w-full">
                {me('messages')}
              </Link>
            </Popover.Close>
          )}
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
