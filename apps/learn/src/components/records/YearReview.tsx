'use client';

import { ApiError } from '@xmarching/api-types';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Skeleton } from '@/components/States';
import { ME_LINKS } from '@/lib/me-menu';
import { useAnnualReview } from '@/lib/use-annual-review';

/** 只在学员打开某一年时读取一次汇总。数字不混入可见性设置和履历卡导出。 */
export function YearReview({ userId, year }: { userId: string; year: number }) {
  const review = useAnnualReview(userId, year);
  if (review.isPending) return <Skeleton rows={1} />;
  if (review.isError) {
    return (
      <p className="mx-4 mt-3 text-sm text-muted">
        {review.error instanceof ApiError && review.error.status === 404 ? (
          '这一年的年度回顾还没生成。'
        ) : (
          <>
            暂时无法读取年度回顾。
            <button
              type="button"
              onClick={() => void review.refetch()}
              className="min-h-11 font-semibold text-navy underline underline-offset-4"
            >
              重新加载
            </button>
          </>
        )}
      </p>
    );
  }
  const metrics = review.data.metrics.filter((metric) => metric.value > 0);
  return (
    <section className="mx-4 mt-4 rounded-card border-l-[3px] border-teng bg-navy-deep px-4 py-3 text-white lg:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="title text-lg">{year} 年度回顾</h2>
        <Link
          href={ME_LINKS.annual.href + '?year=' + year}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-teng hover:underline focus-visible:outline-teng"
        >
          看年度故事
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {metrics.length > 0 && (
        <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/90">
          {metrics.map((metric) => (
            <div key={metric.key} className="flex items-baseline gap-1.5">
              <dt>{metric.label}</dt>
              <dd className="font-num text-2xl font-semibold tabular-nums text-teng">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mb-1 text-xs text-white/75">年度统计仅供回顾，不会加入履历卡。</p>
    </section>
  );
}
