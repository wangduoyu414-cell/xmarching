'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'radix-ui';
import type { ReactNode } from 'react';

/** 对话框。dismissible=false 时不能用 Esc、点遮罩或关闭按钮关掉（如必须同意的协议） */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  dismissible = true,
  children,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  dismissible?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('form');
  return (
    <Dialog.Root open={open} onOpenChange={dismissible ? onOpenChange : undefined}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45" />
        <Dialog.Content
          onEscapeKeyDown={(event) => !dismissible && event.preventDefault()}
          onPointerDownOutside={(event) => !dismissible && event.preventDefault()}
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-lg bg-white px-4 pb-5 shadow-xl [overflow-wrap:anywhere] sm:px-6 sm:pb-6"
        >
          <div className="sticky top-0 z-10 mb-4 flex items-center justify-between gap-4 border-b border-line bg-white py-2">
            <Dialog.Title className="text-lg font-bold text-navy">{title}</Dialog.Title>
            {dismissible && (
              <Dialog.Close
                className="-mr-2 grid size-11 shrink-0 place-items-center rounded text-muted hover:text-ink"
                aria-label={t('close')}
              >
                <X className="size-5" aria-hidden="true" />
              </Dialog.Close>
            )}
          </div>
          {description ? (
            <Dialog.Description className="mb-5 text-sm leading-relaxed text-muted">
              {description}
            </Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{title}</Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
