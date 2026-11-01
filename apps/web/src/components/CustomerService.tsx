'use client';

import { Headset, Mail, MessageCircle, Phone, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import type { CSItem } from '@/lib/types';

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
              <h3 className="mb-2 text-sm font-medium text-ink">{item.name}</h3>
              <ul className="space-y-2 text-sm">
                {item.phone && (
                  <li className="flex items-center gap-3">
                    <Phone className="size-4 text-accent" aria-label={t('phone')} />
                    <a
                      href={`tel:${item.phone.replace(/[^\d+]/g, '')}`}
                      className="text-ink hover:text-navy"
                    >
                      {item.phone}
                    </a>
                  </li>
                )}
                {item.email && (
                  <li className="flex items-center gap-3">
                    <Mail className="size-4 text-accent" aria-label={t('email')} />
                    <a href={`mailto:${item.email}`} className="truncate text-ink hover:text-navy">
                      {item.email}
                    </a>
                  </li>
                )}
                {item.wechatId && (
                  <li className="flex items-center gap-3">
                    <MessageCircle className="size-4 text-accent" aria-label={t('wechat')} />
                    <span className="text-ink">{item.wechatId}</span>
                  </li>
                )}
              </ul>
              <p className="mt-2 text-xs text-muted">{item.workingHours}</p>
            </section>
          ))}
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
