// 官网只列招生达标课程，完整目录整页进入同域名下的学堂。
export const LEARN_COURSES = '/learn/courses';

type Course = { slug: string; lessonCount: number; catalogReady?: boolean };
type Trial = { id: string; courseSlug: string; learnHref: string };

/** 招生页只展示服务端明确标记达标的课程。旧接口缺少标志时仍可进入学堂。 */
export function isCatalogReady(course: Course) {
  return course.catalogReady === true && course.lessonCount > 0;
}

/** 首页推荐保证课时免费开放，展示页还需校验所属课程达标。 */
export function academyTrialHref(
  courses: readonly Course[] | undefined,
  lesson: Trial | null | undefined,
) {
  if (
    !lesson ||
    !/^[a-zA-Z0-9_-]+$/.test(lesson.id) ||
    lesson.learnHref !== '/learn/lessons/' + lesson.id
  )
    return undefined;
  return courses?.some((course) => course.slug === lesson.courseSlug && isCatalogReady(course))
    ? lesson.learnHref
    : undefined;
}
