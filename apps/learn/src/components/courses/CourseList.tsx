'use client';

import { Drum, Flag, Footprints, LayoutGrid, Route, type LucideIcon } from 'lucide-react';
import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { CourseTile } from '@/components/CourseTile';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import type { CourseCard } from '@/lib/client';
import { LEVEL_LABEL, TRACK_TONE, useCourses, useMyLearning } from '@/lib/learn';
import { readyCoursesFirst } from '@/lib/home-today';
import { useMe } from '@/lib/session';

const TRACK_ICON: Record<string, LucideIcon> = {
  MARCHING: Footprints,
  PERCUSSION: Drum,
  COLOR_GUARD: Flag,
  DRILL_DESIGN: Route,
};

const LEVELS: CourseCard['level'][] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

/**
 * 课程列表：先按方向（行进、打击乐、旗舞、行进编导）筛，再按初级、中级、高级分组。
 * 学过的课下面显示进度。
 */
export function CourseList() {
  return (
    <Suspense fallback={<Skeleton rows={4} />}>
      <CourseDirectory />
    </Suspense>
  );
}

function CourseDirectory() {
  const { me } = useMe();
  const courses = useCourses();
  const learning = useMyLearning(me);
  const router = useRouter();
  const params = useSearchParams();
  const track = params.get('track') || null;
  const selected = LEVELS.find((level) => level === params.get('level'));
  const filter = (code: string | null, level?: CourseCard['level']) => {
    const next = new URLSearchParams();
    if (level) next.set('level', level);
    if (code) next.set('track', code);
    router.replace(next.size ? '/courses?' + next.toString() : '/courses', { scroll: false });
  };

  const tracks = useMemo(() => {
    const map = new Map<string, string>();
    for (const course of courses.data ?? []) map.set(course.track.code, course.track.name);
    return [...map];
  }, [courses.data]);
  const done = new Map(learning.data?.map((item) => [item.course.id, item.completedLessons]));
  const shown = readyCoursesFirst(
    (courses.data ?? []).filter(
      (course) =>
        (!track || course.track.code === track) && (!selected || course.level === selected),
    ),
  );

  return (
    <main className="pb-12">
      <AppBar title="课程目录" back="/" />
      <div className="course-directory mx-4 border-b border-line-strong pb-1 pt-6 lg:flex lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-6 lg:pt-9">
        <div className="pb-3 lg:pb-5">
          <h2 className="title text-2xl lg:text-[2rem]">从一节课开始练习</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            按方向选课，再从适合你的阶段开始。
          </p>
        </div>
        {tracks.length > 1 && (
          <div role="group" aria-label="按方向筛选" className="flex flex-wrap gap-1 lg:gap-2">
            {[[null, '全部'] as const, ...tracks].map(([code, name]) => {
              const Icon = (code && TRACK_ICON[code]) || LayoutGrid;
              return (
                <button
                  key={code ?? 'all'}
                  type="button"
                  aria-pressed={track === code}
                  onClick={() => filter(code, selected)}
                  className="group inline-flex min-h-11 min-w-0 max-w-full basis-14 flex-1 flex-col items-center justify-center gap-1 rounded-btn px-1 py-2 text-xs font-semibold [overflow-wrap:anywhere] text-muted transition-colors hover:bg-surface aria-pressed:bg-navy aria-pressed:text-white lg:flex-none lg:flex-row lg:gap-2 lg:px-3 lg:text-sm"
                >
                  <Icon
                    aria-hidden="true"
                    className="size-[1.125rem] text-[var(--track-tone)] group-aria-pressed:text-teng motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5"
                    style={{
                      ['--track-tone' as string]: (code && TRACK_TONE[code]) || 'var(--color-navy)',
                    }}
                  />
                  {name}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {courses.isSuccess && (
        <div className="mx-4 flex flex-wrap items-center justify-between gap-x-2 border-b border-line">
          <div role="group" aria-label="按难度筛选" className="flex flex-wrap gap-1 text-sm">
            <button
              className="min-h-11 px-2 text-muted aria-pressed:font-bold aria-pressed:text-navy aria-pressed:underline aria-pressed:decoration-teng-deep aria-pressed:decoration-2 aria-pressed:underline-offset-8"
              type="button"
              aria-pressed={!selected}
              onClick={() => filter(track)}
            >
              全部难度
            </button>
            {LEVELS.map((level) => (
              <button
                key={level}
                className="min-h-11 min-w-11 px-2 text-muted aria-pressed:font-bold aria-pressed:text-navy aria-pressed:underline aria-pressed:decoration-teng-deep aria-pressed:decoration-2 aria-pressed:underline-offset-8"
                type="button"
                aria-pressed={selected === level}
                onClick={() => filter(track, level)}
              >
                {LEVEL_LABEL[level]}
              </button>
            ))}
          </div>
          <span role="status" className="py-2 text-sm tabular-nums text-muted">
            {shown.length} 门
          </span>
        </div>
      )}
      {learning.isError && (
        <button
          type="button"
          className="mx-4 min-h-11 text-sm font-semibold text-navy underline"
          onClick={() => void learning.refetch()}
        >
          学习进度读取失败，重新读取
        </button>
      )}
      {courses.isPending ? (
        <Skeleton rows={4} />
      ) : courses.isError ? (
        <ErrorState error={courses.error} retry={() => void courses.refetch()} />
      ) : !shown.length ? (
        <Empty
          title={track || selected ? '暂无符合条件的课程' : '课程正在准备中'}
          body="可先看看其他方向，或稍后再来。"
          action={
            (track || selected) && (
              <button type="button" className="btn btn-ghost" onClick={() => filter(null)}>
                查看全部课程
              </button>
            )
          }
        />
      ) : (
        LEVELS.map((level, levelIndex) => {
          const list = shown.filter((course) => course.level === level);
          if (!list.length) return null;
          return (
            <section key={level} className="mt-5 px-4 lg:mt-8">
              <h2 className="title flex items-center gap-2.5 border-b border-line pb-2 text-lg lg:mb-4 lg:border-0 lg:pb-0 lg:text-[1.375rem]">
                <span aria-hidden="true" className="flex h-4 items-end gap-[2px]">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className={i <= levelIndex ? 'w-1 bg-teng-deep' : 'w-1 bg-line-strong'}
                      style={{ height: 8 + 4 * i }}
                    />
                  ))}
                </span>
                {LEVEL_LABEL[level]}
                <span className="font-sans text-sm font-medium text-faint">{list.length} 门</span>
              </h2>
              <ul
                key={track}
                className="academy-reveal divide-y divide-line lg:grid lg:grid-cols-3 lg:gap-x-5 lg:gap-y-8 lg:divide-y-0 xl:gap-x-7"
              >
                {list.map((course) => (
                  <li key={course.id} className="min-w-0">
                    <CourseTile course={course} done={done.get(course.id)} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </main>
  );
}
