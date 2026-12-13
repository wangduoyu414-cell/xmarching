import { Curriculum } from '../src/domain/courses/curriculum';
import { Prisma } from '../src/generated/prisma/client';

test('editing a legacy publication preserves its public revision, duration and content until approval', async () => {
  const lesson = {
    id: 'lesson',
    courseId: 'course',
    kind: 'AVATAR_3D',
    timelineId: 'timeline',
    durationSec: 30,
  };
  const course = {
    id: lesson.courseId,
    learnAccess: 'FREE',
    status: 'PUBLISHED',
    publishedAt: new Date(1),
  };
  const row = {
    id: lesson.timelineId,
    lessonId: lesson.id,
    format: 'XM_TIMELINE_V1',
    cues: [],
    data: { bpm: 60, segments: [{ from: 0, to: 30, type: 'prep' }] },
    durationSec: 30,
    version: 7,
    status: 'PUBLISHED',
    checksum: 'old',
    createdAt: new Date(1),
    updatedAt: new Date(2),
    draft: null,
  };
  const tx = {
    $queryRaw: jest.fn(),
    course: { findFirst: async () => course },
    lesson: { findFirst: async () => lesson, update: jest.fn() },
    lessonTimeline: {
      findUnique: async () => row,
      findFirst: async () => row,
      findMany: async ({ where }: { where: { data: { not?: unknown } } }) =>
        row.status === 'PUBLISHED' && !!row.data === 'not' in where.data ? [row] : [],
      update: async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(
          row,
          Object.fromEntries(
            Object.entries(data).map(([key, value]) => [
              key,
              value === Prisma.DbNull ? null : value,
            ]),
          ),
        ),
    },
    featureFlag: { findUnique: async () => ({ enabled: true }) },
    file: { count: async () => 0 },
  };
  const transact = (fn: (t: typeof tx) => unknown) => fn(tx);
  const revalidate = jest.fn();
  const service = new Curriculum(
    {
      db: { client: { $transaction: transact } },
      feature: jest.fn(),
      log: jest.fn(),
      run: (_: unknown, fn: Parameters<typeof transact>[0]) => transact(fn),
    } as never,
    { revalidate } as never,
    { get: () => 'MOCK' } as never,
  );
  const p = { typ: 'admin' as const, id: 'admin', sessionId: 's', permissions: [] };
  const actor = { adminId: p.id, ip: '', ua: '' };
  const read = () => service.publicLesson(lesson.id, undefined, 'en', true);
  const previous = await read();
  const draft = await service.timeline(
    p,
    {
      version: 7,
      data: null,
      cues: [{ atMs: 10000, kind: 'TEXT', label: 'private' }],
    },
    actor,
    row.id,
  );
  expect(draft).toMatchObject({
    version: 8,
    publishedVersion: 7,
    status: 'DRAFT',
    durationSec: 10,
  });
  expect(await read()).toEqual(previous);
  await expect(service.publishTimeline(p, row.id, 7, actor)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  await expect(service.timeline(p, { version: 7, cues: [] }, actor, row.id)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  expect(tx.lesson.update).not.toHaveBeenCalled();
  const revised = await service.timeline(p, { version: 8 }, actor, row.id);
  expect(revised.cues).toEqual(draft.cues);
  expect(await read()).toEqual(previous);
  expect(revalidate).not.toHaveBeenCalled();
  await service.publishTimeline(p, row.id, 9, actor);
  expect(revalidate).toHaveBeenCalledTimes(1);
  expect(revalidate).toHaveBeenCalledWith(['courses']);
  expect(await read()).toMatchObject({
    version: 10,
    status: 'PUBLISHED',
    durationSec: 10,
    cues: draft.cues,
  });
  expect(await read()).not.toHaveProperty('data');
  expect(row.draft).toBeNull();
  expect(tx.lesson.update).toHaveBeenCalledWith({
    where: { id: lesson.id },
    data: expect.objectContaining({ durationSec: 10 }),
  });
});
