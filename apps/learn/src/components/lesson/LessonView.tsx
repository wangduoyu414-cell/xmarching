'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseTimelineV1, TimelineFormatError } from '@xmarching/timeline';
import { clsx } from 'clsx';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Lock,
  Wrench,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { StampDrop } from '@/components/checkin/StampDrop';
import { LESSON_KIND } from '@/components/courses/CourseDetailView';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { reportActivityEvent } from '@/lib/activity';
import { beijingToday, type CheckIn, useDayCheckIns } from '@/lib/checkin';
import {
  api,
  call,
  disabledFeature,
  type Lesson,
  type LessonItem,
  type LessonPlay,
} from '@/lib/client';
import { useFeatureAvailable } from '@/lib/features';
import { isPastDue, recordingAllowed } from '@/lib/homework';
import { targetText } from '@/lib/review-timing';
import { minutes } from '@/lib/learn';
import { lessonOpen, neighborLessons } from '@/lib/lesson-nav';
import type { PracticeDemo, DemoListener } from '@/lib/practice';
import { useMe } from '@/lib/session';
import { AssessmentPanel } from './AssessmentPanel';
import { VideoPlayer } from './VideoPlayer';
import { LessonCueSheet } from './LessonCueSheet';
import { lessonCueContext } from '@/lib/lesson-cues';

const Timeline3DPlayer = dynamic(
  () => import('./Timeline3DPlayer').then((m) => m.Timeline3DPlayer),
  { ssr: false, loading: () => <Skeleton rows={3} /> },
);

/**
 * 课时页（09 §4.2）：视频课用加密播放凭证和动态水印；示范跟练、队形课与带拍点自测课走 3D 时间轴播放器（WebGL 降级为 2D 拍点表）。
 * 手机和电脑同一个顺序（B4）：播放器 → 标题 → 上一节 / 下一节 → 要领与常见错误 → 收起的跟练工具。
 * 电脑上课程目录在右侧栏，手机上在最后。
 */
