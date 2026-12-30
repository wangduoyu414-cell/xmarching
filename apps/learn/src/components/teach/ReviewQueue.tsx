'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CircleAlert, ListFilter } from 'lucide-react';
import Link from 'next/link';
import clsx from 'clsx';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { submissionsFor } from '@/lib/homework-pages';
import { pendingOrder } from '@/lib/review-flow';
import { sectionLabel } from '@/lib/learn';
import { followUpLabels } from '@/lib/review-timing';
import { FollowUpAction } from './FollowUpAction';
import type { WorkScope } from '@/lib/teach';
import { readReviewFilter, reviewHref, saveReviewFilter } from '@/lib/review-context';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/**
 * 待点评先核本团或本营的重交，再按提交时间看首交。
 * 点进去逐拍点评、评分，必要时退回重交。
 */
export function useReviewQueue(scope: WorkScope, userId: string) {
  const [onlyRetry, setOnlyRetry] = useState(() =>
    readReviewFilter(
      typeof window === 'undefined' ? undefined : window.sessionStorage,
      userId,
      scope,
    ),
  );
  const submissions = useQuery({
    queryKey: ['submissions', 'manage', 'SUBMITTED', scope.type, scope.id, userId],
    queryFn: ({ signal }) => submissionsFor(undefined, true, signal, scope),
  });
  const items = (submissions.isSuccess ? [...submissions.data.items] : []).sort(pendingOrder);
  const retry = items.filter((s) => s.attempt === 2);
  const toggle = () => {
    saveReviewFilter(window.sessionStorage, userId, scope, !onlyRetry);
    setOnlyRetry(!onlyRetry);
  };
  return { submissions, scope, userId, items, retry, onlyRetry, toggle };
}

