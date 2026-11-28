'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import { useMe } from '@/lib/session';
import { SubmissionView } from './SubmissionView';
import { SubmitPanel } from './SubmitPanel';

/**
 * 作业（09 §4.2、`/learn/homework/[id]`）：看要求 → 录像或录音交上 → 看老师按拍点评。
 * 一份作业交一次；录像私有，只给本人、家长和老师看，到期自动删除。
 */
export function HomeworkView({ id }: { id: string }) {
  const { me, loading } = useMe();
  const homework = useQuery({
    queryKey: ['homework', id],
    queryFn: () => call(() => api.GET('/api/v1/homework/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const lessonId = homework.data?.lessonId;
  const lesson = useQuery({
    queryKey: ['lesson', lessonId],
    queryFn: () =>
      call(() => api.GET('/api/v1/lessons/{id}', { params: { path: { id: lessonId! } } })),
    enabled: Boolean(lessonId),
  });

  const body = () => {
    if (loading) return <Skeleton rows={3} />;
    if (!me) return <LoginCard body="作业只有你、家长和老师能看到，登录后查看。" />;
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
          <p className="mt-1 text-sm text-muted">{dueText(h.dueAt)}</p>
          {h.instructions && (
            <p className="mt-3 whitespace-pre-line leading-relaxed">{h.instructions}</p>
          )}
          {lessonId && (
            <Link
              href={`/lessons/${lessonId}`}
              className="card-flat mt-4 flex items-center gap-3 px-4 py-3"
            >
              <PlayCircle aria-hidden="true" className="size-6 shrink-0 text-navy" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-faint">先看这节课</span>
                <span className="block truncate font-semibold">
                  {lesson.data?.title ?? '对应的课时'}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </Link>
          )}
        </section>
        {h.submissionId ? (
          <SubmissionView me={me} homework={h} id={h.submissionId} />
        ) : (
          <SubmitPanel me={me} homework={h} />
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
