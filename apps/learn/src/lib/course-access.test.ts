import { expect, it } from 'vitest';
import { courseLessons } from './course-access';
import { lessonCounts } from './lesson-nav';

const lesson = { ready: true, freePreview: false, stageId: 'one' };
const stages = [{ id: 'one', unlocked: false }];
it('逐课结果优先于阶段和课程，准备中的课时仍不可学', () => {
  const lessons = [
    { ...lesson, accessAllowed: true },
    { ...lesson, accessAllowed: false, freePreview: true },
    { ...lesson, accessAllowed: true, ready: false },
    lesson,
  ];
  expect(
    lessonCounts(courseLessons({ accessState: 'ENTITLEMENT_REQUIRED', lessons }, stages)),
  ).toEqual({ open: 1, locked: 2, preparing: 1 });
  expect(lessonCounts(courseLessons({ accessState: 'OK', lessons }, stages))).toEqual({
    open: 1,
    locked: 2,
    preparing: 1,
  });
});

it('旧课程按登录、试看、会员和阶段规则回退，不把缺失的逐课结果当作开放', () => {
  const lessons = [lesson, { ...lesson, freePreview: true }];
  for (const accessState of ['LOGIN_REQUIRED', 'FEATURE_DISABLED'] as const)
    expect(lessonCounts(courseLessons({ accessState, lessons })).locked).toBe(2);
  expect(lessonCounts(courseLessons({ accessState: 'MEMBERSHIP_REQUIRED', lessons })).open).toBe(1);
  expect(lessonCounts(courseLessons({ accessState: 'OK', lessons }, stages)).open).toBe(1);
  expect(lessonCounts(courseLessons({ accessState: 'OK', lessons })).open).toBe(2);
});
