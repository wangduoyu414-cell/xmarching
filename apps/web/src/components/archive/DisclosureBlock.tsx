import { Info } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { Disclosure } from '@/lib/types';

/**
 * 公开利益关系说明卡片（WP1.14 / FR-57）：用于机构页、装备页与赛事页。
 * 当某对象与联盟存在代理、经销、协办、赞助或自营关系时自动展示，并附全部说明入口。
 */
export async function DisclosureBlock({
  disclosures,
  className = '',
}: {
  disclosures: Disclosure[];
  className?: string;
}) {
  if (!disclosures.length) return null;
  const t = await getTranslations('archive');

  return (
    <section
      aria-label={t('disclosure')}
      className={`card px-5 py-4 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-navy">
          <Info className="size-5 shrink-0" aria-hidden="true" />
          {t('disclosure')}
        </h2>
        <Link
          href="/about/disclosure"
          className="text-xs font-semibold text-navy underline-offset-4 hover:underline"
        >
          {t('disclosuresPage')} →
        </Link>
      </div>
      <ul className="mt-2.5 space-y-1.5 text-sm leading-relaxed text-ink">
        {disclosures.map((item) => (
          <li key={item.id}>
            <span className="font-semibold text-navy">
              {t.has(`relation.${item.relationType}`)
                ? t(`relation.${item.relationType}`)
                : item.relationType}
            </span>
            {typeof item.statement === 'string' && item.statement ? `：${item.statement}` : ''}
          </li>
        ))}
      </ul>
    </section>
  );
}
