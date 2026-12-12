'use client';

import { clsx } from 'clsx';
import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { CourseTile } from '@/components/CourseTile';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import type { CourseCard } from '@/lib/client';
import { LEVEL_LABEL, TRACK_TONE, useCourses, useMyLearning } from '@/lib/learn';
import { useMe } from '@/lib/session';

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
  const setTrack = (code: string | null) =>
    router.replace(code ? `/courses?track=${encodeURIComponent(code)}` : '/courses', {
      scroll: false,
    });

  const tracks = useMemo(() => {
    const map = new Map<string, string>();
    for (const course of courses.data ?? []) map.set(course.track.code, course.track.name);
    return [...map];
  }, [courses.data]);
  const done = new Map(learning.data?.map((item) => [item.course.id, item.completedLessons]));
  const shown = (courses.data ?? []).filter((course) => !track || course.track.code === track);

  return (
    <main>
      <AppBar title="课程目录" back="/" />
      <div className="px-4 pt-6">
        <h2 className="title text-2xl lg:text-3xl">从一节课开始练习</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          按方向选课，再从适合你的阶段开始。
        </p>
      </div>
      {tracks.length > 1 && (
        <div role="group" aria-label="按方向筛选" className="flex flex-wrap gap-2 px-4 pt-5 pb-1">
          {[[null, '全部'] as const, ...tracks].map(([code, name]) => (
            <button
              key={code ?? 'all'}
              type="button"
              aria-pressed={track === code}
              onClick={() => setTrack(code)}
              className={clsx(
                'min-h-11 shrink-0 rounded-[3px] px-3.5 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy',
                track === code
                  ? 'bg-navy text-white'
                  : 'bg-white text-navy shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
              )}
              style={
                track === code && code
                  ? { boxShadow: `inset 0 -2px 0 ${TRACK_TONE[code] ?? 'var(--color-teng)'}` }
                  : undefined
              }
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {courses.isPending ? (
        <Skeleton rows={4} />
      ) : courses.isError ? (
        <ErrorState error={courses.error} retry={() => void courses.refetch()} />
      ) : !shown.length ? (
        <Empty
          title={track ? '这个方向暂无课程' : '课程正在准备中'}
          body="可先看看其他方向，或稍后再来。"
          action={
            track && (
              <button type="button" className="btn btn-ghost" onClick={() => setTrack(null)}>
                查看全部课程
              </button>
            )
          }
        />
      ) : (
        LEVELS.map((level) => {
          const list = shown.filter((course) => course.level === level);
          if (!list.length) return null;
          return (
            <section key={level} className="mt-5 px-4">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
                <span aria-hidden="true" className="h-3 w-[3px] bg-navy" />
                {LEVEL_LABEL[level]}
                <span className="font-num text-faint">{list.length}</span>
              </h2>
              <ul className="divide-y divide-line border-y border-line lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
                {list.map((course) => (
                  <li key={course.id}>
                    <CourseTile course={course} done={done.get(course.id)} layout="row" />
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
