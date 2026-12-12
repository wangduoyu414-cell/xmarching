import { HomeworkService } from '../src/domain/courses/homework';
import { HomeworkRecordingAccess } from '../src/domain/courses/homework-recording-access';
import type { Principal } from '../src/domain/auth/sessions';

const principal = (id: string): Principal => ({ typ: 'user', id, sessionId: '', permissions: [] });

function fixture() {
  const h = { id: 'homework', scopeType: 'TEAM', scopeId: 'team', title: '作业', status: 'CLOSED' };
  const s = {
    id: 'submission',
    homeworkId: h.id,
    userId: 'student',
    attempt: 1,
    status: 'SUBMITTED',
    recordingConsentId: 'consent',
    recordingRevokedAt: null as Date | null,
    retainUntil: new Date(Date.now() + 86400000),
    submittedAt: new Date(),
    mediaStatus: 'READY',
    fileId: 'file',
    vodProvider: null,
    recordingViewers: 'TEACHERS',
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    homeworkSubmission: {
      findUnique: jest.fn(async () => s),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn(),
    },
    homework: { findMany: jest.fn().mockResolvedValue([h]) },
    homeworkExpiredAttempt: { updateMany: jest.fn() },
    guardianRequest: { findMany: jest.fn().mockResolvedValue([{ id: 'consent' }]) },
    user: {
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockResolvedValue({ nickname: '学员' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    file: { findFirst: jest.fn().mockResolvedValue({ mime: 'audio/aac', objectKey: 'private' }) },
    comment: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
  };
  const access = { run: (_p: unknown, fn: (tx: unknown) => unknown) => fn(tx) };
  const recording = new HomeworkRecordingAccess(access as never, {} as never);
  jest.spyOn(recording, 'row').mockResolvedValue(h as never);
  jest
    .spyOn(recording, 'rules')
    .mockResolvedValue({ enabled: true, viewers: 'TEACHERS', retentionDays: 30 });
  jest.spyOn(recording, 'managed').mockImplementation(async (_tx, p) => p.id === 'teacher');
  jest.spyOn(recording, 'member').mockResolvedValue(true);
  const sign = jest.fn().mockResolvedValue('signed');
  const service = new HomeworkService(
    access as never,
    recording,
    {} as never,
    { storage: { signGetUrl: sign } } as never,
    { register: jest.fn() } as never,
    {} as never,
    {} as never,
  );
  return { service, recording, tx, s, sign };
}

test('明确撤权后教师与本人都不能读收件、点评或重新签发原件，不触发删除', async () => {
  const { service, s, sign } = fixture();
  s.recordingRevokedAt = new Date();
  for (const actor of ['student', 'teacher']) {
    await expect(service.getSubmission(principal(actor), s.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.media(principal(actor), s.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      service.reviews(principal(actor), s.id, { page: 1, pageSize: 20 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  }
  expect(sign).not.toHaveBeenCalled();
});

test('历史授权自然到期、作业关闭不代替明确撤权标记，无关联旧收件保留既有行为', async () => {
  const { service, s } = fixture();
  expect((await service.getSubmission(principal('student'), s.id)).id).toBe(s.id);
  expect(await service.media(principal('teacher'), s.id)).toMatchObject({ url: 'signed' });
  Object.assign(s, { recordingConsentId: null });
  expect((await service.getSubmission(principal('teacher'), s.id)).id).toBe(s.id);
});

test('解绑只按已明确关联的请求 ID 标记收件，包含此前因版本变更失效的同意', async () => {
  const { recording, tx } = fixture();
  await recording.revokeCollectedRecordings(tx as never, 'binding');
  expect(tx.guardianRequest.findMany).toHaveBeenCalledWith({
    where: { bindingId: 'binding', kind: 'HOMEWORK_RECORDING' },
    select: { id: true },
  });
  expect(tx.homeworkSubmission.updateMany).toHaveBeenCalledWith({
    where: { recordingConsentId: { in: ['consent'] }, recordingRevokedAt: null },
    data: { recordingRevokedAt: expect.any(Date) },
  });
  expect(tx.homeworkExpiredAttempt.updateMany).toHaveBeenCalledWith({
    where: { recordingConsentId: { in: ['consent'] }, recordingRevokedAt: null },
    data: { recordingRevokedAt: expect.any(Date) },
  });
  tx.guardianRequest.findMany.mockResolvedValueOnce([]);
  tx.homeworkSubmission.updateMany.mockClear();
  await recording.revokeCollectedRecordings(tx as never, 'unrelated');
  expect(tx.homeworkSubmission.updateMany).not.toHaveBeenCalled();
});

test('管理队列在计数与分页前排除已撤权收件', async () => {
  const { service, tx } = fixture();
  await service.submissions(
    { typ: 'admin', id: 'admin', sessionId: '', permissions: [] },
    { page: 1, pageSize: 20 },
  );
  expect(tx.homeworkSubmission.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ recordingRevokedAt: null }) }),
  );
  expect(tx.homeworkSubmission.count).toHaveBeenCalledWith({
    where: expect.objectContaining({ recordingRevokedAt: null }),
  });
});