export function ReviewQueue({ queue }: { queue: ReturnType<typeof useReviewQueue> }) {
  const { submissions, scope, userId, items, retry, onlyRetry, toggle } = queue;
  const target = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);
  const work = onlyRetry ? retry : items;
  const limit = 4;
  useEffect(() => {
    // 登录与教学范围是异步加载的，返回时浏览器可能还找不到锚点。
    if (window.location.hash === '#review-queue') target.current?.scrollIntoView();
  }, []);

  return (
    <>
      <div id="review-queue" ref={target} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
        <Section
          title="待点评"
          more={
            <span className="font-num text-sm text-muted lg:flex lg:h-11 lg:items-center">
              {items.length > 0 && (onlyRetry ? `${retry.length} / ${items.length}` : items.length)}
            </span>
          }
        >
          {submissions.isError ? (
            <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
          ) : submissions.isPending ? (
            <Skeleton rows={2} />
          ) : items.length || onlyRetry ? (
            <>
              {(retry.length > 0 || onlyRetry) && (
                <button
                  className={clsx(
                    'mb-2 inline-flex min-h-11 items-center gap-2 rounded-btn px-3 text-sm font-semibold transition-colors',
                    onlyRetry
                      ? 'bg-navy text-white lg:hover:bg-navy-deep'
                      : 'bg-surface text-navy lg:hover:shadow-[inset_0_0_0_1px_var(--color-navy)]',
                  )}
                  aria-pressed={onlyRetry}
                  type="button"
                  onClick={() => {
                    setShowAll(false);
                    toggle();
                  }}
                >
                  <ListFilter aria-hidden="true" className="size-4" />
                  只看重交 · {retry.length}
                </button>
              )}
              <ul id="pending-submissions" className="divide-y divide-line border-y border-line">
                {(showAll ? work : work.slice(0, limit)).map((s) => {
                  const issue =
                    s.mediaStatus === 'FAILED'
                      ? '素材处理失败'
                      : s.mediaStatus === 'EXPIRED'
                        ? '素材过期'
                        : s.mediaStatus !== 'READY' && s.mediaStatus !== 'NONE'
                          ? '素材处理中'
                          : null;
                  return (
                    <li key={s.id}>
                      <Link
                        href={reviewHref(s.id, { ...scope, retry: onlyRetry })}
                        className={clsx(
                          'group block px-3 py-3.5 text-sm [overflow-wrap:anywhere] transition-colors hover:bg-surface focus-visible:bg-surface lg:scroll-mt-32 lg:px-4',
                          s.attempt > 1
                            ? 'bg-teng-soft/40 shadow-[inset_3px_0_var(--color-teng)]'
                            : 'bg-white',
                        )}
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-navy lg:text-base">
                            {s.userName ?? '学员'}
                          </span>
                          {s.attempt > 1 && (
                            <span className="shrink-0 text-xs font-semibold text-teng-text">
                              重交待复核
                            </span>
                          )}
                          {issue && (
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 text-xs font-semibold',
                                s.mediaStatus === 'FAILED' || s.mediaStatus === 'EXPIRED'
                                  ? 'text-[#aa3326]'
                                  : 'text-muted',
                              )}
                            >
                              {(s.mediaStatus === 'FAILED' || s.mediaStatus === 'EXPIRED') && (
                                <CircleAlert aria-hidden="true" className="size-3.5" />
                              )}
                              {issue}
                            </span>
                          )}
                          <ChevronRight
                            aria-hidden="true"
                            className="ml-auto size-4 shrink-0 text-faint motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 lg:group-hover:text-navy lg:group-focus-visible:text-navy"
                          />
                        </span>
                        <span className="mt-1 block text-[0.9375rem] leading-snug lg:underline-offset-4 lg:group-hover:underline lg:group-focus-visible:underline">
                          {s.homeworkTitle ?? '作业'}
                        </span>
                        <span className="mt-1 block text-xs text-muted lg:text-[0.8125rem] lg:tabular-nums">
                          {s.sectionCode && sectionLabel(s.sectionCode) + ' · '}
                          {TIME.format(new Date(s.submittedAt))} 提交
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {work.length > limit && (
                <button
                  type="button"
                  className="min-h-11 w-full border-b border-line bg-white text-sm font-semibold text-navy hover:bg-surface"
                  aria-expanded={showAll}
                  aria-controls="pending-submissions"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? '收起名单' : '展开全部 ' + work.length + ' 份'}
                </button>
              )}
              {onlyRetry && !retry.length && (
                <p role="status" className="text-sm text-muted">
                  重交队列已处理完。{items.length > 0 && '可取消筛选查看首交。'}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">没有等你点评的作业。</p>
          )}
        </Section>
      </div>
      <FollowUpList
        userId={userId}
        scope={scope}
        kind="SECTION"
        key={'SECTION' + scope.type + scope.id + userId}
      />
      <FollowUpList
        userId={userId}
        scope={scope}
        kind="IN_PERSON"
        key={'IN_PERSON' + scope.type + scope.id + userId}
      />
    </>
  );
}

function FollowUpList({
  scope,
  kind,
  userId,
}: {
  scope: WorkScope;
  kind: 'SECTION' | 'IN_PERSON';
  userId: string;
}) {
  const [section, setSection] = useState('');
  const result = useQuery({
    queryKey: ['submissions', 'manage', 'follow-up', scope.type, scope.id, kind, userId],
    queryFn: ({ signal }) => submissionsFor(undefined, false, signal, scope, kind),
  });
  const items = (result.data?.items ?? []).filter((s) => s.followUp === kind);
  const codes = [...new Set(items.flatMap((s) => (s.sectionCode ? [s.sectionCode] : [])))];
  const filter = codes.includes(section) ? section : '';
  const rows = items.filter((s) => !filter || s.sectionCode === filter).sort(pendingOrder);
  if (result.isSuccess && !items.length) return null;
  return (
    <Section
      title={result.isSuccess ? followUpLabels[kind] + ' · ' + rows.length : followUpLabels[kind]}
      more={
        result.isSuccess &&
        codes.length > 0 && (
          <select
            aria-label={followUpLabels[kind] + '按声部筛选'}
            value={filter}
            onChange={(event) => setSection(event.target.value)}
            className="h-10 max-w-36 rounded-[3px] bg-surface px-2 text-sm"
          >
            <option value="">全部声部</option>
            {codes.map((code) => (
              <option key={code} value={code}>
                {sectionLabel(code)}
              </option>
            ))}
          </select>
        )
      }
    >
      {result.isError ? (
        <ErrorState error={result.error} retry={() => void result.refetch()} />
      ) : result.isPending ? (
        <Skeleton rows={1} />
      ) : (
        <ul className="space-y-2">
          {rows.map((s) => (
            <li key={s.id} className="card-flat break-words px-4 py-3">
              <Link href={'/teach/submissions/' + s.id} className="block">
                <p className="font-semibold text-navy">
                  {s.userName ?? '学员'}
                  {s.sectionCode ? ' · ' + sectionLabel(s.sectionCode) : ''} ·{' '}
                  {s.homeworkTitle ?? '作业'}
                </p>
                {s.feedback && <p className="mt-1 whitespace-pre-line text-sm">{s.feedback}</p>}
                <p className="mt-1 text-sm text-muted">查看复核依据 ›</p>
              </Link>
              <FollowUpAction submission={s} actorId={userId} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
