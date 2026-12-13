import type { CourseDetail, CourseStage, LessonItem } from './client';

/** 逐课授权包含试看与单阶段授权。仅旧课程缺少逐课结果时才按课程和阶段补齐。 */
export function courseLessons<
  T extends Pick<LessonItem, 'freePreview' | 'stageId' | 'accessAllowed'>,
>(
  course: { accessState: CourseDetail['accessState']; lessons: readonly T[] },
  stages: readonly Pick<CourseStage, 'id' | 'unlocked'>[] = [],
) {
  const locked = new Set(stages.filter((stage) => !stage.unlocked).map((stage) => stage.id));
  return course.lessons.map((lesson) => {
    if (lesson.accessAllowed != null) return lesson;
    const state = course.accessState;
    const accessAllowed =
      state !== 'FEATURE_DISABLED' &&
      state !== 'LOGIN_REQUIRED' &&
      (lesson.freePreview || (state === 'OK' && !(lesson.stageId && locked.has(lesson.stageId))));
    return { ...lesson, accessAllowed };
  });
}
