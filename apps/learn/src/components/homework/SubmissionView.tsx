'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CirclePlay } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState, Skeleton } from '@/components/States';
import { ReviewList, ReviewPlayer } from '@/components/review/ReviewPlayer';
import { reviewDestination } from '@/components/review/review-access';
import { api, call, type Me } from '@/lib/client';
import { dayLabel, useRecentCheckIns } from '@/lib/checkin';
import { type Homework, isPastDue, recordingAllowed, SUBMISSION_STATUS } from '@/lib/homework';
import { submissionReviews } from '@/lib/homework-pages';
import { practiceHref, practiceReviews } from '@/lib/homework-lesson';
import { followUpLabels, outcomeLabels } from '@/lib/review-timing';
import { verifySession } from '@/lib/session';

const PROCESSING = ['PENDING', 'IMPORTING', 'UNKNOWN', 'TRANSCODING'];
const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});
const DATE = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/** 交了以后：状态、自己的录像或录音、老师的按拍点评和总评 */
export function SubmissionView({
  me,
  homework,
  id,
  notice,
}: {
  me: Me;
  homework: Homework;
  id: string;
  notice?: { submissionId?: string; commentId?: string };
}) {
  const recent = useRecentCheckIns(homework.kind === 'CHECKIN' ? me : null);
  const [requested, setRequested] = useState<string>();
  const viewer = [me.id, homework.id, id].join('/');
  const opened = requested === viewer;
  const client = useQueryClient();
  const reviewKey = ['submission-reviews', id, me.id];
  const submission = useQuery({
    queryKey: ['submission', id, me.id],
    queryFn: async ({ signal }) => {
      const current = await call(() =>
        api.GET('/api/v1/homework-submissions/{id}', {
          params: { path: { id } },
          signal,
          cache: 'no-store',
        }),
      );
      if (current.id !== id || current.userId !== me.id || current.homeworkId !== homework.id)
        throw new Error('当前提交已变化，请重新核对作业。');
      return current;
    },
    // 录像在转码时每 20 秒看一次
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) =>
      PROCESSING.includes(query.state.data?.mediaStatus ?? '')
        ? 20_000
        : query.state.data?.mediaStatus === 'READY'
          ? reviewDestination(
              query.state.data,
              notice,
              client.getQueryData<Awaited<ReturnType<typeof submissionReviews>>>(reviewKey)
                ?.items ?? [],
              homework.kind,
              opened,
            ).loadMedia
            ? 5000
            : 30000
          : query.state.data?.status === 'SUBMITTED' ||
              ['SECTION', 'IN_PERSON'].includes(query.state.data?.followUp ?? '')
            ? 30_000
            : false,
  });
  const reviews = useQuery({
    queryKey: reviewKey,
    queryFn: ({ signal }) => submissionReviews(id, signal),
    enabled: Boolean(submission.data && !submission.isError),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: submission.data?.status === 'SUBMITTED' ? 30_000 : false,
  });
  const ready = submission.data?.mediaStatus === 'READY';
  const list = reviews.isSuccess ? reviews.data.items : [];
  const { matched, focusId, loadMedia } = reviewDestination(
    submission.isSuccess ? submission.data : undefined,
    notice,
    list,
    homework.kind,
    opened,
  );
  const media = useQuery({
    queryKey: ['submission-media', id, me.id, 'student', submission.data?.attempt],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/media', { params: { path: { id } }, signal }),
      ),
    enabled: loadMedia,
    gcTime: 0,
    staleTime: 4 * 60_000,
  });
  const focused = useRef<string | null>(null);
  const focusKey = focusId && !(loadMedia && media.isPending) ? viewer + '/' + focusId : null;
  const focusPrimary = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !focusKey || focused.current === focusKey) return;
      focused.current = focusKey;
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: 'start' });
    },
    [focusKey],
  );
  const refreshReviews = async () => {
    await verifySession(client);
    const session = client.getQueryState<Me | null>(['me']);
    if (session?.status !== 'success' || session.data?.id !== me.id)
      throw new Error('当前账号已变化，请重新打开作业。');
    const result = await reviews.refetch({ cancelRefetch: false, throwOnError: true });
    return result.data?.items ?? [];
  };
  // A teacher can return a recording while the student is watching it. Refresh the
  // parent assignment as well, otherwise its submission form remains hidden.
  const currentStatus = submission.isSuccess ? submission.data.status : undefined;
  useEffect(() => {
    if (!currentStatus || currentStatus === homework.submissionStatus) return;
    void client.invalidateQueries({ queryKey: ['homework', homework.id, me.id] });
    void client.invalidateQueries({ queryKey: ['submission-reviews', id, me.id] });
  }, [client, currentStatus, homework.submissionStatus, homework.id, me.id, id]);

  if (submission.isPending) return <Skeleton rows={2} />;
  if (submission.isError)
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;
  const s = submission.data;
  const checkInDay = recent.data?.items.find((c) => c.id === s.checkInId)?.date;
  const points = practiceReviews(homework, list);
  const primary = points.find((p) => p.id === s.primaryCommentId);
  const byCount = new Map(points.map((point) => [point.count, point]));
  if (primary) byCount.delete(primary.count);
  const replay = primary ? [primary, ...byCount.values()] : [...byCount.values()];
  const haveMedia = loadMedia && !media.isError && Boolean(media.data?.url || media.data?.hlsUrl);
  const canRetry =
    s.status === 'RETURNED' &&
    s.attempt === 1 &&
    homework.recordingConsent !== 'OFFLINE' &&
    homework.recordingConsent !== 'OFFLINE_DONE' &&
    homework.status === 'OPEN' &&
    !isPastDue(homework.dueAt);

  return (
    <section className="mt-5">
      <div className="card mx-4 px-4 py-4">
        <p className="title text-[1.0625rem]">{SUBMISSION_STATUS[s.status]}</p>
        {s.attempt > 1 && (
          <p className="mt-1 text-sm font-semibold text-navy">第 2 次提交 · 已用完重交机会</p>
        )}
        {notice?.commentId && !matched && (
          <p className="mt-1 text-sm text-muted">这条通知未对应当前主点评，已为你打开最新提交。</p>
        )}
        <p className="mt-1 text-sm text-muted">
          {TIME.format(new Date(s.submittedAt))} 交的
          {homework.kind !== 'CHECKIN' &&
            ` · 保存到 ${DATE.format(new Date(s.retainUntil))}，之后自动删除`}
        </p>
        {s.status === 'RETURNED' && (
          <p className="mt-2 border-l-[3px] border-zhu pl-3 text-[0.9375rem] leading-relaxed text-zhu-text">
            老师说：{s.returnReason || '请重新练习。'}
            {canRetry && <span className="mt-1 block text-muted">截止前还可以重交一次。</span>}
          </p>
        )}
        {s.note && (
          <p className="mt-2 border-l-[3px] border-zhu pl-3 text-[0.9375rem] leading-relaxed text-zhu-text">
            我的留言：{s.note}
          </p>
        )}
        {s.status === 'GRADED' && (s.grade != null || s.feedback || s.outcome) && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="title text-base text-navy">
              {s.outcome ? '复核 · ' + outcomeLabels[s.outcome] : '老师的总评'}
              {s.grade != null && (
                <span className="ml-2 font-num text-2xl text-field">{s.grade}</span>
              )}
            </p>
            {s.feedback && <p className="lesson-copy mt-1">{s.feedback}</p>}
            {s.followUp && <p className="mt-2 text-sm text-navy">{followUpLabels[s.followUp]}</p>}
            {s.followUp && s.followUp !== 'DONE' && (
              <p className="mt-1 text-sm text-muted">
                {s.followUp === 'SECTION'
                  ? '请按反馈练习，等老师安排分排。'
                  : '请和老师约时间当面核对。'}
                无需再提交。
              </p>
            )}
          </div>
        )}
      </div>

      {homework.kind === 'CHECKIN' ? (
        <p className="mx-4 mt-3 text-sm text-muted">
          {s.lessonPassedAt
            ? TIME.format(new Date(s.lessonPassedAt)) + ' 完成了指定课时。'
            : checkInDay
              ? `交的是 ${dayLabel(checkInDay)} 的打卡。`
              : '交的是一次打卡记录。'}
        </p>
      ) : PROCESSING.includes(s.mediaStatus) ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          素材正在处理，几分钟后就能播放。
        </div>
      ) : s.mediaStatus === 'FAILED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-zhu-text">
          素材没能处理成功，请告诉老师。
        </div>
      ) : s.mediaStatus === 'EXPIRED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          素材已过保存期，无法再播放。
        </div>
      ) : ready && !loadMedia ? (
        <div className="mx-4 mt-3">
          <button
            type="button"
            className="btn btn-ghost w-full gap-2"
            onClick={() => setRequested(viewer)}
          >
            <CirclePlay aria-hidden="true" className="size-5 shrink-0" />
            {homework.kind === 'AUDIO' ? '听作业录音' : '回看作业录像'}
          </button>
        </div>
      ) : loadMedia && media.isError ? (
        <ErrorState error={media.error} retry={() => void media.refetch()} />
      ) : media.isPending && ready ? (
        <Skeleton rows={1} />
      ) : haveMedia && media.data ? (
        <div className="mt-3">
          <ReviewPlayer
            media={media.data}
            kind={homework.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO'}
            reviews={list}
            primaryId={s.primaryCommentId}
            timing={s.originalTiming}
            onPrimaryMount={focusKey ? focusPrimary : undefined}
            onRefreshReviews={refreshReviews}
            onRefresh={() => void media.refetch()}
          />
        </div>
      ) : ready ? (
        <p className="mx-4 mt-3 text-sm text-muted">素材暂时无法打开。</p>
      ) : null}

      {reviews.isError ? (
        <ErrorState error={reviews.error} retry={() => void reviews.refetch()} />
      ) : (
        !haveMedia && (
          <ReviewList
            reviews={list}
            primaryId={s.primaryCommentId}
            onPrimaryMount={focusKey ? focusPrimary : undefined}
            onRefreshReviews={refreshReviews}
          />
        )
      )}
      {s.primaryCommentId &&
        reviews.isSuccess &&
        !list.some((row) => row.id === s.primaryCommentId) && (
          <p className="mx-4 mt-3 text-sm text-muted">主点评暂时不可用，请参考老师的退回说明。</p>
        )}
      {replay.length > 0 && (
        <div className="card-flat mx-4 mt-4 px-4 py-3">
          <h3 className="title break-words text-base text-navy">
            回到「{homework.practiceTarget?.set}」练习
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {replay.map((point) => (
              <Link
                key={point.id}
                className="btn btn-ghost"
                href={practiceHref(homework, point.id)!}
              >
                {point === primary ? '先改' : '再练'}第 {point.count} 拍
              </Link>
            ))}
          </div>
        </div>
      )}
      {canRetry && (homework.kind === 'CHECKIN' || recordingAllowed(homework)) && (
        <div className="mx-4 mt-4">
          <a href="#submit-practice" className="btn btn-ghost">
            练好后重交
          </a>
        </div>
      )}
      {s.status === 'SUBMITTED' && reviews.isSuccess && !list.length && (
        <p className="mx-4 mt-3 text-sm text-muted">
          {homework.kind === 'CHECKIN'
            ? '老师点评后，消息里会提醒你。'
            : '老师点评后，消息里会提醒你回来看点评。'}
        </p>
      )}
    </section>
  );
}
