'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { expandBeats, TimelineFormatError } from '@xmarching/timeline';
import { Lock } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { AppBar } from '@/components/AppBar';
import { LESSON_KIND } from '@/components/courses/CourseDetailView';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, disabledFeature, type Lesson, type LessonPlay } from '@/lib/client';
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
          title: item.title,
          kind: item.kind ?? 'VIDEO',
          durationSec: item.durationSec ?? 0,
          freePreview: item.freePreview,
          accessAllowed: item.ready && item.accessAllowed !== false,
          ...(item.timelineId ? { timelineId: item.timelineId } : {}),
        }
      : null;
  const back = courseSlug ? `/courses/${encodeURIComponent(courseSlug)}` : '/courses';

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
  return (
    <main className="min-h-dvh bg-paper">
      <AppBar title={shown?.title ?? '课时'} back={back} />
      {body()}
      {shown && kind && (
        <section className="px-4 pt-5">
          <p className="text-xs font-semibold text-faint">
            {kind.label}
            {shown.durationSec ? ` · ${minutes(shown.durationSec)}` : ''}
          </p>
          <h2 className="title mt-1 text-[1.25rem] leading-snug">{shown.title}</h2>
        </section>
      )}
    </main>
  );
}

/** 先领播放凭证（同一账号在别处开始播放后失效），再按模式挑播放器 */
function Playback({ lesson }: { lesson: Lesson }) {
  const queryClient = useQueryClient();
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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-learning'] });
      void queryClient.invalidateQueries({ queryKey: ['course'] });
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
    return <BeatPlayer sheet={sheet} onProgress={report} />;
  }
  return <VideoStage play={play.data} onProgress={report} />;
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
