import { describe, expect, it } from 'vitest';
import {
  companionLessonOptions,
  defaultCompanionLessonId,
  GENERAL_QA_OPTION,
} from './companion-options';

const item = (title: string, lastLessonId: string | null, lastLessonTitle: string) => ({
  course: { title },
  lastLessonId,
  lastLessonTitle,
});

describe('companionLessonOptions', () => {
  it('没有在学课程：只有通用问答，默认通用问答', () => {
    const options = companionLessonOptions([], undefined);
    expect(options).toEqual([GENERAL_QA_OPTION]);
    expect(defaultCompanionLessonId(options)).toBe('');
    expect(companionLessonOptions(undefined)).toEqual([GENERAL_QA_OPTION]);
  });

  it('多门在学课程：列出各自最近课时，跳过没看过的课程并按课时去重，默认第一个课时', () => {
    const options = companionLessonOptions([
      item('行进基础', 'L1', '滑步'),
      item('小军鼓', null, ''),
      item('行进进阶', 'L2', '转身'),
      item('行进基础（重复）', 'L1', '滑步'),
    ]);
    expect(options).toEqual([
      GENERAL_QA_OPTION,
      { value: 'L1', label: '行进基础 · 滑步' },
      { value: 'L2', label: '行进进阶 · 转身' },
    ]);
    expect(defaultCompanionLessonId(options)).toBe('L1');
  });

  it('从课时页带来的课时不在在学列表里：标为“当前课时”并默认选中', () => {
    const options = companionLessonOptions([item('行进基础', 'L1', '滑步')], 'L9');
    expect(options).toEqual([
      GENERAL_QA_OPTION,
      { value: 'L9', label: '当前课时' },
      { value: 'L1', label: '行进基础 · 滑步' },
    ]);
    expect(defaultCompanionLessonId(options, 'L9')).toBe('L9');
  });

  it('从课时页带来的课时已在在学列表里：不重复列出，默认选中它', () => {
    const options = companionLessonOptions(
      [item('行进基础', 'L1', '滑步'), item('行进进阶', 'L2', '转身')],
      'L2',
    );
    expect(options.map((option) => option.value)).toEqual(['', 'L1', 'L2']);
    expect(defaultCompanionLessonId(options, 'L2')).toBe('L2');
  });

  it('课时标题为空时写“最近课时”', () => {
    expect(companionLessonOptions([item('行进基础', 'L1', '')])[1]).toEqual({
      value: 'L1',
      label: '行进基础 · 最近课时',
    });
  });
});
