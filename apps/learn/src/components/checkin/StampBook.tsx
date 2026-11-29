'use client';

import { ErrorState, Section, Skeleton } from '@/components/States';
import type { Me } from '@/lib/client';
import { useStamps } from '@/lib/checkin';
import { Seal } from './Seal';

const DATE = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/** 印章册（09 §4.2）：按得到的先后排；印章只记学习事实，不代表专业评测 */
export function StampBook({ me }: { me: Me }) {
  const stamps = useStamps(me);
  return (
    <Section
      title="印章册"
      more={
        stamps.data?.length ? (
          <span className="text-sm text-muted">
            <span className="font-num">{stamps.data.length}</span> 枚
          </span>
        ) : undefined
      }
    >
      {stamps.isPending ? (
        <Skeleton rows={1} />
      ) : stamps.isError ? (
        <ErrorState error={stamps.error} retry={() => void stamps.refetch()} />
      ) : stamps.data.length ? (
        <ul className="card-flat grid grid-cols-3 gap-x-2 gap-y-5 px-3 py-5">
          {stamps.data.map((stamp) => (
            <li key={stamp.code} className="flex flex-col items-center gap-2 text-center">
              <Seal text={stamp.name} art={stamp.art?.url} size={64} />
              <span className="text-xs leading-snug">{stamp.name}</span>
              <span className="text-[0.6875rem] text-faint">
                {DATE.format(new Date(stamp.awardedAt))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card-flat flex items-center gap-4 px-4 py-5">
          <span
            aria-hidden="true"
            className="grid size-14 shrink-0 place-items-center rounded-[6px] border-[1.5px] border-dashed border-line-strong text-xs text-faint"
          >
            印章
          </span>
          <p className="text-sm leading-relaxed text-muted">
            练习满 1 天、7 天、30 天……都会得到一枚印章，收在这里。
          </p>
        </div>
      )}
    </Section>
  );
}
