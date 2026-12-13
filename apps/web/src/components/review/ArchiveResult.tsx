import { ArrowRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ShowPublic, TeamDetail } from '@/lib/types';
import { AwardBadge } from './AwardBadge';
import { ShowLink } from './ShowLink';

type Result = ShowPublic['results'][number] | TeamDetail['results'][number];

export function ResultSummary({
  result,
}: {
  result: Pick<Result, 'place' | 'totalScore' | 'award' | 'awardLabel'>;
}) {
  const t = useTranslations('review');
  const format = useFormatter();
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
      <AwardBadge award={result.award} label={result.awardLabel} />
      <span className="font-semibold">{t('placeLabel', { place: result.place })}</span>
      <span>
        {t('totalScore')}{' '}
        <span className="font-num text-lg font-semibold">
          {format.number(result.totalScore, { maximumFractionDigits: 3 })}
        </span>
      </span>
    </span>
  );
}

/** 乐团与节目档案共用。直接回到该场赛事或打开官方完整成绩。 */
export function ArchiveResult({ result }: { result: Result }) {
  const format = useFormatter();
  const t = useTranslations('event');
  const { event, division } = result;
  const context = [
    'startAt' in event && format.dateTime(new Date(event.startAt), { dateStyle: 'medium' }),
    division,
  ].filter(Boolean);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-navy [overflow-wrap:anywhere]">
      <div className="min-w-0 flex-[1_1_14rem]">
        {context.length > 0 && <p className="text-sm text-muted">{context.join(' · ')}</p>}
        <Link
          href={`/events/${event.slug}`}
          className="inline-flex min-h-11 items-center font-serif font-bold hover:underline"
        >
          {event.name}
        </Link>
        {'show' in result && result.show && <ShowLink show={result.show} />}
      </div>
      <div className="min-w-0">
        <ResultSummary result={result} />
        <Link
          href={`/events/${event.slug}/results`}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:underline"
        >
          {t('viewResults')}
          <span className="sr-only"> · {event.name}</span>
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}
