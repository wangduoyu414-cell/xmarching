import { ContentPresentation } from '../src/domain/content/presentation';
import { Courses } from '../src/domain/courses/courses';

function playback(kind = 'VIDEO', coverFileId: string | null = 'image', access = 'FREE') {
  const lesson = {
    id: 'lesson',
    courseId: 'course',
    kind,
    timelineId: 'timeline',
    coverFileId,
    video: { status: 'READY', provider: 'MOCK', videoId: 'mock-lesson' },
  };
  const file = jest.fn().mockResolvedValue({
    id: 'image',
    objectKey: 'frame.jpg',
    width: 800,
    height: 450,
    alt: { en: 'Glide step' },
  });
  const tx = {
    $executeRaw: jest.fn(),
    lesson: { findFirst: async () => lesson },
    lessonTimeline: { findMany: async () => [{ id: 'timeline', lessonId: lesson.id }] },
    course: { findFirst: async () => ({ id: 'course', access }) },
    locale: { findMany: async () => [{ code: 'en', enabled: true, isDefault: true }] },
    file: { findFirst: file },
  };
  const db = { client: { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
  const providers = {
    storage: { publicUrl: (key: string) => 'https://example.test/' + key },
    vod: { signPlayUrl: async () => ({ hlsUrl: 'sample.m3u8' }) },
  };
  const courses = new Courses(
    {} as never,
    db as never,
    new ContentPresentation(db as never, providers as never),
    providers as never,
    {} as never,
    { check: jest.fn() } as never,
    { get: () => 'MOCK' } as never,
  );
  const play = () => courses.play(lesson.id, { query: {}, get: jest.fn() } as never);
  return { play, file };
}

test('authorized video playback resolves only a ready public image and tolerates its removal', async () => {
  const { play, file } = playback();
  expect((await play()).cover).toEqual({
    id: 'image',
    url: 'https://example.test/frame.jpg',
    width: 800,
    height: 450,
    alt: 'Glide step',
  });
  expect(file).toHaveBeenCalledWith({
    where: { id: 'image', status: 'READY', bucket: 'PUBLIC', mime: { startsWith: 'image/' } },
  });
  file.mockResolvedValueOnce(null);
  expect((await play()).cover).toBeNull();
});

test('denied playback never resolves a cover', async () => {
  const { play, file } = playback('VIDEO', 'image', 'LOGIN');
  await expect(play()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  expect(file).not.toHaveBeenCalled();
});

test.each(['AVATAR_3D', 'DRILL_3D', 'VIDEO'])('%s skips unused cover lookups', async (kind) => {
  const { play, file } = playback(kind, kind === 'VIDEO' ? null : 'image');
  expect((await play()).cover).toBeNull();
  expect(file).not.toHaveBeenCalled();
});
