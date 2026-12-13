/**
 * 课时页的“上一节 / 下一节”（B4）：按课程详情里的课时顺序走，不跳过进不去的课时。
 * 进不去的照样列出来、带锁，点了去课程页看怎么开通，不绕过权限。
 */
import type { LessonItem } from './client';

/** 能不能点进去：已上线、且没被拦（和课程目录同一口径） */
export function lessonOpen(lesson: Pick<LessonItem, 'ready' | 'accessAllowed'>): boolean {
  return lesson.ready && lesson.accessAllowed !== false;
}

export function lessonCounts(lessons: readonly Pick<LessonItem, 'ready' | 'accessAllowed'>[]) {
  const counts = { open: 0, preparing: 0, locked: 0 };
  for (const lesson of lessons) {
    if (!lesson.ready) counts.preparing++;
    else if (lessonOpen(lesson)) counts.open++;
    else counts.locked++;
  }
  return counts;
}

/**
 * 当前课时的前后两节。`index` 从 0 数，`total` 是课程里的课时数；
 * 当前课时不在目录里（目录还没取到、课时被移走）时给 null，页面就不显示这一条。
 */
export function neighborLessons<T extends { id: string }>(
  lessons: readonly T[],
  currentId: string,
): { prev: T | null; next: T | null; index: number; total: number } | null {
  const index = lessons.findIndex((l) => l.id === currentId);
  if (index < 0) return null;
  return {
    prev: lessons[index - 1] ?? null,
    next: lessons[index + 1] ?? null,
    index,
    total: lessons.length,
  };
}
