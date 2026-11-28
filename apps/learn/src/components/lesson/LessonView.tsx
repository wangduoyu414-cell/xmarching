'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { expandBeats, TimelineFormatError } from '@xmarching/timeline';
import { Lock, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { StampDrop } from '@/components/checkin/StampDrop';
import { LESSON_KIND } from '@/components/courses/CourseDetailView';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, disabledFeature, type Lesson, type LessonPlay } from '@/lib/client';
import { beijingToday, type CheckIn, useDayCheckIns } from '@/lib/checkin';
import { minutes } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { BeatPlayer } from './BeatPlayer';
import { VideoPlayer } from './VideoPlayer';

/**
 * 课时页（09 §4.2）：视频课用加密播放凭证和动态水印；示范跟练、队形课按拍点表播放。
 * 3D 示范员接入前，拍点表先用平面的拍点播放器走完整（WP1.9 验收“按拍点表完整播放”）。
 */
export function LessonView({ id, courseSlug }: { id: string; courseSlug?: string }) {
  const { me, loading } = useMe();
  const lesson = useQuery({
    queryKey: ['lesson', id],
    queryFn: () => call(() => api.GET('/api/v1/lessons/{id}', { params: { path: { id } } })),
    enabled: !loading,
  });
  // 从课程页进来时带着课程标识：返回回到这门课；“学堂课程”开关关着时，新的课时接口被挡，
  // 就用课程详情里的这一课，照常领播放凭证（原有的播放接口不受开关影响）
  const course = useQuery({
    queryKey: ['course', courseSlug],
    queryFn: () =>
      call(() => api.GET('/api/v1/courses/{slug}', { params: { path: { slug: courseSlug! } } })),
    enabled: Boolean(courseSlug),
  });
  const item = course.data?.lessons.find((l) => l.id === id);
  const fallback: Lesson | null =
    disabledFeature(lesson.error) && course.data && item
      ? {
          id,
          courseId: course.data.id,
          course: { slug: course.data.slug, title: course.data.title },
          title: item.title,
          summary: item.summary ?? '',
          tips: [],
          mistakes: [],
          kind: item.kind ?? 'VIDEO',
          durationSec: item.durationSec ?? 0,
          freePreview: item.freePreview,
          accessAllowed: item.ready && item.accessAllowed !== false,
          ...(item.timelineId ? { timelineId: item.timelineId } : {}),
        }
      : null;

  const body = () => {
    if (lesson.isPending || (disabledFeature(lesson.error) && course.isPending && courseSlug))
      return <Skeleton rows={3} />;
    const data = lesson.data ?? fallback;
    if (!data) {
      if (!me) return <LoginCard body="这节课需要登录后学习。学堂和官网用同一个账号。" />;
      return <ErrorState error={lesson.error} retry={() => void lesson.refetch()} />;
    }
    if (!data.accessAllowed)
      return (
        <div className="card mx-4 mt-6 px-5 py-6">
          <Lock aria-hidden="true" className="size-6 text-navy" />
          <p className="title mt-3 text-lg">这节课还没解锁</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {data.accessReason ?? '先学完前面的课时，或者开通这门课。'}
          </p>
        </div>
      );
    if (data.kind === 'QUIZ')
      return <Empty title="小测即将上线" body="课程工坊里的小测上线后，在这里作答。" />;
    return <Playback lesson={data} />;
  };

  const shown = lesson.data ?? fallback;
  const kind = shown ? LESSON_KIND[shown.kind] : null;
  const slug = courseSlug ?? shown?.course.slug;
  const back = slug ? `/courses/${encodeURIComponent(slug)}` : '/courses';
  return (
    <main className="min-h-dvh bg-paper pb-10">
      <AppBar title={shown?.title ?? '课时'} back={back} />
      {body()}
      {shown && kind && (
        <section className="px-4 pt-5">
          <p className="text-xs font-semibold text-faint">
            {shown.course.title} · {kind.label}
            {shown.durationSec ? ` · ${minutes(shown.durationSec)}` : ''}
          </p>
          <h2 className="title mt-1 text-[1.25rem] leading-snug">{shown.title}</h2>
          {shown.summary && (
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{shown.summary}</p>
          )}
          <Guidance tips={shown.tips} mistakes={shown.mistakes} />
        </section>
      )}
    </main>
  );
}

