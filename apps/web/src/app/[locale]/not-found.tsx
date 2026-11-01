import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('pages');
  return (
    <section className="container-content flex flex-col items-center py-28 text-center">
      <p className="text-6xl font-extrabold text-navy/20">404</p>
      <h1 className="mt-4 text-2xl font-bold text-navy">{t('notFoundTitle')}</h1>
      <p className="mt-3 text-muted">{t('notFoundDesc')}</p>
      <Link
        href="/"
        className="mt-8 rounded bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-dark"
      >
        {t('backHome')}
      </Link>
    </section>
  );
}
