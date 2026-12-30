import type { GraphTx } from '../src/domain/ecosystem/graph-access';
import type { Course, Lesson, Homework, HomeworkSubmission } from '../src/generated/prisma/client';
import { HomeworkService } from '../src/domain/courses/homework';
import {
  homeworkLesson,
  checkInEvidence,
  targetAvailable,
  matchesSegment,
  practiceSegments,
  scopeCanStudy,
} from '../src/domain/courses/homework-lesson';

const scope = { scopeType: 'TEAM' as const, scopeId: 't', lessonId: 'l' };
const course = { id: 'c', access: 'LOGIN' } as Course;
const lesson = { id: 'l', courseId: 'c' } as Lesson;

const teacher = { typ: 'user' as const, id: 'teacher', sessionId: 'session', permissions: [] };
const actor = { adminId: teacher.id, ip: '', ua: '' };
function serviceWith(tx: object, recording: object) {
  return new HomeworkService(
    { run: (_p: unknown, fn: (client: object) => unknown) => fn(tx), log: jest.fn() } as never,
    recording as never,
    {} as never,
    {} as never,
    { register: jest.fn() } as never,
    {} as never,
    { get: () => 'MOCK' } as never,
  );
}

test('only managers can preview options and writes recheck the current segment after preview', async () => {
  const managed = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const create = jest.fn();
  const data = { bpm: 96, segments: [{ id: 'A', from: 8, to: 16 }] };
  const tx = {
    course: { findFirst: async () => course },
    lesson: { findFirst: async () => ({ ...lesson, timelineId: 'timeline', kind: 'DRILL_3D' }) },
    lessonTimeline: {
      findMany: async () => [{ id: 'timeline', lessonId: lesson.id }],
      findFirst: async () => ({ data, checksum: 'published' }),
    },
    teamMember: { findMany: jest.fn().mockResolvedValue([{ userId: 'learner' }]) },
    user: { findMany: async () => [{ id: 'learner' }] },
    homework: { create },
  };
  const homework = serviceWith(tx, { managed });
  await expect(homework.lessonOptions(teacher, scope)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(homework.lessonOptions(teacher, scope)).resolves.toEqual({
    state: 'OK',
    lessonRevision: expect.stringMatching(/^[a-f0-9]{64}$/),
    segments: [{ id: 'A', counts: 8, bpm: 96 }],
  });
  expect(tx.teamMember.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] } }),
    }),
  );
  await expect(homework.lessonOptions(teacher, { ...scope, kind: 'CHECKIN' })).resolves.toEqual({
    state: 'UNAVAILABLE',
    segments: [],
  });
  data.segments[0].to = 12;
  const input = {
    ...scope,
    kind: 'AUDIO' as const,
    title: 'test',
    instructions: 'practice',
    dueAt: new Date(Date.now() + 86400000).toISOString(),
    practiceTarget: { set: 'A', fromCount: 1, toCount: 8, targetCount: 6 },
  };
  await expect(homework.create(teacher, input, actor)).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
    details: { field: 'practiceTarget' },
  });
  expect(create).not.toHaveBeenCalled();
});

test('rechecking an already graded retry as undetermined clears the old score until an in-person decision', async () => {
  const retry = {
    id: 'retry',
    attempt: 2,
    homeworkId: 'hw',
    userId: 'student',
    version: 3,
    status: 'GRADED',
    grade: 87,
    previousSubmissionId: 'original',
    submittedAt: new Date(),
    retainUntil: new Date(Date.now() + 86400000),
  };
  const update = jest.fn().mockImplementation(({ data }) => ({ ...retry, ...data, version: 4 }));
  const homework = serviceWith(
    {
      $queryRaw: async () => [],
      homeworkSubmission: {
        findUnique: jest.fn().mockResolvedValueOnce(retry).mockResolvedValueOnce(null),
        update,
      },
      homeworkExpiredAttempt: { findFirst: async () => null },
      user: { count: async () => 1 },
      featureFlag: { findUnique: async () => null },
    },
    {
      row: async () => ({ ...scope, id: 'hw', kind: 'CHECKIN' }),
      managed: async () => true,
      member: async () => true,
    },
  );
  const result = await homework.recheck(
    teacher,
    retry.id,
    {
      version: retry.version,
      outcome: 'UNDETERMINED',
      feedback: '现场核对',
    },
    actor,
  );
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ grade: null, followUp: 'IN_PERSON' }),
    }),
  );
  expect(result).not.toHaveProperty('grade');
});

