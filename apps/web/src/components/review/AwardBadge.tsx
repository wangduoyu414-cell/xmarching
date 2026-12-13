import { clsx } from 'clsx';
import { useTranslations } from 'next-intl';

const TONE = {
  GOLD: 'border-teng bg-teng-soft text-teng-text',
  SILVER: 'border-line-strong bg-surface text-navy',
  BRONZE: 'border-brass bg-cream text-brass-dark',
  EXCELLENCE: 'border-qing bg-qing-soft text-navy',
  SPECIAL: 'border-zhu bg-zhu-soft text-navy-deep',
} as const;

/** 仅使用已公布的奖项名或分档；名次另列。 */
export function AwardBadge({
  award,
  label,
  className,
}: {
  award: string | null | undefined;
  label?: string | null;
  className?: string;
}) {
  const t = useTranslations('review.award');
  const tier = award && Object.hasOwn(TONE, award) ? (award as keyof typeof TONE) : null;
  const text = label?.trim() || (tier && t(tier));
  if (!text) return null;
  return (
    <span
      className={clsx(
        'inline-block max-w-full border-l-2 px-2 py-1 text-xs font-semibold [overflow-wrap:anywhere]',
        tier ? TONE[tier] : 'border-brass bg-cream text-navy',
        className,
      )}
    >
      {text}
    </span>
  );
}
