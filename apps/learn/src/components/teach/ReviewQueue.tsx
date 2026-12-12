'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { submissionsFor } from '@/lib/homework-pages';
import { pendingOrder } from '@/lib/review-flow';
import { sectionLabel } from '@/lib/learn';
import { followUpLabels } from '@/lib/review-timing';
import { FollowUpAction } from './FollowUpAction';
import type { WorkScope } from '@/lib/teach';
import { RowLink } from './TeachHome';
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
export function ReviewQueue({ scope, userId }: { scope: WorkScope; userId: string }) {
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
  const items = [...(submissions.data?.items ?? [])].sort(pendingOrder);
  const retry = items.filter((s) => s.attempt === 2);

  return (
    <>
      <div id="review-queue" className="scroll-mt-20">
        <Section
          title="待点评"
          more={
            items.length ? (
              <span className="font-num text-sm text-muted">{items.length}</span>
            ) : null
          }
        >
          {submissions.isError ? (
            <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
          ) : submissions.isPending ? (
            <Skeleton rows={2} />
          ) : items.length ? (
            <>
              {(retry.length > 0 || onlyRetry) && (
                <button
                  className={clsx(
                    'mb-2 min-h-10 rounded-[3px] px-3 text-sm font-semibold',
                    onlyRetry ? 'bg-navy text-white' : 'bg-surface text-navy',
                  )}
                  aria-pressed={onlyRetry}
                  type="button"
                  onClick={() => {
                    saveReviewFilter(window.sessionStorage, userId, scope, !onlyRetry);
                    setOnlyRetry(!onlyRetry);
                  }}
                >
                  只看重交 · {retry.length}
                </button>
              )}
              <ul className="space-y-2">
                {(onlyRetry ? retry : items).map((s) => (
                  <li key={s.id}>
                    <RowLink
                      href={reviewHref(s.id, { ...scope, retry: onlyRetry })}
                      title={`${s.userName ?? '学员'} · ${s.homeworkTitle ?? '作业'}`}
                      meta={`${TIME.format(new Date(s.submittedAt))} 交的${s.attempt > 1 ? ' · 重交' : ''}${
                        s.mediaStatus === 'FAILED'
                          ? ' · 素材处理失败'
                          : s.mediaStatus === 'EXPIRED'
                            ? ' · 素材过期'
                            : s.mediaStatus !== 'READY' && s.mediaStatus !== 'NONE'
                              ? ' · 处理中'
                              : ''
                      }`}
                      tag={s.attempt > 1 ? <span className="tag shrink-0">待复核</span> : undefined}
                    />
                  </li>
                ))}
              </ul>
              {onlyRetry && !retry.length && (
                <p className="text-sm text-muted">重交队列已处理完，可取消筛选查看首交。</p>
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
      title={followUpLabels[kind] + ' · ' + rows.length}
      more={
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
