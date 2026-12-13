import { websiteReader } from '@/i18n/website-reader';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DrillX } from '../brand/DrillX';

/**
 * 二级页面沿用看台的码线、套色旗和 X 队形。正文页用浅纸，场次和专栏可用深色。
 */
export function PageHeader({
  title,
  en: originalEn,
  captionSlot,
  subtitle,
  kicker,
  tone = 'paper',
}: {
  title: string;
  en: string;
  captionSlot?: string;
  subtitle?: string;
  /** 题名上方的小字，如赛季年份；队伍页在这里放国旗和地区 */
  kicker?: ReactNode;
  tone?: 'navy' | 'field' | 'paper';
}) {
  // 英文页面、或标题本身就是英文（内容回落到英文）时不再重复英文小标题
  const slots = websiteReader(useTranslations());
  const en = captionSlot ? slots.text('captions.' + captionSlot, originalEn) : originalEn;
  const showEnglish = useLocale() !== 'en' && !!en && en !== title;
  return (
    <section className="edition-mast relative overflow-hidden" data-tone={tone}>
      <div className="container-content relative">
        <DrillX className="edition-formation" />
        <div className="edition-kicker">
          <span aria-hidden="true" className="march-flags" />
          {kicker && (
            <p className="min-w-0 font-num text-sm font-semibold [overflow-wrap:anywhere]">
              {kicker}
            </p>
          )}
        </div>
        <h1 className="max-w-4xl text-balance font-serif text-3xl font-bold leading-tight [overflow-wrap:anywhere] md:text-[2.75rem]">
          {title}
        </h1>
        {showEnglish && (
          <p lang="en" className="edition-english mt-2 font-num font-semibold uppercase">
            {en}
          </p>
        )}
        {subtitle && (
          <p className="edition-deck mt-4 max-w-2xl text-sm leading-relaxed [overflow-wrap:anywhere] md:text-base">
            {subtitle}
          </p>
        )}
      </div>
      <div
        aria-hidden="true"
        className={tone === 'paper' ? 'yard-ruler h-2.5' : 'yard-ruler-light h-2.5'}
      />
    </section>
  );
}
