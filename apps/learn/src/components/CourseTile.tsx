import { SponsorBadge } from '@xmarching/community-ui';
import { clsx } from 'clsx';
import { ArrowUpRight, CheckCircle2, Clock3 } from 'lucide-react';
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

/** 方向、级别和权限用分隔线拉开，四色与课程目录共用。 */
export function CourseMeta({ course, detail = false }: { course: CourseCard; detail?: boolean }) {
  const tone = TRACK_TONE[course.track.code] ?? 'var(--color-navy)';
  const access = courseAccess(course);
  return (
    <span
      className={clsx(
        'flex flex-wrap items-center gap-x-2 gap-y-1 font-medium leading-5 text-muted [overflow-wrap:anywhere]',
        detail ? 'text-sm' : 'text-caption',
      )}
    >
      <span
        className="inline-flex items-center gap-1.5 font-bold"
        style={{ color: `color-mix(in srgb, ${tone} 80%, var(--color-ink))` }}
      >
        <span
          aria-hidden="true"
          className="h-2.5 w-1.5 -skew-x-12"
          style={{ background: course.track.code === 'MARCHING' ? 'var(--color-teng-deep)' : tone }}
        />
        {course.track.name}
      </span>
      <span className="border-l border-line-strong pl-2 leading-3">
        {LEVEL_LABEL[course.level]}
      </span>
      {(detail || course.lessonCount > 0) && (
        <span
          className={clsx(
            'border-l border-line-strong pl-2 leading-3',
            access === 'FREE' && 'font-semibold text-lv-deep',
          )}
        >
          {ACCESS_LABEL[access]}
        </span>
      )}
      {detail && course.learning?.system && (
        <span className="text-faint">{course.learning.system}</span>
      )}
    </span>
  );
}

/** 课程进度按可用课时显示。下架的课时仍保留在个人记录里。 */
export function CourseMeter({
  done,
  total,
  dark = false,
}: {
  done: number;
  total: number;
  dark?: boolean;
}) {
  if (!total) return null;
  return (
    <span
      className={clsx(
        'flex items-center gap-3 text-caption tabular-nums',
        dark ? 'text-white' : 'text-muted',
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'relative h-1.5 min-w-0 flex-1 overflow-hidden',
          dark ? 'bg-white/25' : 'bg-line',
        )}
      >
        <span
          className={clsx(
            'block h-full motion-safe:transition-[width] motion-safe:duration-500',
            done >= total && !dark ? 'bg-lv-deep' : 'bg-teng',
          )}
          style={{ width: `${Math.min(100, (100 * done) / total)}%` }}
        />
        {total > 1 && total <= 30 && (
          <span
            className="absolute inset-0"
            style={{
              background: `repeating-linear-gradient(to right, transparent 0 calc(${100 / total}% - 2px), ${dark ? 'var(--color-navy-deep)' : 'var(--color-paper)'} calc(${100 / total}% - 2px) ${100 / total}%)`,
            }}
          />
        )}
      </span>
      {done > total ? `已学完 ${done} 节` : `学完 ${done}/${total} 节`}
    </span>
  );
}

/** 首页紧凑横排，课程目录在宽屏上以完整封面为主。 */
export function CourseTile({
  course,
  done,
  layout = 'catalog',
}: {
  course: CourseCard;
  /** 已学完的课时数 */
  done?: number;
  layout?: 'catalog' | 'row';
}) {
  const catalog = layout === 'catalog';
  const duration = minutes(course.durationSec);
  return (
    <Link
      href={`/courses/${course.slug}`}
      className={clsx(
        'group flex h-full min-w-0 items-start gap-3 py-4 transition-colors focus-visible:outline-offset-4 active:bg-white lg:scroll-mt-32',
        catalog ? 'lg:flex-col lg:gap-4 lg:py-0' : 'lg:py-5 xl:gap-4',
      )}
    >
      <span
        className={clsx(
          'relative block aspect-[1.1] w-[30%] shrink-0 overflow-hidden rounded-[3px] bg-surface',
          catalog ? 'lg:aspect-[16/9] lg:w-full' : 'lg:aspect-[1.32] lg:w-[32%]',
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN 或官网静态图 */}
        <img
          src={courseArt(course)}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-march motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105"
        />
        <span
          aria-hidden="true"
          className="absolute bottom-0 right-0 grid size-8 place-items-center bg-night text-teng opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          <ArrowUpRight className="size-5" />
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col self-stretch">
        <CourseMeta course={course} />
        <span
          className={clsx(
            'title mt-1 line-clamp-2 text-base leading-snug text-navy-deep [overflow-wrap:anywhere] transition-colors group-hover:text-qing group-focus-visible:text-qing lg:line-clamp-none',
            catalog ? 'lg:text-lg xl:text-xl' : 'lg:text-[1.0625rem] xl:text-lg',
          )}
        >
          {course.title}
        </span>
        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-1.5 text-caption text-muted [overflow-wrap:anywhere]">
          {course.teacher?.name && <span>{course.teacher.name}</span>}
          <span className="inline-flex flex-wrap items-center gap-x-1.5 tabular-nums">
            {course.lessonCount ? (
              <>
                <span className="inline-flex items-center gap-1 font-medium text-lv-deep">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  已就绪 {course.lessonCount} 节
                </span>
                {duration && <span>· {duration}</span>}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-faint">
                <Clock3 aria-hidden="true" className="size-3.5" />
                课时准备中
              </span>
            )}
          </span>
        </span>
        {course.sponsor && (
          <SponsorBadge sponsor={course.sponsor} interactive={false} className="mt-1" />
        )}
        {done != null && course.lessonCount > 0 && (
          <span className="mt-2">
            <CourseMeter done={done} total={course.lessonCount} />
          </span>
        )}
      </span>
    </Link>
  );
}
