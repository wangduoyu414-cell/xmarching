'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import { targetText } from '@/lib/review-timing';
import { useMe } from '@/lib/session';
import { SubmissionView } from './SubmissionView';
import { SubmitPanel } from './SubmitPanel';

/**
 * 作业（09 §4.2、`/learn/homework/[id]`）：看要求 → 录像或录音交上 → 看老师按拍点评。
 * 只从本人当前作业取提交编号，通知中的定位参数不作为读取提交的凭证。
 */
export function HomeworkView({
  id,
  notice,
}: {
  id: string;
  notice?: { submissionId?: string; commentId?: string };
}) {
  const { me, loading } = useMe();
  const homework = useQuery({
    queryKey: ['homework', id],
    queryFn: () => call(() => api.GET('/api/v1/homework/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
    refetchOnWindowFocus: 'always',
    refetchInterval: ({ state }) => (state.data?.recordingConsent === 'PENDING' ? 5000 : false),
  });

  const body = () => {
    if (loading) return <Skeleton rows={3} />;
    if (!me) {
      const query =
        typeof notice?.submissionId === 'string' && typeof notice.commentId === 'string'
          ? '?' +
            new URLSearchParams({ submissionId: notice.submissionId, commentId: notice.commentId })
          : '';
      return (
        <LoginCard
          body="请登录后查看作业和老师的点评。"
          returnPath={'/homework/' + encodeURIComponent(id) + query}
        />
      );
    }
    if (homework.isPending) return <Skeleton rows={3} />;
    if (homework.isError)
      return <ErrorState error={homework.error} retry={() => void homework.refetch()} />;
    const h = homework.data;
    const from = h.campTitle ?? localText(h.teamName);
    return (
      <>
        <section className="px-4 pt-4">
          <p className="text-xs font-semibold text-faint">
            {HOMEWORK_KIND[h.kind]}作业{from ? ` · ${from}` : ''}
          </p>
          <h1 className="title mt-1 text-[1.375rem] leading-snug">{h.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {h.status === 'OPEN' ? dueText(h.dueAt) : '作业已关闭'}
          </p>
          {h.practiceTarget && (
            <p className="mt-3 break-words rounded-[4px] bg-surface px-3 py-2 text-sm font-semibold text-navy">
              老师要求 · {targetText(h.practiceTarget)}
            </p>
          )}
          {h.instructions && (
            <p className="mt-3 whitespace-pre-line leading-relaxed">{h.instructions}</p>
          )}
          {h.lesson && (
            <Link
              href={`/lessons/${h.lesson.id}?course=${encodeURIComponent(h.lesson.courseSlug)}&homework=${encodeURIComponent(h.id)}`}
              className="card-flat mt-4 flex items-center gap-3 px-4 py-3"
            >
              <PlayCircle aria-hidden="true" className="size-6 shrink-0 text-navy" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-faint">先看这节课</span>
                <span className="block truncate font-semibold">{h.lesson.title}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </Link>
          )}
        </section>
        {h.submissionExpired ? (
          <p className="card-flat mx-4 mt-4 px-4 py-3 text-sm text-muted">
            已交的记录已过保存期，无法再查看。
            {h.submissionStatus === 'RETURNED' ? '上次作业已退回。' : ''}
          </p>
        ) : (
          h.submissionId && (
            <SubmissionView
              key={h.submissionId}
              me={me}
              homework={h}
              id={h.submissionId}
              notice={notice}
            />
          )
        )}
        {((!h.submissionId && !h.submissionStatus && !h.submissionExpired) ||
          h.submissionStatus === 'RETURNED') && (
          <SubmitPanel me={me} homework={h} again={h.submissionStatus === 'RETURNED'} />
        )}
      </>
    );
  };

  return (
    <main className="pb-10">
      <AppBar title="作业" back="/" />
      {body()}
    </main>
  );
}
