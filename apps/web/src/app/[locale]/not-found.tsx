import { useTranslations } from 'next-intl';
import { Regroup } from '@/components/brand/Regroup';

/** 404“队形走散了”（docs/04 §4）：散落的点阵，点“归队”聚回 X 后回到首页 */
export default function NotFound() {
  const t = useTranslations('pages');
  return (
    <section className="container-content flex flex-col items-center py-20 text-center md:py-28">
      <p className="font-num text-sm tracking-[0.4em] text-brass-dark">404</p>
      <h1 className="mt-3 font-serif text-3xl font-bold text-navy">{t('notFoundTitle')}</h1>
      <p className="mt-3 max-w-md text-muted">{t('notFoundDesc')}</p>
      <div className="mt-12">
        <Regroup label={t('regroup')} />
      </div>
    </section>
  );
}
