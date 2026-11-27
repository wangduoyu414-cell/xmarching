import { clsx } from 'clsx';
import { useTranslations } from 'next-intl';

const TONE: Record<string, string> = {
  GOLD: 'from-[#e3c27a] to-[#a8792f] text-navy-deep',
  SILVER: 'from-[#dcdcdc] to-[#8f8f8f] text-navy-deep',
  BRONZE: 'from-[#d39a68] to-[#8a5a33] text-white',
  EXCELLENCE: 'from-navy to-navy-deep text-white',
  SPECIAL: 'from-flag-red to-accent text-white',
};

/** 奖项分档：金/银/铜像奖牌一样上色，单项奖用旗红；没填写名称时按分档显示默认名称 */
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
  if (!award && !label) return null;
  const text = label || (award ? t(award as 'GOLD') : '');
  return (
    <span
      className={clsx(
        'inline-flex items-center whitespace-nowrap bg-gradient-to-b px-2 py-0.5 text-xs font-semibold tracking-wide',
        TONE[award ?? ''] ?? 'from-brass-light to-brass text-navy-deep',
        className,
      )}
    >
      {text}
    </span>
  );
}
