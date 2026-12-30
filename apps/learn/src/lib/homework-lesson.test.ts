import { expect, it } from 'vitest';
import {
  canSyncLesson,
  checkInHref,
  returnToHomework,
  lessonPreset,
  practiceHref,
  practiceReviews,
  segmentFields,
  segmentTarget,
} from './homework-lesson';

const segment = { id: 'B', counts: 8, bpm: 96 };
const lesson = { id: 'lesson', courseSlug: 'basic', title: '基本功', accessAllowed: true };

it('只保留一组课程和课时，目标拍在已发布段落内', () => {
  expect(lessonPreset({ lesson: ['l1', 'l2'], course: 'a' })).toBeUndefined();
  const preset = lessonPreset({ lesson: 'l', course: 'a', set: 'B', count: '8' });
  const fields = segmentFields(segment, preset?.count);
  expect(segmentTarget(fields, [segment])).toEqual({
    set: 'B',
    fromCount: 1,
    toCount: 8,
    targetCount: 8,
    bpm: 96,
  });
  expect(segmentTarget(fields, [])).toBeNull();
  expect(segmentTarget(fields, [{ ...segment, counts: 7 }])).toBeNull();
  expect(segmentTarget({ ...fields, target: '9' }, [segment])).toBeNull();
  expect(segmentTarget(fields)).toBeTruthy();
});

it('从本人当前点评回练只传点评编号，范围外或已失效的标记不生成按钮', () => {
  const task = {
    id: 'task',
    lesson,
    practiceTarget: { set: 'B', fromCount: 3, toCount: 8, targetCount: 4 },
  };
  const comments = [
    { id: 'a', anchor: { startMs: 5000, set: 'A', count: 4 } },
    { id: 'b', anchor: { startMs: 1000, set: 'B', count: 2 } },
    { id: 'c', anchor: { startMs: 2000, set: 'B', count: 6 } },
    { id: 'd', anchor: { startMs: 3000 } },
  ];
  expect(practiceReviews(task, comments)).toEqual([{ id: 'c', count: 6 }]);
  expect(
    practiceReviews({ ...task, lesson: { ...lesson, targetAvailable: false } }, comments),
  ).toEqual([]);
  expect(practiceHref(task, 'c')).toBe('/lessons/lesson?course=basic&homework=task&comment=c');
  expect(practiceHref({ ...task, lesson: { ...lesson, accessAllowed: false } })).toBeUndefined();
});

it('只在北京当天完成指定课且缺少范围内打卡时才提供同步入口', () => {
  const task = { lesson: { ...lesson, passedAt: '2026-12-01T15:00:00Z' } };
  const now = Date.parse('2026-12-01T15:59:59Z');
  expect(canSyncLesson(task, now)).toBe(true);
  expect(canSyncLesson(task, now + 1000)).toBe(false);
  expect(canSyncLesson({ lesson }, now)).toBe(false);
  expect(canSyncLesson({ ...task, eligibleCheckIn: { id: 'a', date: '2026-12-01' } }, now)).toBe(
    false,
  );
});

it('打卡后回原作业确认提交，跨团、冲突和非法作业编号不生成返回地址', () => {
  expect(checkInHref({ id: 'work-1', scopeType: 'SECTION', scopeId: 'A', teamId: 'A' })).toBe(
    '/checkin?team=A&homework=work-1',
  );
  expect(checkInHref({ id: 'work-2', scopeType: 'CAMP', scopeId: 'B' })).toBe(
    '/checkin?camp=B&homework=work-2',
  );
  expect(returnToHomework('work-1', 'TEAM:A', 'TEAM:A')).toBe('/homework/work-1#submit-practice');
  for (const id of ['/other', '../', 'work?id=1', ['work-1', 'work-2']])
    expect(returnToHomework(id, 'TEAM:A', 'TEAM:A')).toBeUndefined();
  expect(returnToHomework('work-1', 'TEAM:A', 'TEAM:B')).toBeUndefined();
  expect(returnToHomework('work-1', 'TEAM:A', 'CAMP:A')).toBeUndefined();
  expect(returnToHomework('work-1', 'INVALID', 'INVALID')).toBeUndefined();
});
