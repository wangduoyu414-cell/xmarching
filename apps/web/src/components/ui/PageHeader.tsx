import { useLocale } from 'next-intl';

/** 二级页面顶部藏青色标题条：“关于我们 / About Us” + 副标题（设计稿“关于我们”页） */
export function PageHeader({
  title,
  en,
  subtitle,
}: {
  title: string;
  en: string;
  subtitle?: string;
}) {
  const showEnglish = useLocale() !== 'en';
  return (
    <section className="bg-navy text-white">
      <div className="container-content py-14 text-center md:py-20">
        <h1 className="text-3xl font-bold tracking-wide md:text-4xl">
          {title}
          {showEnglish && (
            <span className="font-semibold text-white/80">
              {' '}
              <span aria-hidden="true">/</span> <span lang="en">{en}</span>
            </span>
          )}
        </h1>
        {subtitle && <p className="mt-4 text-sm text-white/75 md:text-base">{subtitle}</p>}
      </div>
    </section>
  );
}