export function LessonView({
  id,
  courseSlug,
  homeworkId,
}: {
  id: string;
  courseSlug?: string;
  homeworkId?: string;
}) {
  const { me, loading } = useMe();
  const [demo, setDemo] = useState<PracticeDemo>({ playing: false });
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const homework = useQuery({
    queryKey: ['homework', homeworkId, me?.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/homework/{id}', { params: { path: { id: homeworkId! } }, signal }),
      ),
    enabled: Boolean(me && homeworkId && /^[a-z0-9_-]{1,26}$/i.test(homeworkId)),
  });
  const task = me && homework.isSuccess && homework.data.lesson?.id === id ? homework.data : null;
  const record =
    task &&
    task.kind !== 'CHECKIN' &&
    recordingAllowed(task) &&
    task.status === 'OPEN' &&
    !isPastDue(task.dueAt) &&
    (!task.submissionStatus || task.submissionStatus === 'RETURNED');
  const lesson = useQuery({
    queryKey: ['lesson', id, me?.id],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/lessons/{id}', { params: { path: { id } }, signal })),
    enabled: !loading,
  });
  // 从课程页进来时带着课程标识；直接打开课时页时，课时详情返回 course.slug 后再拉课程目录供侧栏切换
  const resolvedSlug = courseSlug ?? lesson.data?.course.slug;
  const course = useQuery({
    queryKey: ['course', resolvedSlug, me?.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/courses/{slug}', { params: { path: { slug: resolvedSlug! } }, signal }),
      ),
    enabled: Boolean(resolvedSlug),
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
        <div className="card mx-4 mt-6 px-5 py-6 lg:mx-0 lg:mt-0">
          <Lock aria-hidden="true" className="size-6 text-navy" />
          <p className="title mt-3 text-lg">这节课还没解锁</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {data.accessReason ?? '先学完前面的课时，或者开通这门课。'}
          </p>
          {/* 登录、开通会员、购买、阶段解锁的说明都在课程页顶部 */}
          <Link
            href={`/courses/${encodeURIComponent(courseSlug ?? data.course.slug)}`}
            className="btn btn-navy btn-sm mt-4"
          >
            去课程页看看怎么解锁
          </Link>
        </div>
      );
    if (data.kind === 'QUIZ' && !data.timelineId)
      return <Empty title="小测即将上线" body="课程工坊里的小测上线后，在这里作答。" />;
    return (
      <div className="relative scroll-mt-20 lg:flex lg:items-start lg:gap-2">
        <div className="min-w-0 flex-1">
          <Playback key={`${me?.id ?? 'anonymous'}:${data.id}`} lesson={data} onDemo={setDemo} />
        </div>
        <div
          ref={setContainer}
          className="pointer-events-none absolute inset-0 lg:static lg:empty:hidden"
        />
      </div>
    );
  };

  const shown = lesson.data ?? fallback;
  const kind = shown ? LESSON_KIND[shown.kind] : null;
  const slug = courseSlug ?? shown?.course.slug;
  const back = slug ? `/courses/${encodeURIComponent(slug)}` : '/courses';
  const tocLessons = course.data?.lessons ?? [];
  const hasSidebar = tocLessons.length > 0 && Boolean(slug);
  const nav = neighborLessons(tocLessons, id);

  return (
    <main className="min-h-dvh bg-paper pb-10">
      <AppBar title={shown?.title ?? '课时'} back={task ? '/homework/' + task.id : back} />
      {task && (
        <div className="mx-4 my-3 flex flex-wrap items-center justify-between gap-2 rounded-[4px] bg-surface px-3 py-2 text-sm">
          <p className="min-w-0 break-words font-semibold text-navy">
            老师要求 · {task.practiceTarget ? targetText(task.practiceTarget) : task.title}
          </p>
          <Link
            href={'/homework/' + task.id + (record ? '#submit-practice' : '')}
            className="btn btn-ghost btn-sm"
          >
            {record ? '回作业按要求录制' : '回到作业'}
          </Link>
        </div>
      )}
      <div
        className={clsx(
          hasSidebar &&
            'lg:grid lg:grid-cols-[minmax(0,1.5fr)_21rem] lg:items-start lg:gap-6 lg:px-4 lg:pt-4',
        )}
      >
        <div className="min-w-0">
          {body()}
          {shown && kind && (
            <section className={clsx('px-4 pt-5', hasSidebar && 'lg:px-0')}>
              <p className="text-xs font-semibold text-faint">
                {shown.course.title} · {kind.label}
                {shown.durationSec ? ` · ${minutes(shown.durationSec)}` : ''}
              </p>
              <h2 className="title mt-1 text-[1.25rem] leading-snug">
                {shown.title}
                {(shown.kind === 'DRILL_3D' || shown.kind === 'AVATAR_3D') && (
                  <span className="ml-2 inline-block rounded bg-surface px-2 py-1 align-middle text-xs font-medium text-muted">
                    节拍与站位示意
                  </span>
                )}
              </h2>
              {(shown.kind === 'DRILL_3D' || shown.kind === 'AVATAR_3D') && (
                <p className="mt-2 text-sm text-muted">
                  3D 小人只演示节拍、步伐和站位。乐器、旗舞和指挥的技术动作请看真人视频课时。
                </p>
              )}
              {shown.summary && (
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{shown.summary}</p>
              )}
              {nav && slug && <LessonNav nav={nav} slug={slug} />}
              <Guidance tips={shown.tips} mistakes={shown.mistakes} />
              {me && (
                <PracticeTools
                  key={shown.id}
                  lessonId={shown.id}
                  lessonSec={shown.durationSec}
                  container={container}
                  demo={demo}
                  canAssess={shown.accessAllowed}
                />
              )}
            </section>
          )}
        </div>

        {hasSidebar && slug && (
          <aside
            aria-label="课程目录"
            className="mt-6 px-4 lg:sticky lg:top-[7.5rem] lg:mt-0 lg:px-0"
          >
            <CourseToc
              courseTitle={course.data?.title ?? shown?.course.title ?? '课程目录'}
              slug={slug}
              lessons={tocLessons}
              currentId={id}
            />
          </aside>
        )}
      </div>
    </main>
  );
}

