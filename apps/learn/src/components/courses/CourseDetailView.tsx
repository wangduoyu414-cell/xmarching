'use client';

import { SponsorBadge } from '@xmarching/community-ui';
import { clsx } from 'clsx';
import {
  Check,
  ChevronRight,
  Clock3,
  Layers,
  Play,
  ListChecks,
  Lock,
  PersonStanding,
  PlayCircle,
  Radio,
  Route,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PurchasePanel } from './PurchasePanel';
import { AppBar } from '@/components/AppBar';
import { CourseMeta, CourseMeter } from '@/components/CourseTile';
import { ErrorState, Skeleton } from '@/components/States';
import type { CourseDetail, CourseStage, LessonItem } from '@/lib/client';
import { courseArt, minutes } from '@/lib/learn';
import { lessonCounts, lessonOpen } from '@/lib/lesson-nav';
import { useCourseDirectory } from '@/lib/use-course-directory';
import { loginHref, siteHref, useMe } from '@/lib/session';

export const LESSON_KIND: Record<
  NonNullable<LessonItem['kind']>,
  { label: string; icon: LucideIcon }
> = {
  VIDEO: { label: '视频课', icon: PlayCircle },
  AVATAR_3D: { label: '示范跟练', icon: PersonStanding },
  DRILL_3D: { label: '队形', icon: Route },
  LIVE_REPLAY: { label: '直播回放', icon: Radio },
  QUIZ: { label: '小测', icon: ListChecks },
};

