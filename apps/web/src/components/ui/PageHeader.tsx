import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { DrillX } from '../brand/DrillX';

/**
 * 二级页面页头（日场）：白底，黑体粗体题名 + 灰色西文小标题，右侧是点阵站成的 X，
 * 下沿是码线刻度。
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
  /** 题名上方的小字，如赛季年份；队伍页在这里放国旗和地区 */
  kicker?: ReactNode;
}) {
  // 英文页面、或标题本身就是英文（内容回落到英文）时不再重复英文小标题
  const showEnglish = useLocale() !== 'en' && !!en && en !== title;
  return (
    <section className="relative overflow-hidden bg-card text-navy">
      <DrillX className="pointer-events-none absolute -right-6 top-1/2 hidden h-[120%] -translate-y-1/2 text-navy/10 md:block" />
      <div className="container-content relative py-12 md:py-16">
        {kicker && (
          <p className="mb-3 font-num text-sm font-semibold tracking-[0.3em] text-faint">
            {kicker}
          </p>
        )}
        <h1 className="max-w-4xl font-serif text-3xl font-bold leading-tight md:text-[2.75rem]">
          {title}
        </h1>
        {showEnglish && (
          <p lang="en" className="mt-2 text-base text-faint">
            {en}
          </p>
        )}
        {subtitle && (
          <p className="mt-5 max-w-2xl text-sm leading-relaxed text-muted md:text-base">
            {subtitle}
          </p>
        )}
      </div>
      <div aria-hidden="true" className="yard-ruler h-2.5" />
    </section>
  );
}