/** 课程课时目录（桌面侧栏 & 移动端文末快速切课） */
function CourseToc({
  courseTitle,
  slug,
  lessons,
  currentId,
}: {
  courseTitle: string;
  slug: string;
  lessons: LessonItem[];
  currentId: string;
}) {
  return (
    <section className="card-flat overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface/60 px-4 py-2.5">
        <h3 className="title truncate text-sm text-navy">课程目录</h3>
        <Link
          href={`/courses/${encodeURIComponent(slug)}`}
          className="shrink-0 text-xs font-semibold text-navy hover:underline"
        >
          {lessons.length} 课时
        </Link>
      </div>
      <p className="border-b border-line px-4 py-2 text-xs text-muted">{courseTitle}</p>
      <ol className="max-h-[22rem] divide-y divide-line overflow-y-auto">
        {lessons.map((l, idx) => {
          const active = l.id === currentId;
          const open = lessonOpen(l);
          const k = LESSON_KIND[l.kind ?? 'VIDEO'];
          const inner = (
            <>
              <span className="w-5 shrink-0 font-num text-xs text-faint">{idx + 1}</span>
              <span className="min-w-0 flex-1">
                <span
                  className={clsx(
                    'block truncate text-sm',
                    active
                      ? 'font-semibold text-navy'
                      : open
                        ? 'font-medium text-ink'
                        : 'text-faint',
                  )}
                >
                  {l.title}
                </span>
                <span className="block text-xs text-faint">
                  {k.label}
                  {l.durationSec ? ` · ${minutes(l.durationSec)}` : ''}
                </span>
              </span>
              {l.completed ? (
                <span
                  aria-label="已学完"
                  className="grid size-5 shrink-0 place-items-center rounded-full bg-lv text-white"
                >
                  <Check aria-hidden="true" className="size-3.5" />
                </span>
              ) : !open ? (
                <Lock aria-label="未解锁" className="size-3.5 shrink-0 text-faint" />
              ) : null}
            </>
          );
          return (
            <li key={l.id}>
              {open ? (
                <Link
                  href={`/lessons/${l.id}?course=${encodeURIComponent(slug)}`}
                  aria-current={active ? 'page' : undefined}
                  className={clsx(
                    'flex items-center gap-2.5 border-l-2 px-3.5 py-2.5 transition-colors',
                    active
                      ? 'border-l-navy bg-surface/75'
                      : 'border-l-transparent hover:bg-surface/40',
                  )}
                >
                  {inner}
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 border-l-2 border-l-transparent px-3.5 py-2.5">
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * 上一节 / 下一节（B4）：按课程目录的顺序。进不去的课时带锁、写明“未解锁”或“准备中”，
 * 点了去课程页，那里有登录、开通会员、购买等现成的开通引导；最后一节换成“回到课程”。
 */
function LessonNav({
  nav,
  slug,
}: {
  nav: NonNullable<ReturnType<typeof neighborLessons<LessonItem>>>;
  slug: string;
}) {
  const coursePath = `/courses/${encodeURIComponent(slug)}`;
  return (
    <nav aria-label="上一节和下一节" className="mt-5 grid grid-cols-2 gap-2">
      {nav.prev ? (
        <NavCell lesson={nav.prev} n={nav.index} dir="prev" slug={slug} />
      ) : (
        <span aria-hidden="true" />
      )}
      {nav.next ? (
        <NavCell lesson={nav.next} n={nav.index + 2} dir="next" slug={slug} />
      ) : (
        <Link
          href={coursePath}
          className="card-flat flex min-h-14 flex-row-reverse items-center gap-2 px-3 py-2.5 text-right transition-colors hover:bg-surface/40"
        >
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-faint">已是最后一节</span>
            <span className="block truncate text-sm font-semibold text-navy">回到课程</span>
          </span>
        </Link>
      )}
    </nav>
  );
}

function NavCell({
  lesson,
  n,
  dir,
  slug,
}: {
  lesson: LessonItem;
  n: number;
  dir: 'prev' | 'next';
  slug: string;
}) {
  const open = lessonOpen(lesson);
  const word = dir === 'prev' ? '上一节' : '下一节';
  const state = open ? `第 ${n} 节` : lesson.ready ? '未解锁' : '准备中';
  const Icon = dir === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <Link
      href={
        open
          ? `/lessons/${lesson.id}?course=${encodeURIComponent(slug)}`
          : `/courses/${encodeURIComponent(slug)}`
      }
      aria-label={
        open ? `${word}：${lesson.title}` : `${word}：${lesson.title}（${state}，去课程页看看）`
      }
      className={clsx(
        'card-flat flex min-h-14 items-center gap-2 px-3 py-2.5 transition-colors hover:bg-surface/40',
        dir === 'next' && 'flex-row-reverse text-right',
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0 text-faint" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-faint">
          {word} · {state}
        </span>
        <span
          className={clsx(
            'mt-0.5 line-clamp-2 text-sm leading-snug font-semibold text-balance',
            open ? 'text-ink' : 'text-faint',
          )}
        >
          {!open && (
            <Lock aria-hidden="true" className="mr-1 inline-block size-3.5 align-[-0.125em]" />
          )}
          {lesson.title}
        </span>
      </span>
    </Link>
  );
}

/**
 * 跟练工具（B4）：默认收起，免得把要领挤到下面。第一次展开才加载自测面板，
 * 摄像头、麦克风的隐私说明和同意在面板最上面；收起即释放摄像头与麦克风。
 */
function PracticeTools({
  lessonId,
  canAssess,
  lessonSec,
  container,
  demo,
}: {
  lessonId: string;
  canAssess: boolean;
  lessonSec?: number;
  container: HTMLDivElement | null;
  demo: PracticeDemo;
}) {
  const companionOn = useFeatureAvailable('companion');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement | null>(null);
  const panelId = `lesson-tools-${lessonId}`;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    // 工具条在屏幕下半截时，展开后把它挪到顶栏下面，隐私说明就落在第一屏
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.45) {
        el.scrollIntoView({ block: 'start' });
      }
    });
  };
  // 设备自检始终显示（不依赖任何开关），副标题按实际内容拼
  const subtitle = [
    ...(canAssess ? ['跟练镜、打击乐 8 拍自测'] : []),
    ...(companionOn ? ['问 AI 伴学、请老师答疑'] : []),
    '设备自检',
  ].join('、');
  return (
    <section ref={ref} className="mt-5 scroll-mt-14 lg:scroll-mt-[7.5rem]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="card-flat flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface/40"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-navy">
          <Dumbbell aria-hidden="true" className="size-[1.125rem]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold">跟练工具</span>
          <span className="block text-xs text-muted">{subtitle}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={clsx('size-5 shrink-0 text-faint transition-transform', open && 'rotate-180')}
        />
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              {companionOn && (
                <Link
                  href={`/companion?lessonId=${encodeURIComponent(lessonId)}`}
                  className="btn btn-ghost btn-sm"
                >
                  <Bot aria-hidden="true" className="size-4 text-navy" />问 AI 伴学 / 请老师答疑
                </Link>
              )}
              <Link href="/device-check" className="btn btn-ghost btn-sm">
                <Wrench aria-hidden="true" className="size-4 text-navy" />
                设备自检
              </Link>
            </div>
            {canAssess && (
              <AssessmentPanel
                lessonId={lessonId}
                lessonSec={lessonSec}
                container={container}
                demo={demo}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** 要领卡和常见错误（09 §4.2）：没开通这门课时接口给空数组，这里就不显示 */
function Guidance({ tips, mistakes }: { tips: string[]; mistakes: string[] }) {
  if (!tips.length && !mistakes.length) return null;
  return (
    <div className="mt-5 space-y-3">
      {tips.length > 0 && (
        <div className="card px-4 py-4">
          <h3 className="title text-base">要领</h3>
          <ol className="mt-3 space-y-3">
            {tips.map((tip, index) => (
              <li key={index} className="flex gap-3 text-sm leading-6">
                <span className="w-5 shrink-0 font-num text-base font-semibold text-navy">
                  {index + 1}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {mistakes.length > 0 && (
        <div className="card-flat px-4 py-4">
          <h3 className="title text-base">常见错误</h3>
          <ul className="mt-3 space-y-2.5">
            {mistakes.map((mistake, index) => (
              <li key={index} className="flex gap-2.5 text-sm leading-6">
                <X aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted" />
                <span>{mistake}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 先领播放凭证（同一账号在别处开始播放后失效），再按模式挑播放器 */
function Playback({ lesson, onDemo }: { lesson: Lesson; onDemo: DemoListener }) {
  const queryClient = useQueryClient();
  const { me } = useMe();
  const stamped = useStampOnComplete(me, lesson.id);
  const play = useQuery({
    queryKey: ['lesson-play', lesson.id, me?.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.POST('/api/v1/lessons/{id}/play', { params: { path: { id: lesson.id } }, signal }),
      ),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const reportedStart = useRef<string | null>(null);
  useEffect(() => {
    if (!me || !play.isSuccess || reportedStart.current === lesson.id) return;
    reportedStart.current = lesson.id;
    reportActivityEvent({
      type: 'lesson_started',
      targetType: 'LESSON',
      targetId: lesson.id,
      entry: 'COURSE',
    });
  }, [me, play.isSuccess, lesson.id]);
  const usesTimeline =
    play.data?.mode === 'TIMELINE' ||
    lesson.kind === 'AVATAR_3D' ||
    lesson.kind === 'DRILL_3D' ||
    (lesson.kind === 'QUIZ' && Boolean(lesson.timelineId));
  const timeline = useQuery({
    queryKey: ['lesson-timeline', lesson.id, me?.id],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/lessons/{id}/timeline', { params: { path: { id: lesson.id } }, signal }),
      ),
    enabled: play.isSuccess && lesson.accessAllowed && usesTimeline && Boolean(lesson.timelineId),
    // Reuse the existing authoritative read to detect withdrawal; do not renew play tokens.
    refetchInterval: 5000,
    refetchOnWindowFocus: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: false,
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
  const parsedTimeline = useMemo(() => {
    if (!timeline.data?.data) return null;
    try {
      return parseTimelineV1(timeline.data.data, timeline.data.cues);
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
    if (!parsedTimeline || parsedTimeline instanceof TimelineFormatError)
      return (
        <Empty
          art="paused"
          title="拍点表还没准备好"
          body={
            parsedTimeline instanceof TimelineFormatError
              ? parsedTimeline.message
              : '课程工坊上传拍点表后就能跟练。'
          }
        />
      );
    const mode =
      lesson.kind === 'DRILL_3D' ? 'DRILL_3D' : lesson.kind === 'QUIZ' ? 'QUIZ' : 'AVATAR_3D';
    const cueContext = lessonCueContext({
      lessonId: lesson.id,
      actorId: me?.id,
      accessAllowed: lesson.accessAllowed,
      playSucceeded: play.isSuccess,
      timelineSucceeded: timeline.isSuccess,
      receipt: timeline.data,
    });
    return (
      <>
        <Timeline3DPlayer
          timeline={parsedTimeline}
          mode={mode}
          onProgress={report}
          onDemo={onDemo}
        />
        {cueContext && lesson.kind === 'DRILL_3D' && (
          <LessonCueSheet key={cueContext} context={cueContext} timeline={parsedTimeline} />
        )}
        {stamped.drop}
      </>
    );
  }
  return (
    <>
      <VideoStage play={play.data} onProgress={report} onDemo={onDemo} />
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

function VideoStage({
  play,
  onProgress,
  onDemo,
}: {
  play: LessonPlay;
  onProgress: (sec: number) => void;
  onDemo: DemoListener;
}) {
  if (play.mode === 'HLS' && play.hlsUrl)
    return (
      <VideoPlayer
        src={play.hlsUrl}
        watermark={play.watermark}
        resumeAt={play.resumeAt}
        onProgress={onProgress}
        onDemo={onDemo}
      />
    );
  return (
    <Empty art="paused" title="这段视频暂时播放不了" body="加密视频的播放器正在接入，稍后再来。" />
  );
}
