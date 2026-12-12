'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { Button } from './form';

/** Keep the rest of an event or archive readable when one supporting request fails. */
export function SectionRetry({ label }: { label: string }) {
  const router = useRouter();
  const t = useTranslations('pages');
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 py-4 text-sm">
      <span className="font-semibold text-navy">{label}</span>
      <span className="text-muted">{t('errorDesc')}</span>
      <Button
        variant="outline"
        loading={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {t('retry')}
      </Button>
    </div>
  );
}
