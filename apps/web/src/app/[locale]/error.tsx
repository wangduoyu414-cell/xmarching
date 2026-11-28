'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { SystemIllustration } from '@/components/brand/SystemIllustration';
import { Link } from '@/i18n/navigation';

/** 页面出错“暂停演奏”（docs/04 §4）：停摆的节拍器，可以重试或回首页（多是后端暂时不可用） */
export default function ErrorPage({ error, retry }: { error: Error; retry: () => void }) {
  const t = useTranslations('pages');
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section className="container-content flex flex-col items-center py-20 text-center md:py-28">
      <SystemIllustration name="paused" className="size-28" />
      <h1 className="mt-6 font-serif text-3xl font-bold text-navy">{t('errorTitle')}</h1>
      <p className="mt-3 max-w-md text-muted">{t('errorDesc')}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={retry} className="btn btn-flag">
          {t('retry')}
        </button>
        <Link href="/" className="btn btn-ghost">
          {t('backHome')}
        </Link>
      </div>
    </section>
  );
}
