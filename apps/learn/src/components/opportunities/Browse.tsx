'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, type Me } from '@/lib/client';
import { DAY, type Opportunity, OPPORTUNITY_TYPE } from '@/lib/opportunities';
import { regionName } from '@/lib/region';

/** 常见的几类放前面 */
const TYPES: Opportunity['type'][] = [
  'BAND_RECRUIT',
  'COMMERCIAL_GIG',
  'PARADE',
  'AUDITION_CAMP',
  'COACH_JOB',
  'PRO_MUSICIAN',
  'RESIDENCY',
  'CHOREO_PROJECT',
  'USED_EQUIPMENT',
  'RENTAL_EQUIPMENT',
];

/**
 * 找机会：正在招募的演出、招募、岗位和装备，按类型筛；点开就能投递。
 * 未成年人看到“不招未成年人”的标注，投递前要家长同意（投递面板里说明）。
 */
export function Browse({ me }: { me: Me }) {
  const [type, setType] = useState<Opportunity['type'] | null>(null);
  const list = useQuery({
    queryKey: ['opportunities', 'open', type],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/opportunities', {
          params: { query: { status: 'OPEN', pageSize: 30, ...(type ? { type } : {}) } },
        }),
      ),
    staleTime: 60_000,
  });
  const chip = (active: boolean) =>
    clsx(
      'h-8 shrink-0 rounded-full px-3.5 text-sm',
      active
        ? 'bg-navy font-semibold text-white'
        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
    );
  const items = (list.data?.items ?? []) as Opportunity[];

  return (
    <section>
      <div className="flex gap-2 overflow-x-auto px-4 pt-3 [scrollbar-width:none]">
        <button
          type="button"
          aria-pressed={!type}
          onClick={() => setType(null)}
          className={chip(!type)}
        >
          全部
        </button>
        {TYPES.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => setType(t)}
            className={chip(type === t)}
          >
            {OPPORTUNITY_TYPE[t]}
          </button>
        ))}
      </div>
      {list.isPending ? (
        <Skeleton rows={3} />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : items.length ? (
        <ul className="mt-3 space-y-2.5 px-4">
          {items.map((o) => (
            <li key={o.id}>
              <Link
                href={`/opportunities?apply=${o.id}&tab=browse`}
                className="card-flat block px-4 py-3.5"
              >
                <span className="block text-xs font-semibold text-muted">
                  {OPPORTUNITY_TYPE[o.type]}
                  {o.poster?.name && ` · ${o.poster.name}`}
                </span>
                <span className="mt-0.5 block font-semibold leading-snug">{o.title}</span>
                <span className="mt-1 flex flex-wrap gap-x-2 text-sm text-muted">
                  {regionName(o.regionCode) && <span>{regionName(o.regionCode)}</span>}
                  <span>
                    {DAY.format(new Date(o.startsAt))}
                    {o.endsAt.slice(0, 10) !== o.startsAt.slice(0, 10) &&
                      `–${DAY.format(new Date(o.endsAt))}`}
                  </span>
                  {o.compensation && <span className="text-ink">{o.compensation}</span>}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="text-zhu">{DAY.format(new Date(o.deadline))} 截止</span>
                  {me.isMinor && !o.acceptsMinors && (
                    <span className="text-faint">不招未成年人</span>
                  )}
                  {me.isMinor && o.acceptsMinors && o.needsGuardianConsent && (
                    <span className="text-teng-text">要家长同意</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="现在没有招募中的机会"
          body="乐团招募、商演、巡游和教练岗位发布后会出现在这里。"
        />
      )}
    </section>
  );
}