test('a check-in cannot substitute for an unfinished lesson or unanswered quiz', async () => {
  const findFirst = jest.fn().mockResolvedValue({ id: 'check' });
  const homework = serviceWith(
    {
      homeworkSubmission: { findFirst: async () => null },
      lesson: { findFirst: async () => ({ ...lesson, timelineId: 'timeline', kind: 'DRILL_3D' }) },
      course: { findFirst: async () => course },
      lessonTimeline: { findMany: async () => [{ id: 'timeline', lessonId: lesson.id }] },
      checkIn: { findFirst },
      lessonProgress: { findUnique: async () => ({ completed: false }) },
    },
    {
      submissionAccess: async () => ({
        ...scope,
        id: 'hw',
        kind: 'CHECKIN',
        createdAt: new Date(),
      }),
      expiredAttempt: async () => null,
      rules: async () => ({}),
    },
  );
  await expect(homework.submit(teacher, 'hw', { checkInId: 'check' }, actor)).rejects.toMatchObject(
    {
      details: { reason: 'LESSON_COMPLETION_REQUIRED' },
    },
  );
  expect(findFirst).not.toHaveBeenCalled();
});

test('same-day attendance can cover a different lesson and a retry only after another completion', async () => {
  const findFirst = jest.fn().mockResolvedValue({ id: 'check', date: '2026-12-02' });
  const progress = {
    completed: true,
    passedAt: new Date('2026-12-01T17:00:00Z'),
    passedTimelineVersion: 4,
  };
  const tx = {
    checkIn: { findFirst },
    lessonProgress: { findUnique: async () => progress },
    lessonTimeline: { findFirst: async () => ({ version: 4 }) },
  } as unknown as GraphTx;
  const task = { ...scope, createdAt: new Date('2026-12-01T14:00:00Z') } as Homework;
  const previous = {
    status: 'RETURNED',
    updatedAt: new Date('2026-12-01T18:00:00Z'),
  } as HomeworkSubmission;
  const evidence = () =>
    checkInEvidence(tx, task, 'student', previous, { ...lesson, timelineId: 'timeline' }, 'check');
  expect(await evidence()).toEqual({});
  progress.passedAt = new Date('2026-12-01T18:05:00Z');
  progress.passedTimelineVersion = 3;
  expect(await evidence()).toEqual({});
  progress.passedTimelineVersion = 4;
  expect(await evidence()).toEqual({
    check: { id: 'check', date: '2026-12-02' },
    proof: { lessonPassedAt: progress.passedAt, lessonTimelineVersion: 4 },
  });
  expect(findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { userId: 'student', date: '2026-12-02', teamId: 't', id: 'check' },
    }),
  );
});

test('lesson assignment needs both a ready asset and a published parent', async () => {
  const findFirst = jest.fn().mockResolvedValue(null);
  const tx = {
    course: { findFirst },
    lesson: {
      findFirst: jest.fn().mockResolvedValue({
        ...lesson,
        kind: 'VIDEO',
        video: { status: 'READY', provider: 'MOCK', videoId: 'video' },
      }),
    },
  } as unknown as GraphTx;
  expect(await homeworkLesson(tx, 'l', 'ALIYUN')).toBeNull();
  expect(findFirst).not.toHaveBeenCalled();
  expect(await homeworkLesson(tx, 'l', 'MOCK')).toBeNull();
  expect(findFirst).toHaveBeenCalledWith({
    where: {
      id: 'c',
      status: 'PUBLISHED',
      deletedAt: null,
      publishedAt: { lte: expect.any(Date) },
    },
  });
});

