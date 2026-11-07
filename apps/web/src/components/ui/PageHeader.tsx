import { useLocale } from 'next-intl';
import { DrillX } from '../brand/DrillX';

/**
 * 二级页面页头：夜场蓝底 + 码线 + 宋体题名 + 西文小标题，右侧是点阵站成的 X，
 * 下沿是码线刻度（docs/04 §4）。
 */
export function PageHeader({
  title,
  en,
  subtitle,
  kicker,
}: {
  title: string;
  en: string;
  subtitle?: string;
  /** 题名上方的小字，如赛季年份 */
  kicker?: string;
}) {
  // 英文页面、或标题本身就是英文（内容回落到英文）时不再重复英文小标题
  const showEnglish = useLocale() !== 'en' && !!en && en !== title;
  return (
    <section className="relative overflow-hidden bg-navy-deep bg-yard text-white">
      <DrillX className="pointer-events-none absolute -right-6 top-1/2 hidden h-[120%] -translate-y-1/2 text-brass/35 md:block" />
      <div className="container-content relative py-14 md:py-20">
        {kicker && (
          <p className="mb-3 font-num text-sm tracking-[0.3em] text-brass-light">{kicker}</p>
        )}
        <h1 className="max-w-4xl font-serif text-3xl font-bold leading-tight md:text-[2.75rem]">
          {title}
        </h1>
        {showEnglish && (
          <p lang="en" className="mt-2 font-display text-lg italic text-brass-light md:text-xl">
            {en}
          </p>
        )}
        {subtitle && (
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-white/75 md:text-base">
            {subtitle}
          </p>
        )}
      </div>
      <div aria-hidden="true" className="yard-ruler-light h-2.5" />
    </section>
  );
}
