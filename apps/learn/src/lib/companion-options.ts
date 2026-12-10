import type { MyCourse } from './client';

/** AI 伴学“关联课时”下拉的一项；value 为课时 id，'' 表示不关联课时（通用问答） */
export interface CompanionLessonOption {
  value: string;
  label: string;
}

export const GENERAL_QA_OPTION: CompanionLessonOption = {
  value: '',
  label: '不关联课时（通用问答）',
};

type LearningItem = Pick<MyCourse, 'lastLessonId' | 'lastLessonTitle'> & {
  course: Pick<MyCourse['course'], 'title'>;
};

/**
 * 下拉选项：通用问答 + 从课时页带来的课时（不在在学列表里时标为“当前课时”）
 * + 每门在学课程最近学到的课时（“课程名 · 课时名”，按课时 id 去重）。
 */
export function companionLessonOptions(
  learning: readonly LearningItem[] | undefined,
  initialLessonId?: string | null,
): CompanionLessonOption[] {
  const seen = new Set<string>();
  const fromLearning: CompanionLessonOption[] = [];
  for (const item of learning ?? []) {
    const id = item.lastLessonId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    fromLearning.push({
      value: id,
      label: `${item.course.title} · ${item.lastLessonTitle || '最近课时'}`,
    });
  }
  const options = [GENERAL_QA_OPTION];
  if (initialLessonId && !seen.has(initialLessonId))
    options.push({ value: initialLessonId, label: '当前课时' });
  return [...options, ...fromLearning];
}

/** 默认选中：从课时页带来的课时 → 第一个在学课时 → 通用问答 */
export function defaultCompanionLessonId(
  options: readonly CompanionLessonOption[],
  initialLessonId?: string | null,
): string {
  if (initialLessonId) return initialLessonId;
  return options.find((option) => option.value !== '')?.value ?? '';
}
