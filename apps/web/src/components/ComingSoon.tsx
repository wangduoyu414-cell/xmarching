import { Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { PageHeader } from './ui/PageHeader';

/** 接口还没完成的页面：先放标题条和说明，接口完成后替换成正式页面 */
export function ComingSoon({
  title,
  en,
  subtitle,
}: {
  title: string;
  en: string;
  subtitle?: string;
}) {
  const t = useTranslations('pages');
  return (
    <>
      <PageHeader title={title} en={en} subtitle={subtitle} />
      <section className="container-content flex flex-col items-center py-24 text-center">
        <Clock className="size-10 text-navy/40" aria-hidden="true" />
        <h2 className="mt-5 text-xl font-bold text-navy">{t('comingTitle')}</h2>
        <p className="mt-3 max-w-md text-muted">{t('comingDesc')}</p>
        <Link
          href="/"
          className="mt-8 rounded border border-navy px-5 py-2.5 text-sm font-semibold text-navy hover:bg-navy hover:text-white"
        >
          {t('backHome')}
        </Link>
      </section>
    </>
  );
}
