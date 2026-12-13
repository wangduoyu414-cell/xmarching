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
  CircleCheck,
  CircleX,
  Dumbbell,
  Lock,
  Play,
  Wrench,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import { targetText, type PracticeTarget } from '@/lib/review-timing';
import { minutes } from '@/lib/learn';
import { lessonCounts, lessonOpen, neighborLessons } from '@/lib/lesson-nav';
import type { PracticeDemo, DemoListener } from '@/lib/practice';
import { SessionPaused, useMe } from '@/lib/session';
import { useCourseDirectory } from '@/lib/use-course-directory';
import { AssessmentPanel } from './AssessmentPanel';
import { VideoPlayer, type VideoIntro } from './VideoPlayer';
import { lessonCueContext, lessonTargetBeat, playbackDenial } from '@/lib/lesson-cues';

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
  const resolvedSlug = lesson.data?.course.slug ?? courseSlug;
  const { course, lessons: tocLessons } = useCourseDirectory(resolvedSlug, me?.id);
  const item = tocLessons.find((l) => l.id === id);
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
    if (item && !item.ready)
      return <Empty art="paused" title="这节课还在准备中" body="可以先学目录中已开放的课时。" />;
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
            href={`/courses/${encodeURIComponent(data.course.slug)}`}
            className="btn btn-navy btn-sm mt-4"
          >
            去课程页看看怎么解锁
          </Link>
        </div>
      );
    if (data.kind === 'QUIZ' && !data.timelineId)
      return <Empty title="小测即将上线" body="课程工坊里的小测上线后，在这里作答。" />;
    return (
      <div className="min-w-0">
        <Playback
          key={`${me?.id ?? 'anonymous'}:${data.id}:${data.timelineId ?? ''}`}
          lesson={data}
          courseCover={course.data?.id === data.courseId ? course.data.cover?.url : undefined}
          onDemo={setDemo}
          target={task?.practiceTarget}
          mirrorHost={setContainer}
        />
      </div>
    );
  };

  const shown = lesson.data ?? fallback;
  const kind = shown ? LESSON_KIND[shown.kind] : null;
  const slug = resolvedSlug;
  const back = slug ? `/courses/${encodeURIComponent(slug)}` : '/courses';
  const hasSidebar = tocLessons.length > 0 && Boolean(slug);
  const nav = neighborLessons(tocLessons, id);
  const videoNav =
    shown?.kind === 'VIDEO' &&
    shown.accessAllowed &&
    course.data?.id === shown.courseId &&
    item &&
    lessonOpen(item)
      ? nav
      : null;

  return (
    <main className="min-h-dvh bg-paper pb-10">
      <AppBar
        title={
          videoNav && shown ? (
            <>
              <span className="sr-only">{shown.title}</span>
              <span aria-hidden="true">
                {task ? '作业跟练' : '课程目录'}
                <span className="ml-3 border-l border-line-strong pl-3 text-sm font-medium text-muted">
                  第 {videoNav.index + 1} 节 · 共 {videoNav.total} 节
                </span>
              </span>
            </>
          ) : (
            (shown?.title ?? '课时')
          )
        }
        back={task ? '/homework/' + task.id : back}
      />
      {task && (
        <div className="mx-4 my-3 flex flex-wrap items-center justify-between gap-2 rounded-[4px] bg-surface px-3 py-2 text-sm">
          <p className="min-w-0 font-semibold text-navy [overflow-wrap:anywhere]">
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
        <div className="group/lesson min-w-0">
          {body()}
          {shown && kind && (
            <section className={clsx('@container px-4 pt-5', hasSidebar && 'lg:px-0')}>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted">
                <span className="inline-flex items-center gap-1 border-l-[3px] border-teng pl-2 font-bold text-navy">
                  <kind.icon aria-hidden="true" className="size-3.5" />
                  {kind.label}
                </span>
                {shown.durationSec ? (
                  <span className="font-num tabular-nums">{minutes(shown.durationSec)}</span>
                ) : null}
                <span className="text-faint group-has-[[data-lesson-poster]]/lesson:hidden">
                  {shown.course.title}
                </span>
              </p>
              <h2 className="title mt-2 text-xl leading-snug text-balance text-navy-deep group-has-[[data-lesson-poster]]/lesson:hidden @min-[36rem]:text-[1.375rem]">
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
                  key={`${me.id}:${shown.id}:${shown.timelineId ?? ''}`}
                  lessonId={shown.id}
                  lessonSec={shown.durationSec}
                  container={container}
                  demo={demo}
                  canAssess={shown.accessAllowed && item?.ready !== false && !!container}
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
  const counts = lessonCounts(lessons);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    const active = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !active || el.scrollHeight <= el.clientHeight) return;
    const bounds = el.getBoundingClientRect();
    const row = active.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom) {
      el.scrollTop += row.top - bounds.top - (bounds.height - row.height) / 2;
    }
  }, [currentId, lessons.length]);
  return (
    <section className="overflow-hidden rounded-card bg-white shadow-lift">
      <div className="flex items-center justify-between gap-2 bg-linear-to-r from-night to-navy px-4 text-white">
        <h3 className="title inline-flex items-center gap-2 text-[0.9375rem]">
          <span aria-hidden="true" className="h-3.5 w-1 -skew-x-12 bg-teng" />
          课程目录
        </h3>
        <Link
          href={`/courses/${encodeURIComponent(slug)}`}
          className="inline-flex min-h-12 shrink-0 items-center gap-1 text-xs font-semibold text-white/90 underline-offset-4 hover:underline focus-visible:outline-teng focus-visible:-outline-offset-2"
        >
          <span className="font-num text-sm font-bold text-teng">{lessons.length}</span> 课时
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      <div className="border-b border-line bg-paper/65 px-4 py-3 text-xs text-muted">
        <p className="text-sm font-semibold leading-5 text-ink [overflow-wrap:anywhere]">
          {courseTitle}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
          <strong className="inline-flex items-center gap-1.5 text-field">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-lv-deep" />
            可学 {counts.open}
          </strong>
          {counts.preparing > 0 && <span>准备中 {counts.preparing}</span>}
          {counts.locked > 0 && <span>未解锁 {counts.locked}</span>}
        </p>
      </div>
      <ol
        ref={list}
        className="max-h-[22rem] divide-y divide-line overflow-y-auto lg:max-h-[max(9rem,calc(100dvh-17rem))]"
      >
        {lessons.map((l, idx) => {
          const active = l.id === currentId;
          const open = lessonOpen(l);
          const k = LESSON_KIND[l.kind ?? 'VIDEO'];
          const inner = (
            <>
              <span
                className={clsx(
                  'grid size-6 shrink-0 place-items-center self-start rounded-btn font-num text-sm font-semibold tabular-nums',
                  active ? 'bg-navy text-white' : 'text-faint',
                )}
              >
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  title={l.title}
                  className={clsx(
                    'line-clamp-2 text-sm leading-5 [overflow-wrap:anywhere]',
                    active
                      ? 'font-semibold text-navy'
                      : open
                        ? 'font-medium text-ink'
                        : 'text-muted',
                  )}
                >
                  {l.title}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <k.icon aria-hidden="true" className="size-3.5" />
                    {k.label}
                    {l.durationSec ? ` · ${minutes(l.durationSec)}` : ''}
                  </span>
                  {active && (
                    <span className="ml-auto inline-flex items-center gap-1 font-semibold text-teng-text">
                      <Play aria-hidden="true" className="size-3" fill="currentColor" />
                      当前课时
                    </span>
                  )}
                  {!open ? (
                    <span className="ml-auto inline-flex items-center gap-1">
                      {l.ready && <Lock aria-hidden="true" className="size-3.5" />}
                      {l.ready ? '未解锁' : '准备中'}
                    </span>
                  ) : l.completed ? (
                    <span className="ml-auto inline-flex items-center gap-1 font-semibold text-lv-deep">
                      <Check aria-hidden="true" className="size-3.5" />
                      已学完
                    </span>
                  ) : null}
                </span>
              </span>
            </>
          );
          return (
            <li key={l.id}>
              {open ? (
                <Link
                  href={`/lessons/${l.id}?course=${encodeURIComponent(slug)}`}
                  aria-current={active ? 'page' : undefined}
                  className={clsx(
                    'flex items-center gap-2.5 border-l-[3px] px-3.5 py-3 transition-colors focus-visible:-outline-offset-2 focus-visible:outline-navy lg:py-4',
                    active
                      ? 'border-l-teng bg-linear-to-r from-[#fff1cd] to-[#fffbf0]'
                      : 'border-l-transparent hover:border-l-navy hover:bg-surface/60 focus-visible:bg-surface/60 active:bg-teng-soft',
                  )}
                >
                  {inner}
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 border-l-[3px] border-l-transparent px-3.5 py-3 lg:py-4">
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
        'card-flat group flex min-h-14 items-center gap-2 px-3 py-3 transition-colors hover:bg-teng-soft/40 active:bg-teng-soft',
        dir === 'next' && 'flex-row-reverse text-right',
      )}
    >
      <Icon
        aria-hidden="true"
        className={clsx(
          'size-5 shrink-0 text-faint group-hover:text-navy motion-safe:transition-transform',
          dir === 'next'
            ? 'motion-safe:group-hover:translate-x-1'
            : 'motion-safe:group-hover:-translate-x-1',
        )}
      />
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
          {!open && lesson.ready && (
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
    <div
      className={clsx(
        'mt-5 grid gap-3',
        tips.length > 0 && mistakes.length > 0 && '@min-[36rem]:grid-cols-2',
      )}
    >
      {tips.length > 0 && (
        <div className="rounded-card border-t-[3px] border-field bg-linear-to-b from-[#eff7ee] to-white px-4 py-4 shadow-card">
          <h3 className="title flex items-center gap-2 text-base text-field">
            <CircleCheck aria-hidden="true" className="size-5" />
            要领
          </h3>
          <ol className="mt-3 space-y-2.5">
            {tips.map((tip, index) => (
              <li
                key={index}
                className="flex gap-2.5 text-[0.9375rem] leading-6 [overflow-wrap:anywhere]"
              >
                <span className="w-5 shrink-0 font-num text-sm font-bold leading-6 text-lv-deep tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {mistakes.length > 0 && (
        <div className="rounded-card border-t-[3px] border-zhu bg-linear-to-b from-[#fff1eb] to-white px-4 py-4 shadow-card">
          <h3 className="title flex items-center gap-2 text-base text-[#973523]">
            <CircleX aria-hidden="true" className="size-5" />
            常见错误
          </h3>
          <ul className="mt-3 space-y-2.5">
            {mistakes.map((mistake, index) => (
              <li
                key={index}
                className="flex gap-2.5 text-[0.9375rem] leading-6 [overflow-wrap:anywhere]"
              >
                <X aria-hidden="true" className="mt-1 size-4 shrink-0 text-zhu" />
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
function Playback({
  lesson,
  courseCover,
  onDemo,
  target,
  mirrorHost,
}: {
  lesson: Lesson;
  courseCover?: string;
  onDemo: DemoListener;
  target?: PracticeTarget;
  mirrorHost: (node: HTMLDivElement | null) => void;
}) {
  const queryClient = useQueryClient();
  const { me } = useMe();
  const paused = useContext(SessionPaused);
  const stamped = useStampOnComplete(me, lesson.id);
  const playKey = ['lesson-play', lesson.id, me?.id, lesson.timelineId] as const;
  const [denied, setDenied] = useState<{ token: string; message: string } | null>(null);
  const play = useQuery({
    queryKey: playKey,
    enabled: !paused,
    queryFn: ({ signal }) =>
      call(() =>
        api.POST('/api/v1/lessons/{id}/play', { params: { path: { id: lesson.id } }, signal }),
      ),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const blocked = denied != null && denied.token === play.data?.playToken;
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
    queryKey: ['lesson-timeline', lesson.id, me?.id, lesson.timelineId, play.data?.playToken],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/lessons/{id}/timeline', { params: { path: { id: lesson.id } }, signal }),
      ),
    enabled:
      !paused &&
      play.isSuccess &&
      !blocked &&
      lesson.accessAllowed &&
      usesTimeline &&
      Boolean(lesson.timelineId),
    // Reuse the existing authoritative read to detect withdrawal; do not renew play tokens.
    refetchInterval: 5000,
    refetchOnWindowFocus: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const progress = useMutation({
    mutationFn: (body: { playToken: string; positionSec: number; durationSec?: number }) =>
      call(() =>
        api.POST('/api/v1/lessons/{id}/progress', {
          params: { path: { id: lesson.id } },
          body,
        }),
      ),
    onError: (error, { playToken }) => {
      const message = playbackDenial(error);
      if (message && queryClient.getQueryData<LessonPlay>(playKey)?.playToken === playToken)
        setDenied({ token: playToken, message });
    },
    onSuccess: (result, { playToken }) => {
      if (queryClient.getQueryData<LessonPlay>(playKey)?.playToken !== playToken) return;
      void queryClient.invalidateQueries({ queryKey: ['my-learning'] });
      void queryClient.invalidateQueries({ queryKey: ['course'] });
      if (result.completed) stamped.check();
    },
  });
  const report = useCallback(
    (positionSec: number) => {
      if (paused || !play.data || blocked) return;
      if (!play.data.progressTracked) {
        // 匿名试看没有进度接口权限。只读课时复核下架与撤权，不自动重领或写进度。
        if (play.data.mode === 'ALIYUN_PLAYAUTH') {
          const token = play.data.playToken;
          void queryClient
            .fetchQuery({
              queryKey: ['lesson', lesson.id, me?.id],
              queryFn: ({ signal }) =>
                call(() =>
                  api.GET('/api/v1/lessons/{id}', { params: { path: { id: lesson.id } }, signal }),
                ),
              staleTime: 10_000,
              retry: false,
            })
            .catch((error) => {
              const message = playbackDenial(error);
              if (message && queryClient.getQueryData<LessonPlay>(playKey)?.playToken === token)
                setDenied({ token, message });
            });
        }
        return;
      }
      progress.mutate({
        playToken: play.data.playToken,
        positionSec: Math.max(0, Math.round(positionSec)),
        ...(lesson.durationSec ? { durationSec: lesson.durationSec } : {}),
      });
    },
    // progress.mutate 是稳定的引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [play.data, lesson.durationSec, lesson.id, me?.id, queryClient, blocked, paused],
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
  if (blocked)
    return (
      <div role="alert" className="card m-4 p-5 lg:m-0">
        <p className="font-semibold text-navy">本页播放与跟练已停止</p>
        <p className="mt-2 text-sm text-muted">{denied.message}</p>
        <button
          type="button"
          className="btn btn-navy mt-4"
          disabled={play.isFetching}
          onClick={() => void play.refetch()}
        >
          {play.isFetching ? '正在重新获取播放权限…' : '在此设备重新播放'}
        </button>
      </div>
    );
  if (usesTimeline) {
    if (!lesson.timelineId) return <Empty art="paused" title="拍点表还在准备中" />;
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
      timelineId: lesson.timelineId,
      actorId: me?.id,
      accessAllowed: lesson.accessAllowed,
      playSucceeded: play.isSuccess,
      timelineSucceeded: timeline.isSuccess,
      receipt: timeline.data,
    });
    if (!cueContext)
      return <Empty art="paused" title="当前拍点表暂不可用" body="请返回课程目录核对课时。" />;
    const targetBeat = target ? lessonTargetBeat(timeline.data.data, target) : undefined;
    return (
      <div className="scroll-mt-16 lg:scroll-mt-[7.5rem]">
        <div ref={mirrorHost} />
        <Timeline3DPlayer
          key={JSON.stringify([cueContext, play.data.playToken, targetBeat])}
          cueContext={lesson.kind === 'DRILL_3D' ? cueContext : undefined}
          targetBeat={targetBeat}
          resumeAt={play.data.resumeAt}
          timeline={parsedTimeline}
          mode={mode}
          onProgress={report}
          onDemo={onDemo}
        />
        {stamped.drop}
      </div>
    );
  }
  return (
    <>
      <VideoStage
        play={play.data}
        intro={{
          lessonCover: play.data.cover?.url,
          courseCover,
          courseTitle: lesson.course.title,
          title: lesson.title,
        }}
        mirrorHost={mirrorHost}
        onProgress={report}
        onDemo={onDemo}
        retrying={play.isFetching}
        onRetry={() => {
          if (play.data.mode === 'ALIYUN_PLAYAUTH' || Date.parse(play.data.expiresAt) <= Date.now())
            void play.refetch();
        }}
      />
      {target && (
        <p className="px-4 pt-2 text-xs text-muted">
          视频没有已核实的拍点。请对照老师要求，用时间条设置循环。
        </p>
      )}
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
  intro,
  mirrorHost,
  onProgress,
  onDemo,
  onRetry,
  retrying,
}: {
  play: LessonPlay;
  intro: VideoIntro;
  mirrorHost: (node: HTMLDivElement | null) => void;
  onProgress: (sec: number) => void;
  onDemo: DemoListener;
  onRetry: () => void;
  retrying: boolean;
}) {
  const [checkpoint, setCheckpoint] = useState<{ videoId: string; position: number }>();
  const encrypted = play.mode === 'ALIYUN_PLAYAUTH';
  const src = encrypted ? play : play.mode === 'HLS' ? play.hlsUrl : null;
  if (!src) return <Empty art="paused" title="这段视频暂时播放不了" body="请稍后重试。" />;
  return (
    <VideoPlayer
      key={play.playToken}
      intro={intro}
      mirrorHost={mirrorHost}
      src={src}
      watermark={play.watermark}
      resumeAt={
        encrypted && checkpoint?.videoId === play.videoId ? checkpoint.position : play.resumeAt
      }
      onProgress={onProgress}
      onDemo={onDemo}
      retrying={retrying}
      onRetry={(position) => {
        if (encrypted && play.videoId) setCheckpoint({ videoId: play.videoId, position });
        onRetry();
      }}
    />
  );
}
