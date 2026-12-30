'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { HomeworkImages } from '@/components/homework/HomeworkImages';
import { AppBar } from '@/components/AppBar';
import { TaskReturn } from '@/components/me/TaskReturn';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, type Me } from '@/lib/client';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import { practiceHref } from '@/lib/homework-lesson';
import { temporaryHomeworkError } from '@/lib/homework-recovery';
import { targetText } from '@/lib/review-timing';
import { useMe } from '@/lib/session';
import { useHomeworkConnection } from './HomeworkConnection';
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
  if (loading) return <Skeleton rows={3} />;
  if (!me) return <LoginCard body="请登录后查看作业和老师的点评。" />;
  return <HomeworkWorkspace key={`${me.id}:${id}`} id={id} notice={notice} me={me} />;
}

function HomeworkWorkspace({
  id,
  notice,
  me,
}: {
  id: string;
  notice?: { submissionId?: string; commentId?: string };
  me: Me;
}) {
  const homework = useQuery({
    queryKey: ['homework', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework/{id}', { params: { path: { id } }, signal, cache: 'no-store' }),
      ),
    refetchOnReconnect: false,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
    refetchInterval: ({ state }) =>
      ['PENDING', 'APPROVED'].includes(state.data?.recordingConsent ?? '')
        ? 5000
        : state.data?.kind === 'CHECKIN' &&
            state.data.status === 'OPEN' &&
            Date.parse(state.data.dueAt) > Date.now() &&
            (!state.data.submissionStatus || state.data.submissionStatus === 'RETURNED')
          ? 30_000
          : false,
  });

  const task = homework.data;
  const maySubmit =
    task &&
    ((!task.submissionId && !task.submissionStatus && !task.submissionExpired) ||
      task.submissionStatus === 'RETURNED');
  const connection = useHomeworkConnection(me.id, async () => {
    await homework.refetch({ throwOnError: true });
  });
  const paused = homework.isError && temporaryHomeworkError(homework.error);
  const body = () => {
    if (homework.isPending) return <Skeleton rows={3} />;
    if (homework.isError)
      return <ErrorState error={homework.error} retry={() => void homework.refetch()} />;
    const h = homework.data;
    const from = h.campTitle ?? localText(h.teamName);
    const practice = practiceHref(h);
    return (
      <>
        <section className="px-4 pt-4">
          <p className="text-caption font-semibold text-muted">
            {HOMEWORK_KIND[h.kind]}作业{from ? ` · ${from}` : ''}
          </p>
          <h1 className="title mt-1 text-[1.375rem] leading-snug text-navy-deep">{h.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {h.status === 'OPEN' ? dueText(h.dueAt) : '作业已关闭'}
          </p>
          {h.practiceTarget && (
            <p className="mt-3 break-words rounded-[4px] border-l-[3px] border-teng bg-teng-soft px-3 py-2 text-[0.9375rem] font-semibold leading-relaxed tabular-nums text-navy">
              老师要求 · {targetText(h.practiceTarget)}
            </p>
          )}
          {h.instructions && (
            <p className="lesson-copy mt-3 whitespace-pre-line">{h.instructions}</p>
          )}
          <HomeworkImages urls={h.imageUrls} />
          {h.lesson && (
            <Link
              href={practice ?? '/courses/' + encodeURIComponent(h.lesson.courseSlug)}
              className="card-flat mt-4 flex items-center gap-3 px-4 py-3"
            >
              <PlayCircle aria-hidden="true" className="size-6 shrink-0 text-navy" />
              <span className="min-w-0 flex-1">
                <span className="block text-caption font-semibold text-muted">
                  {!practice
                    ? '课时未解锁，查看课程权限'
                    : h.lesson.targetAvailable === false
                      ? '原段落已变更，请向老师核对。仍可打开课时'
                      : h.practiceTarget
                        ? '跟练重点第 ' + h.practiceTarget.targetCount + ' 拍'
                        : '去课时跟练'}
                </span>
                <span className="block truncate font-semibold">{h.lesson.title}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </Link>
          )}
          {h.lessonId && !h.lesson && (
            <p className="mt-3 text-sm text-zhu-text">
              关联课时已下线或尚未就绪，请联系老师核对练习要求。
            </p>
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
      </>
    );
  };

  return (
    <main className="pb-10">
      <AppBar title="作业" back="/" right={<TaskReturn />} />
      {connection.message ?? body()}
      {!connection.denied && task && maySubmit && (homework.isSuccess || paused) && (
        <SubmitPanel
          me={me}
          homework={task}
          again={task.submissionStatus === 'RETURNED'}
          paused={paused || homework.isPaused || connection.paused}
        />
      )}
    </main>
  );
}