/** 课程详情（09 §4.2）：体系 → 课程 → 阶段 → 课时；阶段按规则解锁，每门课前一两节可以试看 */
export function CourseDetailView({ slug }: { slug: string }) {
  const { me } = useMe();
  const { course, stages, lessons } = useCourseDirectory(slug, me?.id);

  if (course.isPending)
    return (
      <main>
        <AppBar title="课程" back="/courses" />
        <Skeleton rows={4} />
      </main>
    );
  if (course.isError)
    return (
      <main>
        <AppBar title="课程" back="/courses" />
        <ErrorState error={course.error} retry={() => void course.refetch()} />
      </main>
    );

  const data = course.data;
  const completed = lessons.filter((lesson) => lesson.ready && lesson.completed).length;
  const started = lessons.some((lesson) => lesson.completed || lesson.positionSec);
  const counts = lessonCounts(lessons);
  const groups = groupLessons(lessons, stages.data ?? []);
  return (
    <main>
      <AppBar
        title={data.title}
        back="/courses"
        right={
          <a
            href="#lesson-directory"
            className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-navy"
          >
            课时目录
          </a>
        }
      />
      <div className="lg:mx-4 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start lg:gap-7 xl:gap-10">
        <div className="relative overflow-hidden bg-navy-deep lg:rounded-card">
          {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN 或官网静态图 */}
          <img
            src={courseArt(data)}
            alt=""
            fetchPriority="high"
            className="aspect-video w-full object-cover"
          />
          {data.teacher && (
            <div className="flex items-center gap-3 border-t-2 border-teng px-4 py-3 text-white lg:px-5 lg:py-4">
              <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-paper ring-1 ring-white/60 ring-offset-2 ring-offset-navy-deep lg:size-11">
                {data.teacher.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 照片来自 CDN
                  <img src={data.teacher.photo.url} alt="" className="size-full object-cover" />
                ) : (
                  <span className="title text-navy">{[...data.teacher.name][0]}</span>
                )}
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block text-sm font-semibold lg:text-base">
                  {data.teacher.name}
                </span>
                <span className="mt-0.5 block text-xs text-white/80 lg:text-[0.8125rem]">
                  {data.teacher.title}
                </span>
              </span>
            </div>
          )}
        </div>
        <section className="bg-white px-4 py-5 lg:bg-transparent lg:px-0 lg:py-1">
          <CourseMeta course={data} detail />
          <h2 className="title mt-2 text-[1.375rem] leading-snug [overflow-wrap:anywhere] lg:mt-3 lg:text-balance lg:text-[clamp(1.625rem,2.2vw,2rem)]">
            {data.title}
          </h2>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-muted">
            {lessons.length ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <Layers aria-hidden="true" className="size-4" />共 {lessons.length} 节
                </span>
                <strong className="text-lv-deep">可学 {counts.open} 节</strong>
                {counts.preparing > 0 && <span>{counts.preparing} 节准备中</span>}
                {counts.locked > 0 && <span>{counts.locked} 节未解锁</span>}
                {data.durationSec > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 aria-hidden="true" className="size-4" />
                    {minutes(data.durationSec)}
                  </span>
                )}
              </>
            ) : (
              '课时准备中'
            )}
          </p>
          {started && data.lessonCount > 0 && (
            <div className="mt-4">
              <CourseMeter done={completed} total={data.lessonCount} />
            </div>
          )}
          {data.sponsor && (
            <SponsorBadge
              variant="bar"
              sponsor={data.sponsor}
              isMinor={Boolean(me?.isMinor)}
              noteText="赞助方不参与课程编辑与评价"
              className="mt-3"
            />
          )}
          {counts.open + counts.locked > 0 && <AccessAction course={{ ...data, lessons }} />}
          {(data.description || data.summary) && (
            <p className="lesson-copy mt-4 whitespace-pre-line border-t border-line pt-3 lg:mt-5 lg:pt-4 lg:text-pretty">
              {data.description || data.summary}
            </p>
          )}
        </section>
      </div>

      <section
        id="lesson-directory"
        tabIndex={-1}
        className="mt-3 scroll-mt-16 pb-8 lg:mt-6 lg:scroll-mt-32"
      >
        <h2 className="section-flag title mx-4 border-b-2 border-navy pb-3 pt-3 text-xl lg:text-2xl">
          课时目录
        </h2>
        {data.lessons.length === 0 && (
          <p className="px-4 py-4 text-sm text-muted">课时正在准备中，可先浏览其他课程。</p>
        )}
        {groups.map((group) => (
          <div key={group.stage?.id ?? 'all'} className="mt-4 px-4">
            {group.stage && (
              <h3 className="title mb-2 flex flex-wrap items-center gap-2 text-base text-navy lg:mb-3 lg:text-lg">
                <span aria-hidden="true" className="h-3.5 w-[3px] bg-teng-deep" />
                {group.stage.title}
                {!group.stage.unlocked &&
                  group.lessons.some(({ lesson }) => lesson.ready && !lessonOpen(lesson)) && (
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-faint">
                      <Lock aria-hidden="true" className="size-3" />
                      学完上一阶段解锁
                    </span>
                  )}
              </h3>
            )}
            <ol className="divide-y divide-line border-y border-line">
              {group.lessons.map(({ lesson, n }) => (
                <li key={lesson.id}>
                  <LessonRow lesson={lesson} n={n} slug={data.slug} />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>
    </main>
  );
}

function groupLessons(lessons: LessonItem[], stages: CourseStage[]) {
  const numbered = lessons.map((lesson, i) => ({ lesson, n: i + 1 }));
  if (!stages.length) return [{ stage: null, lessons: numbered }];
  const sorted = [...stages].sort((a, b) => a.sort - b.sort);
  const groups = sorted.map((stage) => ({
    stage: stage as CourseStage | null,
    lessons: numbered.filter((item) => item.lesson.stageId === stage.id),
  }));
  const rest = numbered.filter((item) => !sorted.some((s) => s.id === item.lesson.stageId));
  if (rest.length) groups.push({ stage: null, lessons: rest });
  return groups.filter((group) => group.lessons.length);
}

function LessonRow({ lesson, n, slug }: { lesson: LessonItem; n: number; slug: string }) {
  const kind = LESSON_KIND[lesson.kind ?? 'VIDEO'];
  const open = lessonOpen(lesson);
  const inner = (
    <>
      <span className="w-5 shrink-0 text-center font-num text-sm tabular-nums text-faint lg:w-6 lg:text-base">
        {String(n).padStart(2, '0')}
      </span>
      <kind.icon
        aria-hidden="true"
        className={clsx('size-5 shrink-0 lg:size-6', open ? 'text-field' : 'text-faint')}
      />
      <span className="min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-5">
        <span
          className={clsx(
            'line-clamp-2 text-[0.9375rem] leading-snug font-semibold [overflow-wrap:anywhere] lg:line-clamp-none lg:text-base lg:underline-offset-4 lg:group-hover:underline lg:group-focus-visible:underline',
            !open && 'text-faint',
          )}
        >
          {lesson.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-muted lg:mt-0 lg:grid lg:grid-cols-[5rem_6rem_4.5rem] lg:text-sm lg:tabular-nums">
          <span>{kind.label}</span>
          <span className={lesson.durationSec ? undefined : 'hidden lg:block'}>
            {minutes(lesson.durationSec)}
          </span>
          {!lesson.ready ? (
            <span>准备中</span>
          ) : !open ? (
            <span className="inline-flex items-center gap-1">
              <Lock aria-hidden="true" className="size-3" />
              未解锁
            </span>
          ) : lesson.freePreview ? (
            <span className="font-semibold text-lv-deep">可试看</span>
          ) : null}
        </span>
      </span>
      {open && lesson.completed ? (
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full bg-lv-deep text-white"
          aria-label="已学完"
        >
          <Check aria-hidden="true" className="size-4" />
        </span>
      ) : (
        <span aria-hidden="true" className="hidden size-6 shrink-0 place-items-center lg:grid">
          {open && (
            <ChevronRight className="size-5 text-navy motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
          )}
        </span>
      )}
    </>
  );
  return open ? (
    <Link
      href={`/lessons/${lesson.id}?course=${encodeURIComponent(slug)}`}
      className="group flex min-h-16 items-center gap-2 bg-white px-2 py-3 shadow-[inset_3px_0_var(--color-lv-deep)] transition-colors hover:bg-lv-soft/60 focus-visible:bg-lv-soft/60 active:bg-lv-soft lg:scroll-mt-32 lg:gap-3 lg:px-4 lg:py-4"
    >
      {inner}
    </Link>
  ) : (
    <div className="flex min-h-16 items-center gap-2 px-2 py-3 lg:gap-3 lg:px-4 lg:py-4">
      {inner}
    </div>
  );
}

/** 按 accessState 给出主操作：开始/继续学习、登录、开通会员；暂不开放时说明原因 */
function AccessAction({ course }: { course: CourseDetail }) {
  const pathname = usePathname();
  const next =
    course.lessons.find((l) => lessonOpen(l) && !l.completed) ?? course.lessons.find(lessonOpen);
  const started = course.lessons.some((l) => l.completed || l.positionSec);
  switch (course.accessState) {
    case 'OK':
      return next ? (
        <Link
          href={`/lessons/${next.id}?course=${encodeURIComponent(course.slug)}`}
          className="btn btn-flag mt-5"
        >
          <Play aria-hidden="true" className="size-4 fill-current" />
          {started ? '继续学习' : '开始学习'}
        </Link>
      ) : null;
    case 'LOGIN_REQUIRED':
      return (
        <a href={loginHref(pathname)} className="btn btn-flag mt-5">
          登录后学习
        </a>
      );
    case 'MEMBERSHIP_REQUIRED':
      return (
        <Notice text="这门课对会员开放。">
          <a href={siteHref('/me/membership')} className="btn btn-flag btn-sm">
            开通会员
          </a>
        </Notice>
      );
    case 'ENTITLEMENT_REQUIRED':
      return <PurchasePanel course={course} />;
    case 'STAGE_LOCKED':
      return <Notice text="先学完上一阶段，这门课就会解锁。" />;
    case 'FEATURE_DISABLED':
      return <Notice text="学堂课程暂未对你开放（平台开关）。开放后会在消息里通知你。" />;
  }
}

function Notice({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 rounded-[3px] bg-surface px-4 py-3">
      <p className="flex-1 text-sm text-muted">{text}</p>
      {children}
    </div>
  );
}
