import { SponsorBadge } from '@xmarching/community-ui';
import { ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { isCatalogReady } from '@/lib/academy-catalog';
import type { CourseCard, CourseCatalog } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

// 学堂是同一域名下的另一个应用（/learn）：不带语言前缀，整页进入（同全站现有学堂入口写法），不用站内 Link 客户端切换
const LEARN_HOME = '/learn';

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
  // 没有上架课程的格子留空：只展示已上架的课程，不满屏“筹备中”
  if (!courses.length) return null;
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
 * 学堂课程目录：行是课程方向（行进、打击乐、旗舞、行进编导），列是初级、中级、高级。
 * 只展示达到招生标准的课程卡片，点击直接进入学堂对应课程页；整行都没有课程的方向不显示；
 * 区分暂无可学课程和目录接口不可用。
 */
export function CourseTable({ catalog }: { catalog: CourseCatalog | null }) {
  const t = useTranslations('learning');
  const tn = useTranslations('nav');
  const matching = (track: string, level: string) =>
    catalog?.courses.filter(
      (course) => isCatalogReady(course) && course.track.code === track && course.level === level,
    ) ?? [];
  const visibleTracks =
    catalog?.tracks.filter((track) =>
      catalog.levels.some((level) => matching(track.code, level).length > 0),
    ) ?? [];
  if (!catalog || visibleTracks.length === 0) {
    return (
      <section className="bg-card py-12 md:py-16">
        <div className="container-content">
          <SectionTitle title={t('coursesTitle')} en="Courses" />
          <p className="-mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-relaxed text-muted md:text-base">
            {catalog ? t('coursesComingSoon') : t('coursesUnavailable')}
            <a href={LEARN_HOME} className="link-yard">
              {tn('enterAcademy')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </p>
        </div>
      </section>
    );
  }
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
            {visibleTracks.map((track) => (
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
                {catalog.levels.map((level) => {
                  const levelCourses = matching(track.code, level);
                  return (
                    <span
                      key={level}
                      className="flex items-baseline gap-3 border-t border-line px-5 py-3 md:block md:border-l md:border-t-0 md:py-4"
                    >
                      {levelCourses.length > 0 && (
                        <span className="w-10 shrink-0 text-xs font-semibold text-faint md:hidden">
                          {t(`level.${level}`)}
                        </span>
                      )}
                      <CourseCell courses={levelCourses} />
                    </span>
                  );
                })}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
