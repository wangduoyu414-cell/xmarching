'use client';

import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { Link } from '@/i18n/navigation';

/** 页面出错（多是后端暂时不可用）：说明情况，可以重试或回首页 */
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('pages');
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section className="container-content flex flex-col items-center py-24 text-center">
      <AlertTriangle className="size-10 text-accent/70" aria-hidden="true" />
      <h1 className="mt-5 text-xl font-bold text-navy">{t('errorTitle')}</h1>
      <p className="mt-3 max-w-md text-muted">{t('errorDesc')}</p>
      <div className="mt-8 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-dark"
        >
          {t('retry')}
        </button>
        <Link
          href="/"
          className="rounded border border-navy px-5 py-2.5 text-sm font-semibold text-navy hover:bg-navy hover:text-white"
        >
          {t('backHome')}
        </Link>
      </div>
    </section>
  );
}