/** 要领卡和常见错误（09 §4.2）：没开通这门课时接口给空数组，这里就不显示 */
function Guidance({ tips, mistakes }: { tips: string[]; mistakes: string[] }) {
  if (!tips.length && !mistakes.length) return null;
  return (
    <>
      {tips.length > 0 && (
        <div className="card mt-5 px-4 py-4">
          <h3 className="title text-base">要领</h3>
          <ol className="mt-3 space-y-3">
            {tips.map((tip, index) => (
              <li key={index} className="flex gap-3 leading-6">
                <span className="w-5 shrink-0 font-num text-lg font-semibold text-navy">
                  {index + 1}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {mistakes.length > 0 && (
        <div className="card-flat mt-3 px-4 py-4">
          <h3 className="title text-base">常见错误</h3>
          <ul className="mt-3 space-y-2.5">
            {mistakes.map((mistake, index) => (
              <li key={index} className="flex gap-2.5 leading-6">
                <X aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted" />
                <span>{mistake}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** 先领播放凭证（同一账号在别处开始播放后失效），再按模式挑播放器 */
function Playback({ lesson }: { lesson: Lesson }) {
  const queryClient = useQueryClient();
  const { me } = useMe();
  const stamped = useStampOnComplete(me, lesson.id);
  const play = useQuery({
    queryKey: ['lesson-play', lesson.id],
    queryFn: () =>
      call(() => api.POST('/api/v1/lessons/{id}/play', { params: { path: { id: lesson.id } } })),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const usesTimeline =
    play.data?.mode === 'TIMELINE' || lesson.kind === 'AVATAR_3D' || lesson.kind === 'DRILL_3D';
  const timeline = useQuery({
    queryKey: ['lesson-timeline', lesson.id],
    queryFn: () =>
      call(() => api.GET('/api/v1/lessons/{id}/timeline', { params: { path: { id: lesson.id } } })),
    enabled: usesTimeline && Boolean(lesson.timelineId),
  });
  const progress = useMutation({
    mutationFn: (body: { positionSec: number; durationSec?: number }) =>
      call(() =>
        api.POST('/api/v1/lessons/{id}/progress', {
          params: { path: { id: lesson.id } },
          body: { playToken: play.data!.playToken, ...body },
        }),
      ),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['my-learning'] });
      void queryClient.invalidateQueries({ queryKey: ['course'] });
      if (result.completed) stamped.check();
    },
  });
  const report = useCallback(
    (positionSec: number) => {
      if (!play.data?.progressTracked) return;
      progress.mutate({
        positionSec: Math.max(0, Math.round(positionSec)),
        ...(lesson.durationSec ? { durationSec: lesson.durationSec } : {}),
      });
    },
    // progress.mutate 是稳定的引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [play.data, lesson.durationSec],
  );
  const sheet = useMemo(() => {
    if (!timeline.data?.data) return null;
    try {
      return expandBeats(timeline.data.data);
    } catch (error) {
      if (error instanceof TimelineFormatError) return error;
      throw error;
    }
  }, [timeline.data]);

  if (play.isPending) return <Skeleton rows={2} />;
  if (play.isError) return <ErrorState error={play.error} retry={() => void play.refetch()} />;
  if (usesTimeline) {
    if (timeline.isPending) return <Skeleton rows={2} />;
    if (timeline.isError)
      return <ErrorState error={timeline.error} retry={() => void timeline.refetch()} />;
    if (!sheet || sheet instanceof TimelineFormatError)
      return (
        <Empty
          art="paused"
          title="拍点表还没准备好"
          body={
            sheet instanceof TimelineFormatError ? sheet.message : '课程工坊上传拍点表后就能跟练。'
          }
        />
      );
    return (
      <>
        <BeatPlayer sheet={sheet} onProgress={report} />
        {stamped.drop}
      </>
    );
  }
  return (
    <>
      <VideoStage play={play.data} onProgress={report} />
      {stamped.drop}
    </>
  );
}

/**
 * 学完一节课，后端会自动打卡（WP1.10）。进度接口只回“学完了”，所以学完后再看一眼今天的打卡：
 * 比打开这节课时多出来，就是这次学完打上的卡，盖章；今天已经因为别的练习打过卡就不再盖。
 */
function useStampOnComplete(me: ReturnType<typeof useMe>['me'], lessonId: string) {
  const today = beijingToday();
  const day = useDayCheckIns(me, today);
  const before = useRef<number | null>(null);
  const [dropped, setDropped] = useState<CheckIn | null>(null);
  useEffect(() => {
    if (day.isSuccess && before.current === null) before.current = day.data.items.length;
  }, [day.isSuccess, day.data]);
  const refetch = day.refetch;
  const check = useCallback(() => {
    if (before.current === null) return;
    void refetch().then(({ data }) => {
      const items = data?.items ?? [];
      if (before.current === null || items.length <= before.current) return;
      before.current = items.length;
      setDropped(items.find((c) => c.lessonId === lessonId) ?? items[0] ?? null);
    });
  }, [refetch, lessonId]);
  return {
    check,
    drop: dropped && <StampDrop checkIn={dropped} onClose={() => setDropped(null)} />,
  };
}

function VideoStage({ play, onProgress }: { play: LessonPlay; onProgress: (sec: number) => void }) {
  if (play.mode === 'HLS' && play.hlsUrl)
    return (
      <VideoPlayer
        src={play.hlsUrl}
        watermark={play.watermark}
        resumeAt={play.resumeAt}
        onProgress={onProgress}
      />
    );
  return (
    <Empty art="paused" title="这段视频暂时播放不了" body="加密视频的播放器正在接入，稍后再来。" />
  );
}
