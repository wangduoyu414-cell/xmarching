import { CalendarClock, MapPin } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { regionLabel } from '@/lib/region';
import type { Opportunity } from '@/lib/types';

/** 机会的要点：地点、时间、截止，以及“商业演出”“是否接受未成年人”标识（09 §3.12） */
export async function OpportunityMeta({ item, locale }: { item: Opportunity; locale: string }) {
  const [t, format] = await Promise.all([getTranslations('opportunity'), getFormatter()]);
  const date = (v: string) => format.dateTime(new Date(v), { dateStyle: 'medium' });
  return (
    <>
      <span className="flex flex-wrap gap-1.5">
        <span className="rounded-btn bg-navy px-2 py-0.5 text-xs font-semibold text-white">
          {t(`type.${item.type}`)}
        </span>
        {item.commercial && (
          <span className="rounded-btn border border-brass px-2 py-0.5 text-xs font-semibold text-brass-dark">
            {t('commercial')}
          </span>
        )}
        <span className="rounded-btn border border-line px-2 py-0.5 text-xs text-muted">
          {item.acceptsMinors ? t('minorsOk') : t('adultsOnly')}
        </span>
      </span>
      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {item.poster && <span className="font-semibold text-ink">{item.poster.name}</span>}
        <span className="inline-flex items-center gap-1">
          <MapPin aria-hidden="true" className="size-4 text-faint" />
          {regionLabel(item.regionCode, locale) ?? item.regionCode}
        </span>
        <span className="inline-flex items-center gap-1">
          <CalendarClock aria-hidden="true" className="size-4 text-faint" />
          {t('when', { from: date(item.startsAt), to: date(item.endsAt) })}
        </span>
        <span className="font-semibold text-ink">
          {item.status === 'OPEN' ? t('deadline', { date: date(item.deadline) }) : t('closed')}
        </span>
      </span>
    </>
  );
}
