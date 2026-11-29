'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '@/components/States';
import { ReviewList, ReviewPlayer } from '@/components/review/ReviewPlayer';
import { api, call, type Me } from '@/lib/client';
import { dayLabel, useRecentCheckIns } from '@/lib/checkin';
import { type Homework, SUBMISSION_STATUS } from '@/lib/homework';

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
export function SubmissionView({ me, homework, id }: { me: Me; homework: Homework; id: string }) {
  const recent = useRecentCheckIns(me);
  const submission = useQuery({
    queryKey: ['submission', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/homework-submissions/{id}', { params: { path: { id } } })),
    // 录像在转码时每 20 秒看一次
    refetchInterval: (query) =>
      PROCESSING.includes(query.state.data?.mediaStatus ?? '') ? 20_000 : false,
  });
  const ready = submission.data?.mediaStatus === 'READY';
  const media = useQuery({
    queryKey: ['submission-media', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/homework-submissions/{id}/media', { params: { path: { id } } })),
    enabled: ready && homework.kind !== 'CHECKIN',
    staleTime: 5 * 60_000,
  });
  const reviews = useQuery({
    queryKey: ['submission-reviews', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/homework-submissions/{id}/comments', {
          params: { path: { id }, query: { pageSize: 100 } },
        }),
      ),
  });

  if (submission.isPending) return <Skeleton rows={2} />;
  if (submission.isError)
    return <ErrorState error={submission.error} retry={() => void submission.refetch()} />;
  const s = submission.data;
  const checkInDay = recent.data?.items.find((c) => c.id === s.checkInId)?.date;
  const list = reviews.data?.items ?? [];

  return (
    <section className="mt-5">
      <div className="card mx-4 px-4 py-4">
        <p className="title text-[1.0625rem]">{SUBMISSION_STATUS[s.status]}</p>
        <p className="mt-1 text-sm text-muted">
          {TIME.format(new Date(s.submittedAt))} 交的
          {homework.kind !== 'CHECKIN' &&
            ` · 保存到 ${DATE.format(new Date(s.retainUntil))}，之后自动删除`}
        </p>
        {s.status === 'RETURNED' && (
          <p className="mt-2 text-sm">
            老师说：{s.returnReason || '请重新录一遍。'}截止前可以重交一次。
          </p>
        )}
        {s.note && <p className="mt-2 text-sm">我的留言：{s.note}</p>}
        {s.status === 'GRADED' && (s.grade != null || s.feedback) && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="text-sm font-semibold">
              老师的总评
              {s.grade != null && (
                <span className="ml-2 font-num text-xl text-navy">{s.grade}</span>
              )}
            </p>
            {s.feedback && <p className="mt-1 leading-relaxed">{s.feedback}</p>}
          </div>
        )}
      </div>

      {homework.kind === 'CHECKIN' ? (
        <p className="mx-4 mt-3 text-sm text-muted">
          {checkInDay ? `交的是 ${dayLabel(checkInDay)} 的打卡。` : '交的是一次打卡记录。'}
        </p>
      ) : PROCESSING.includes(s.mediaStatus) ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          录像正在处理，几分钟后就能看，老师也是那时开始点评。
        </div>
      ) : s.mediaStatus === 'FAILED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-zhu">
          录像没能处理成功，请告诉老师。
        </div>
      ) : s.mediaStatus === 'EXPIRED' ? (
        <div className="card-flat mx-4 mt-3 px-4 py-4 text-sm text-muted">
          录像已过保存期，已经删除；老师的点评文字还在。
        </div>
      ) : media.isPending && ready ? (
        <Skeleton rows={1} />
      ) : media.data?.url || media.data?.hlsUrl ? (
        <div className="mt-3">
          <ReviewPlayer
            media={media.data}
            kind={homework.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO'}
            reviews={list}
          />
        </div>
      ) : null}

      {!(media.data?.url || media.data?.hlsUrl) && <ReviewList reviews={list} />}
      {s.status === 'SUBMITTED' && !list.length && (
        <p className="mx-4 mt-3 text-sm text-muted">
          {homework.kind === 'CHECKIN'
            ? '老师点评后，消息里会提醒你。'
            : '老师点评后，点评会按拍子标在你的录像上，消息里也会提醒你。'}
        </p>
      )}
    </section>
  );
}
