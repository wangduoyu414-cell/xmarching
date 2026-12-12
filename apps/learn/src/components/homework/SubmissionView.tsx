'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '@/components/States';
import { ReviewList, ReviewPlayer } from '@/components/review/ReviewPlayer';
import { api, call, type Me } from '@/lib/client';
import { dayLabel, useRecentCheckIns } from '@/lib/checkin';
import { type Homework, isPastDue, recordingAllowed, SUBMISSION_STATUS } from '@/lib/homework';
import { submissionReviews } from '@/lib/homework-pages';
import { followUpLabels, notificationMatches, outcomeLabels } from '@/lib/review-timing';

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
  const recent = useRecentCheckIns(me);
  const submission = useQuery({
    queryKey: ['submission', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}', { params: { path: { id } }, signal }),
      ),
    // 录像在转码时每 20 秒看一次
    refetchInterval: (query) =>
      PROCESSING.includes(query.state.data?.mediaStatus ?? '')
        ? 20_000
        : query.state.data?.mediaStatus === 'READY'
          ? 5000
          : false,
  });
  const ready = submission.data?.mediaStatus === 'READY';
  const media = useQuery({
    queryKey: ['submission-media', id, me.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/media', { params: { path: { id } }, signal }),
      ),
    enabled: ready && !submission.isError && homework.kind !== 'CHECKIN',
    staleTime: 4 * 60_000,
  });
  const reviews = useQuery({
    queryKey: ['submission-reviews', id, me.id],
    queryFn: ({ signal }) => submissionReviews(id, signal),
    enabled: Boolean(submission.data && !submission.isError),
  });

  if (submission.isPending) return <Skeleton rows={2} />;
  if (submission.isError)
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;
  const s = submission.data;
  const checkInDay = recent.data?.items.find((c) => c.id === s.checkInId)?.date;
  const list = reviews.isSuccess ? reviews.data.items : [];
  const matched = notificationMatches(s, notice);
  const haveMedia = ready && !media.isError && Boolean(media.data?.url || media.data?.hlsUrl);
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
          <p className="mt-2 text-sm">
            老师说：{s.returnReason || '请重新练习。'}
            {canRetry && <span className="mt-1 block text-muted">截止前还可以重交一次。</span>}
          </p>
        )}
        {s.note && <p className="mt-2 text-sm">我的留言：{s.note}</p>}
        {s.status === 'GRADED' && (s.grade != null || s.feedback || s.outcome) && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-sm font-semibold">
              {s.outcome ? '复核 · ' + outcomeLabels[s.outcome] : '老师的总评'}
              {s.grade != null && (
                <span className="ml-2 font-num text-xl text-navy">{s.grade}</span>
              )}
            </p>
            {s.feedback && <p className="mt-1 leading-relaxed">{s.feedback}</p>}
            {s.followUp && <p className="mt-2 text-sm text-navy">{followUpLabels[s.followUp]}</p>}
          </div>
        )}
      </div>

      {homework.kind === 'CHECKIN' ? (
        <p className="mx-4 mt-3 text-sm text-muted">
          {checkInDay ? `交的是 ${dayLabel(checkInDay)} 的打卡。` : '交的是一次打卡记录。'}
        </p>
      ) : PROCESSING.includes(s.mediaStatus) ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          素材正在处理，几分钟后就能播放。
        </div>
      ) : s.mediaStatus === 'FAILED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-zhu">
          素材没能处理成功，请告诉老师。
        </div>
      ) : s.mediaStatus === 'EXPIRED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          素材已过保存期，无法再播放。
        </div>
      ) : media.isError ? (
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
            autoFocusPoint={matched}
            onRefresh={() => void media.refetch()}
          />
        </div>
      ) : ready ? (
        <p className="mx-4 mt-3 text-sm text-muted">素材暂时无法打开。</p>
      ) : null}

      {reviews.isError ? (
        <ErrorState error={reviews.error} retry={() => void reviews.refetch()} />
      ) : (
        !haveMedia && <ReviewList reviews={list} primaryId={s.primaryCommentId} />
      )}
      {s.primaryCommentId &&
        reviews.isSuccess &&
        !list.some((row) => row.id === s.primaryCommentId) && (
          <p className="mx-4 mt-3 text-sm text-muted">主点评暂时不可用，请参考老师的退回说明。</p>
        )}
      {canRetry && homework.kind !== 'CHECKIN' && recordingAllowed(homework) && (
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