test('only unique explicitly named segments permit relative, one-based task positions', () => {
  const segments = practiceSegments({
    bpm: 90,
    segments: [
      { id: 'A', from: 0, to: 8 },
      { id: 'A', from: 8, to: 16 },
      { id: 'B', from: 16, to: 24 },
      { from: 24, to: 32 },
    ],
  });
  expect(segments).toEqual([{ id: 'B', counts: 8, bpm: 90 }]);
  const target = { set: 'B', fromCount: 1, toCount: 8, targetCount: 8 };
  expect(matchesSegment(segments, target)).toBe(true);
  const snapshot = { timelineId: 'timeline', timelineChecksum: 'old' };
  const assignedAt = new Date('2026-12-01');
  expect(targetAvailable({ segments, snapshot }, { ...target, ...snapshot }, assignedAt)).toBe(
    true,
  );
  expect(targetAvailable({ segments, updatedAt: new Date('2026-12-02') }, target, assignedAt)).toBe(
    false,
  );
  expect(targetAvailable({ segments, updatedAt: new Date('2026-11-30') }, target, assignedAt)).toBe(
    true,
  );
  expect(
    targetAvailable(
      { segments, snapshot },
      { ...target, ...snapshot, timelineChecksum: 'changed' },
      assignedAt,
    ),
  ).toBe(false);
  for (const invalid of [{ set: 'A' }, { fromCount: 0 }, { toCount: 24 }, { targetCount: 9 }])
    expect(matchesSegment(segments, { ...target, ...invalid })).toBe(false);
});

test('membership is checked in a single query and duplicate records cannot cover another student', async () => {
  const findMany = jest.fn().mockResolvedValue([{ userId: 'a' }, { userId: 'a' }]);
  const tx = { membership: { findMany } } as unknown as GraphTx;
  const member = { ...course, access: 'MEMBER' as const };
  expect(await scopeCanStudy(tx, member, lesson, scope, ['a', 'b'])).toBe(false);
  expect(await scopeCanStudy(tx, member, { ...lesson, freePreview: true }, scope, ['a', 'b'])).toBe(
    true,
  );
  expect(await scopeCanStudy(tx, course, lesson, scope, [])).toBe(false);
  expect(findMany).toHaveBeenCalledTimes(1);
});

test('a school replay checks the actual school audience even when the course has a free preview', async () => {
  const tx = {
    liveSession: {
      findUnique: async () => ({ scopeType: 'SCHOOL', scopeId: 'school', status: 'REPLAY_READY' }),
    },
    featureFlag: { findUnique: async () => ({ enabled: true }) },
    school: { findFirst: async () => ({ id: 'school' }) },
    schoolAffiliation: { findMany: async () => [{ userId: 'member' }] },
    scopeRole: { findMany: async () => [] },
    clinicSession: { findUnique: async () => null },
  } as unknown as GraphTx;
  const replay = { ...lesson, liveSessionId: 'live', freePreview: true };
  expect(await scopeCanStudy(tx, course, replay, scope, ['member', 'guest'])).toBe(false);
  expect(await scopeCanStudy(tx, course, replay, scope, ['member'])).toBe(true);
});

test('a paid stage still requires completed prerequisites or an explicit unlock for everyone', async () => {
  const ids = ['a', 'b'];
  const count = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  const tx = {
    entitlement: { findMany: async () => ids.map((userId) => ({ userId, source: 'ORDER' })) },
    courseStage: {
      findUnique: async () => ({ id: 's', sort: 2, courseId: 'c', unlockRule: 'PREVIOUS' }),
      findFirst: async () => ({ id: 'prev' }),
    },
    stageUnlock: { findMany: async () => [{ userId: 'a' }] },
    lesson: { findMany: async () => [{ id: 'pre' }] },
    lessonProgress: { count },
  } as unknown as GraphTx;
  const check = () =>
    scopeCanStudy(tx, { ...course, learnAccess: 'PAID' }, { ...lesson, stageId: 's' }, scope, ids);
  expect(await check()).toBe(false);
  expect(await check()).toBe(true);
  expect(count).toHaveBeenCalledWith({
    where: { userId: { in: ['b'] }, lessonId: { in: ['pre'] }, completed: true },
  });
});
