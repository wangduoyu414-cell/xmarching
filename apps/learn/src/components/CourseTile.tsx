import { SponsorBadge } from '@xmarching/community-ui';
import Link from 'next/link';
import type { CourseCard } from '@/lib/client';
import {
  ACCESS_LABEL,
  courseAccess,
  courseArt,
  LEVEL_LABEL,
  minutes,
  TRACK_TONE,
} from '@/lib/learn';

/** 课程卡：左图右文，一行一门；有学习记录时下面一条进度 */
export function CourseTile({
  course,
  done,
  layout = 'card',
}: {
  course: CourseCard;
  /** 已学完的课时数 */
  done?: number;
  layout?: 'card' | 'row';
}) {
  const tone = TRACK_TONE[course.track.code] ?? 'var(--color-navy)';
  const progress =
    done != null && course.lessonCount ? Math.min(1, done / course.lessonCount) : null;
  const access = courseAccess(course);
  return (
    <Link
      href={`/courses/${course.slug}`}
      className={
        layout === 'row'
          ? 'group flex gap-3 py-4 transition-colors hover:bg-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy'
          : 'card-flat flex gap-3 overflow-hidden p-3 transition-shadow active:shadow-[0_0_0_1px_var(--color-line-strong)]'
      }
    >
      <span
        className="relative grid size-[5.5rem] shrink-0 place-items-center overflow-hidden rounded-[3px] bg-surface"
        style={{ boxShadow: `inset 0 -3px 0 ${tone}` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN 或官网静态图 */}
        <img src={courseArt(course)} alt="" loading="lazy" className="size-full object-cover" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="tag" style={{ ['--tag' as string]: tone }}>
            {course.track.name}
          </span>
          <span className="tag">{LEVEL_LABEL[course.level]}</span>
          {access === 'FREE' && (
            <span className="tag" style={{ ['--tag' as string]: 'var(--color-lv)' }}>
              {ACCESS_LABEL.FREE}
            </span>
          )}
        </span>
        <span className="title mt-1.5 line-clamp-2 text-[0.98rem] leading-snug">
          {course.title}
        </span>
        <span className="mt-auto pt-1 text-xs text-faint">
          {[
            course.teacher?.name,
            course.lessonCount ? `${course.lessonCount} 课时` : '课时准备中',
            minutes(course.durationSec),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {course.sponsor && (
          <SponsorBadge sponsor={course.sponsor} interactive={false} className="mt-1" />
        )}
        {progress != null && (
          <span className="mt-2 flex items-center gap-2 text-xs text-muted">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface">
              <span
                className="block h-full rounded-full bg-navy"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </span>
            <span className="font-num">
              {done}/{course.lessonCount}
            </span>
          </span>
        )}
      </span>
    </Link>
  );
}
