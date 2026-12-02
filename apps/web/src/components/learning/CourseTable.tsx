import { SponsorBadge } from '@xmarching/community-ui';
import { useLocale, useTranslations } from 'next-intl';
import type { CourseCard, CourseCatalog } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

/** 课程方向配的课程封面插画（public/art/courses） */
const TRACK_ART: Record<string, string> = {
  MARCHING: '/art/courses/brass.webp',
  PERCUSSION: '/art/courses/percussion.webp',
  COLOR_GUARD: '/art/courses/guard.webp',
  DRILL_DESIGN: '/art/courses/conducting.webp',
};

function CourseCell({ courses }: { courses: CourseCard[] }) {
  const t = useTranslations('learning');
  const ts = useTranslations('sponsor');
  const locale = useLocale();
  if (!courses.length) return <span className="text-sm text-faint">{t('coursePreparing')}</span>;
  return (
    <div className="space-y-3">
      {courses.map((course) => {
        const minutes = Math.round(course.durationSec / 60);
        return (
          <div key={course.id}>
            <a
              href={`/learn/courses/${encodeURIComponent(course.slug)}`}
              className="group block rounded-[3px] transition-colors hover:text-accent"
            >
              <span className="block font-semibold leading-snug text-navy group-hover:text-accent group-hover:underline">
                {course.title}
              </span>
              <span className="mt-1 block text-xs text-muted">
                {[
                  course.teacher?.name,
                  t('courseLessons', { count: course.lessonCount }),
                  minutes > 0 ? t('courseMinutes', { count: minutes }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </a>
            {course.sponsor && (
              <span className="mt-1.5 block">
                <SponsorBadge
                  sponsor={course.sponsor}
                  labelText={ts('label')}
                  orgBaseHref={`/${locale.toLowerCase()}/orgs`}
                />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * 学堂课程表（11 月调整“在线学习”）：行是课程方向（行进、打击乐、旗舞、行进编导），列是初级、中级、高级。
 * 点击上架课程直接进入学堂对应课程页；没上架的格子写“筹备中”。
 */
export function CourseTable({ catalog }: { catalog: CourseCatalog }) {
  const t = useTranslations('learning');
  const matching = (track: string, level: string) =>
    catalog.courses.filter((course) => course.track.code === track && course.level === level);
  return (
    <section className="bg-card py-12 md:py-16">
      <div className="container-content">
        <SectionTitle title={t('coursesTitle')} en="Courses" />
        <p className="-mt-4 mb-8 max-w-3xl text-sm leading-relaxed text-muted">
          {t('coursesNote')}
        </p>
        <div className="overflow-hidden rounded-card ring-1 ring-line">
          <div className="hidden grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))] border-b border-line bg-surface text-sm font-semibold text-navy md:grid">
            <span className="px-5 py-3">{t('courseTrack')}</span>
            {catalog.levels.map((level) => (
              <span key={level} className="border-l border-line px-5 py-3">
                {t(`level.${level}`)}
              </span>
            ))}
          </div>
          <ul className="divide-y divide-line">
            {catalog.tracks.map((track) => (
              <li
                key={track.code}
                className="grid md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]"
              >
                <span className="flex items-center gap-4 px-5 py-4">
                  {TRACK_ART[track.code] && (
                    // eslint-disable-next-line @next/next/no-img-element -- 静态插画
                    <img
                      src={TRACK_ART[track.code]}
                      alt=""
                      loading="lazy"
                      className="size-16 shrink-0 rounded-card object-cover ring-1 ring-line"
                    />
                  )}
                  <span className="font-serif text-lg font-bold text-navy">{track.name}</span>
                </span>
                {catalog.levels.map((level) => (
                  <span
                    key={level}
                    className="flex items-baseline gap-3 border-t border-line px-5 py-3 md:block md:border-l md:border-t-0 md:py-4"
                  >
                    <span className="w-10 shrink-0 text-xs font-semibold text-faint md:hidden">
                      {t(`level.${level}`)}
                    </span>
                    <CourseCell courses={matching(track.code, level)} />
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
