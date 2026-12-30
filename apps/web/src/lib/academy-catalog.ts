import type { CourseDetail } from './types';

// 官网只列招生达标课程，完整目录整页进入同域名下的学堂。
export const LEARN_COURSES = '/learn/courses';

type Course = { slug: string; lessonCount: number; catalogReady?: boolean };
type Trial = { id: string; courseSlug: string; learnHref: string };
const LESSON_ID = /^[a-zA-Z0-9_-]+$/;

type PreviewCourse = Pick<Course, 'slug' | 'lessonCount'> & {
  track: { code: string };
  learning?: { avatarId?: string | null; access?: string | null } | null;
};

export function formationCandidateSlugs(
  courses: readonly PreviewCourse[] | undefined,
  preferredSlug?: string,
) {
  const drill = courses?.find(
    (course) => course.track.code === 'DRILL_DESIGN' && course.lessonCount > 0,
  );
  const avatars = courses?.filter((course) => course.learning?.avatarId && course.lessonCount > 0);
  const avatar = avatars?.find((course) => course.learning?.access === 'FREE') ?? avatars?.[0];
  return [...new Set([preferredSlug, avatar?.slug, drill?.slug])].filter(
    (slug): slug is string => !!slug && LESSON_ID.test(slug),
  );
}

/** 招生页只展示服务端明确标记达标的课程。旧接口缺少标志时仍可进入学堂。 */
export function isCatalogReady(course: Course) {
  return course.catalogReady === true && course.lessonCount > 0;
}

/** 首页推荐保证课时免费开放，展示页还需校验所属课程达标。 */
export function academyTrialHref(
  courses: readonly Course[] | undefined,
  lesson: Trial | null | undefined,
) {
  if (!lesson || !LESSON_ID.test(lesson.id) || lesson.learnHref !== '/learn/lessons/' + lesson.id)
    return undefined;
  return courses?.some((course) => course.slug === lesson.courseSlug && isCatalogReady(course))
    ? lesson.learnHref
    : undefined;
}

/** 单节试练只采用匿名课程详情明确允许的课件，不据此放宽整课招生条件。 */
export function formationTrial(
  course: Pick<CourseDetail, 'accessState' | 'lessons'> | null,
  preferredId?: string,
) {
  if (!course || course.accessState === 'FEATURE_DISABLED') return;
  const eligible = course.lessons.filter(
    (lesson) =>
      lesson.kind === 'DRILL_3D' &&
      lesson.ready &&
      lesson.freePreview &&
      lesson.accessAllowed === true &&
      lesson.timelineId?.trim() &&
      LESSON_ID.test(lesson.id) &&
      Number.isFinite(lesson.durationSec) &&
      (lesson.durationSec ?? 0) > 0,
  );
  const lesson = eligible.find((item) => item.id === preferredId) ?? eligible[0];
  if (!lesson?.durationSec) return;
  return { href: '/learn/lessons/' + lesson.id, seconds: lesson.durationSec };
}
