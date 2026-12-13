import { describe, expect, it } from 'vitest';
import { lessonCounts, lessonOpen, neighborLessons } from './lesson-nav';

const lessons = ['l1', 'l2', 'l3', 'l4'].map((id) => ({ id }));
const ids = (n: ReturnType<typeof neighborLessons<{ id: string }>>) =>
  n && { prev: n.prev?.id ?? null, next: n.next?.id ?? null, index: n.index, total: n.total };

describe('课时页的上一节 / 下一节（B4）', () => {
  it('未发布的课时计入准备中，不重复计为未解锁', () => {
    expect(
      lessonCounts([
        { ready: true },
        { ready: true, accessAllowed: true },
        { ready: true, accessAllowed: false },
        { ready: false, accessAllowed: false },
      ]),
    ).toEqual({ open: 2, preparing: 1, locked: 1 });
  });

  it('第一节没有上一节', () => {
    expect(ids(neighborLessons(lessons, 'l1'))).toEqual({
      prev: null,
      next: 'l2',
      index: 0,
      total: 4,
    });
  });

  it('中间的课时前后都有', () => {
    expect(ids(neighborLessons(lessons, 'l3'))).toEqual({
      prev: 'l2',
      next: 'l4',
      index: 2,
      total: 4,
    });
  });

  it('最后一节没有下一节（页面改成“回到课程”）', () => {
    expect(ids(neighborLessons(lessons, 'l4'))).toEqual({
      prev: 'l3',
      next: null,
      index: 3,
      total: 4,
    });
  });

  it('当前课时不在目录里、目录是空的：不显示', () => {
    expect(neighborLessons(lessons, 'gone')).toBeNull();
    expect(neighborLessons([], 'l1')).toBeNull();
  });

  it('只有已上线、没被拦的课时能点进去；accessAllowed 没给时当作能进', () => {
    expect(lessonOpen({ ready: true, accessAllowed: true })).toBe(true);
    expect(lessonOpen({ ready: true })).toBe(true);
    expect(lessonOpen({ ready: true, accessAllowed: false })).toBe(false);
    expect(lessonOpen({ ready: false, accessAllowed: true })).toBe(false);
  });
});
