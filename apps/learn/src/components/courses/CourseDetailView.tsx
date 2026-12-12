'use client';

import { useQuery } from '@tanstack/react-query';
import { SponsorBadge } from '@xmarching/community-ui';
import { clsx } from 'clsx';
import {
  Check,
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
import { ErrorState, Skeleton } from '@/components/States';
import { api, call, type CourseDetail, type CourseStage, type LessonItem } from '@/lib/client';
import {
  ACCESS_LABEL,
  courseAccess,
  courseArt,
  LEVEL_LABEL,
  minutes,
  TRACK_TONE,
} from '@/lib/learn';
import { lessonOpen } from '@/lib/lesson-nav';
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
  const course = useQuery({
    queryKey: ['course', slug],
    queryFn: () => call(() => api.GET('/api/v1/courses/{slug}', { params: { path: { slug } } })),
  });
  const courseId = course.data?.id;
  const stages = useQuery({
    queryKey: ['course-stages', courseId],
    queryFn: () =>
      call(() => api.GET('/api/v1/courses/{id}/stages', { params: { path: { id: courseId! } } })),
    enabled: Boolean(courseId && course.data?.learning?.stageIds.length),
  });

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
  const tone = TRACK_TONE[data.track.code] ?? 'var(--color-navy)';
  const groups = groupLessons(data.lessons, stages.data ?? []);
  return (
    <main>
      <AppBar title={data.title} back="/courses" />
      <div className="lg:mt-6 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-6 lg:px-4">
        <div className="relative aspect-[16/9] overflow-hidden bg-surface lg:aspect-[4/3]">
          {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN 或官网静态图 */}
          <img src={courseArt(data)} alt="" className="size-full object-cover" />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-1"
            style={{ background: tone }}
          />
        </div>
        <section className="bg-white px-4 pb-5 pt-4 lg:bg-transparent lg:px-0 lg:pt-0">
          <div className="flex flex-wrap gap-1.5">
            <span className="tag" style={{ ['--tag' as string]: tone }}>
              {data.track.name}
            </span>
            <span className="tag">{LEVEL_LABEL[data.level]}</span>
            <span className="tag">{ACCESS_LABEL[courseAccess(data)]}</span>
            {data.learning?.system && <span className="tag">{data.learning.system}</span>}
          </div>
          <h2 className="title mt-2 text-[1.375rem] leading-snug">{data.title}</h2>
          <p className="mt-1 text-sm text-faint">
            {[`${data.lessonCount} 课时`, minutes(data.durationSec)].filter(Boolean).join(' · ')}
          </p>
          {data.sponsor && (
            <SponsorBadge
              variant="bar"
              sponsor={data.sponsor}
              isMinor={Boolean(me?.isMinor)}
              noteText="赞助方不参与课程编辑与评价"
              className="mt-3"
            />
          )}
          {data.teacher && (
            <div className="mt-4 flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-navy ring-offset-2 ring-offset-white">
                {data.teacher.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 照片来自 CDN
                  <img src={data.teacher.photo.url} alt="" className="size-full object-cover" />
                ) : (
                  <span className="title text-navy">{[...data.teacher.name][0]}</span>
                )}
              </span>
              <span>
                <span className="block font-semibold">{data.teacher.name}</span>
                <span className="block text-xs text-muted">{data.teacher.title}</span>
              </span>
            </div>
          )}
          <AccessAction course={data} />
          {(data.description || data.summary) && (
            <p className="mt-5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-muted">
              {data.description || data.summary}
            </p>
          )}
        </section>
      </div>

      <section className="mt-3 pb-6">
        <h2 className="title px-4 pt-3 text-lg">课时目录</h2>
        {data.lessons.length === 0 && (
          <p className="px-4 py-4 text-sm text-muted">课时正在准备中，可先浏览其他课程。</p>
        )}
        {groups.map((group) => (
          <div key={group.stage?.id ?? 'all'} className="mt-4 px-4">
            {group.stage && (
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted">
                <span aria-hidden="true" className="h-3 w-[3px] bg-navy" />
                {group.stage.title}
                {!group.stage.unlocked && (
                  <span className="inline-flex items-center gap-1 text-xs font-normal text-faint">
                    <Lock aria-hidden="true" className="size-3" />
                    学完上一阶段解锁
                  </span>
                )}
              </h3>
            )}
            <ol className="card-flat divide-y divide-line">
              {group.lessons.map(({ lesson, n }) => (
                <li key={lesson.id}>
                  <LessonRow
                    lesson={lesson}
                    n={n}
                    locked={group.stage?.unlocked === false}
                    slug={data.slug}
                  />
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

function LessonRow({
  lesson,
  n,
  locked,
  slug,
}: {
  lesson: LessonItem;
  n: number;
  locked: boolean;
  slug: string;
}) {
  const kind = LESSON_KIND[lesson.kind ?? 'VIDEO'];
  const open = lessonOpen(lesson) && !locked;
  const inner = (
    <>
      <span className="w-6 shrink-0 text-center font-num text-sm text-faint">{n}</span>
      <kind.icon
        aria-hidden="true"
        className={clsx('size-5 shrink-0', open ? 'text-navy' : 'text-faint')}
      />
      <span className="min-w-0 flex-1">
        <span
          className={clsx(
            'line-clamp-2 text-[0.9375rem] leading-snug font-semibold [overflow-wrap:anywhere]',
            !open && 'text-faint',
          )}
        >
          {lesson.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-faint">
          {kind.label}
          {lesson.durationSec ? <span>{minutes(lesson.durationSec)}</span> : null}
          {!lesson.ready ? (
            <span>准备中</span>
          ) : !open ? (
            <span className="inline-flex items-center gap-1">
              <Lock aria-hidden="true" className="size-3" />
              未解锁
            </span>
          ) : lesson.freePreview ? (
            <span className="font-semibold text-lv">可试看</span>
          ) : null}
        </span>
      </span>
      {open && lesson.completed && (
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full bg-lv text-white"
          aria-label="已学完"
        >
          <Check aria-hidden="true" className="size-4" />
        </span>
      )}
    </>
  );
  return open ? (
    <Link
      href={`/lessons/${lesson.id}?course=${encodeURIComponent(slug)}`}
      className="flex min-h-14 items-center gap-3 px-3 py-2.5 active:bg-surface"
    >
      {inner}
    </Link>
  ) : (
    <div className="flex min-h-14 items-center gap-3 px-3 py-2.5">{inner}</div>
  );
}

/** 按 accessState 给出主操作：开始/继续学习、登录、开通会员；暂不开放时说明原因 */
function AccessAction({ course }: { course: CourseDetail }) {
  const pathname = usePathname();
  const next =
    course.lessons.find((l) => l.ready && l.accessAllowed !== false && !l.completed) ??
    course.lessons.find((l) => l.ready && l.accessAllowed !== false);
  const started = course.lessons.some((l) => l.completed || l.positionSec);
  switch (course.accessState) {
    case 'OK':
      return next ? (
        <Link
          href={`/lessons/${next.id}?course=${encodeURIComponent(course.slug)}`}
          className="btn btn-flag mt-5"
        >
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
