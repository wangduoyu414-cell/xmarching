'use client';

import { clsx } from 'clsx';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { type Space, useModerationCounts } from '@/lib/community';
import { moderationCount } from '@/lib/moderation-review';

type Count = ReturnType<typeof moderationCount>;

const reviewHref = (s: Space) => `/community/s/${s.code}/review`;

function countLabel(
  count: Count,
  failed: boolean,
): { text: string; tone: 'hot' | 'busy' | 'calm' } {
  if (failed) return { text: '待审数没取到', tone: 'calm' };
  if (!count) return { text: '…', tone: 'calm' };
  if (!count.total) return { text: '暂无待审', tone: 'calm' };
  return {
    text: `待审 ${count.total}${count.overdue ? ' · 有超时' : ''}`,
    tone: count.overdue ? 'hot' : 'busy',
  };
}

const TONE = { hot: 'font-semibold text-zhu', busy: 'font-semibold text-ink', calm: 'text-muted' };

/** 分区页顶部（只有这个分区的版主看得到）：待审数，点进审核页 */
export function SpaceReviewEntry({ space }: { space: Space }) {
  const [query] = useModerationCounts([space]);
  const label = countLabel(moderationCount(query?.data), Boolean(query?.isError));
  return (
    <Link
      href={reviewHref(space)}
      className="card-flat mx-4 mt-3 flex min-h-11 items-center justify-between gap-3 px-3.5 py-2.5"
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-navy">
        <ShieldCheck aria-hidden="true" className="size-4" />
        版主审核
      </span>
      <span className={clsx('flex items-center gap-0.5 text-sm', TONE[label.tone])}>
        {label.text}
        <ChevronRight aria-hidden="true" className="size-4 text-faint" />
      </span>
    </Link>
  );
}

/** 社区首页（手机）：我负责的分区有待审时，在内容流上方提醒；没有待审就不占地方 */
export function ModeratorStrip({ spaces }: { spaces: Space[] }) {
  const queries = useModerationCounts(spaces);
  const rows = spaces
    .map((space, i) => ({ space, count: moderationCount(queries[i]?.data) }))
    .filter((row) => row.count && row.count.total > 0);
  if (!rows.length) return null;
  return (
    <section aria-label="版主待审" className="space-y-2 px-4 pt-3 lg:hidden">
      {rows.map(({ space, count }) => (
        <Link
          key={space.id}
          href={reviewHref(space)}
          className={clsx(
            'flex min-h-11 items-center gap-2 rounded-[4px] px-3.5 py-2.5 text-sm',
            count?.overdue ? 'bg-zhu-soft' : 'bg-teng-soft',
          )}
        >
          <ShieldCheck
            aria-hidden="true"
            className={clsx('size-4 shrink-0', count?.overdue ? 'text-zhu' : 'text-teng-deep')}
          />
          <span className="min-w-0 flex-1 truncate">
            <b className="font-semibold">{space.name}</b> 有 {count?.total} 条待你审核
            {count?.overdue ? '，有的已超时' : ''}
          </span>
          <span className="flex shrink-0 items-center font-semibold text-navy">
            去审核
            <ChevronRight aria-hidden="true" className="size-4" />
          </span>
        </Link>
      ))}
    </section>
  );
}

/** 社区首页（桌面侧栏）：我负责的每个分区和待审数 */
export function ModeratorPanel({ spaces }: { spaces: Space[] }) {
  const queries = useModerationCounts(spaces);
  return (
    <section className="card-flat px-4 py-3.5">
      <h2 className="title flex items-center gap-1.5 text-sm text-navy">
        <ShieldCheck aria-hidden="true" className="size-4" />
        版主审核
      </h2>
      <ul className="mt-2.5 divide-y divide-line">
        {spaces.map((space, i) => {
          const label = countLabel(moderationCount(queries[i]?.data), Boolean(queries[i]?.isError));
          return (
            <li key={space.id}>
              <Link
                href={reviewHref(space)}
                className="flex items-center justify-between gap-2 py-2 text-sm hover:text-navy"
              >
                <span className="truncate font-medium">{space.name}</span>
                <span className={clsx('shrink-0 text-xs', TONE[label.tone])}>{label.text}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
