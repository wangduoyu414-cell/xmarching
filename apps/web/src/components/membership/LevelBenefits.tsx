'use client';

import { BadgePercent, CalendarClock, ClipboardCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSite } from '../providers/AppProviders';
import { discountText } from '@/lib/membership';
import { useMembershipLevels } from './hooks';

/** 登记页左侧：各会员等级的说明和权益（折扣、有效期、是否审核） */
export function LevelBenefits() {
  const t = useTranslations('membership');
  const locale = useLocale();
  const { data: levels = [] } = useMembershipLevels();
  const { membershipConsents } = useSite();
  const open = ['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'].every((key) =>
    membershipConsents.some((page) => page.key === key),
  );
  if (!open || levels.length === 0) return <div />;
  return (
    <aside className="space-y-4">
      {levels.map((level) => {
        const discount =
          level.registrationDiscountRate != null && level.registrationDiscountRate < 1
            ? discountText(level.registrationDiscountRate)
            : null;
        return (
          <section key={level.code} className="rounded-lg bg-white p-5 shadow-card">
            <h2 className="font-bold text-navy">{level.name}</h2>
            {level.description && level.description !== level.name && (
              <p className="mt-2 text-sm leading-relaxed text-muted">{level.description}</p>
            )}
            <ul className="mt-4 space-y-2.5 text-sm">
              {discount && (
                <li className="flex gap-2">
                  <BadgePercent className="size-4 shrink-0 text-accent" aria-hidden="true" />
                  {locale.startsWith('zh')
                    ? t('benefitDiscount', { value: discount.zhe })
                    : t('benefitDiscount', { value: discount.off })}
                </li>
              )}
              <li className="flex gap-2">
                <CalendarClock className="size-4 shrink-0 text-accent" aria-hidden="true" />
                {level.validityMonths
                  ? t('benefitValidity', { months: level.validityMonths })
                  : t('noExpiry')}
              </li>
              <li className="flex gap-2">
                <ClipboardCheck className="size-4 shrink-0 text-accent" aria-hidden="true" />
                {level.requiresReview ? t('benefitReview') : t('benefitInstant')}
              </li>
            </ul>
          </section>
        );
      })}
    </aside>
  );
}
