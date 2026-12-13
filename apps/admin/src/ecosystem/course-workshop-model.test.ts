import { describe, expect, it } from 'vitest';
import { moveLesson, nextLessonSort, outlineSummary, timeLabel } from './course-workshop-model';

const directory = (...sorts: number[]) =>
  sorts.map((sort, i) => ({ id: String.fromCharCode(65 + i), version: i + 1, sort }));

describe('课程工坊目录', () => {
  it('只交换相邻位置，保留版本与原始列表，跳过边界外操作', () => {
    const items = directory(10, 20, 30);
    expect(moveLesson(items, 1, 1)).toEqual([
      { id: 'C', version: 3, sort: 20 },
      { id: 'B', version: 2, sort: 30 },
    ]);
    expect(moveLesson(items, 2, -1)).toEqual(moveLesson(items, 1, 1));
    expect(moveLesson(items, 0, -1)).toEqual([]);
    expect(moveLesson(items, 2, 1)).toEqual([]);
    expect(items).toEqual(directory(10, 20, 30));
    expect(nextLessonSort(items)).toBe(40);
    expect(nextLessonSort([])).toBe(10);
  });
  it('遇到相同序号只顺延受影响的课时，不改动目录的其他段落', () => {
    expect(moveLesson(directory(0, 0, 10, 10, 11, 20, 20), 3, -1)).toEqual([
      { id: 'D', version: 4, sort: 10 },
      { id: 'C', version: 3, sort: 11 },
      { id: 'E', version: 5, sort: 12 },
    ]);
  });
  it('总时长只合计已就绪课时，教学要点和易错点可以稍后补齐', () => {
    const stats = outlineSummary([
      { ready: true, durationSec: 95, tips: ['要点'], mistakes: ['易错点'] },
      { ready: false, durationSec: 60 },
      { ready: true, durationSec: 30, tips: ['要点'] },
    ]);
    expect(stats).toEqual({ duration: 125, ready: 2, missing: 1, unguided: 2 });
    expect(timeLabel(stats.duration)).toBe('2:05');
    expect(timeLabel(null)).toBe('—');
  });
});
