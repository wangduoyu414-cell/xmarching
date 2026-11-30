import { Env } from '../src/config/env';
import { AliyunSafety } from '../src/infra/aliyun-safety';
import { CommunityProviders } from '../src/infra/community-providers';
import { communityAnchor } from '../src/domain/ecosystem/community-rules';
import { clinicRoomUsers } from '../src/domain/ecosystem/clinic-live';

test('clinic rooms keep a standalone audience and only invited expert staff', () => {
  const room = {
    scopeType: 'PLATFORM',
    scopeId: 'PLATFORM',
    hostUserId: 'expert',
    assistantIds: ['assistant'],
  };
  expect(clinicRoomUsers(['expert', 'assistant'], room)).toEqual(['expert', 'assistant']);
  expect(() => clinicRoomUsers(['expert'], room)).toThrow();
  expect(() =>
    clinicRoomUsers(['expert', 'assistant'], { ...room, scopeType: 'TEAM', scopeId: 'team' }),
  ).toThrow();
  expect(() => clinicRoomUsers(['expert', 'assistant'], { ...room, courseId: 'course' })).toThrow();
});

test('clinic draft adapter labels simulated feedback and keeps anchors within the submitted clip', async () => {
  const result = await new CommunityProviders(
    { get: () => 'MOCK' } as unknown as Env,
    {} as AliyunSafety,
  ).clinic.draft({
    requestId: 'test',
    workId: 'work',
    questions: 'private question',
    anchors: [{ startMs: 1000, endMs: 4000 }],
  });
  expect(result.provider).toBe('MOCK');
  expect(result.points.every((p) => p.body.includes('未分析真实视频'))).toBe(true);
  expect(JSON.stringify(result)).not.toContain('private question');
  for (const point of result.points)
    expect(() => communityAnchor(point.anchor, 4000)).not.toThrow();
  expect(() => communityAnchor({ startMs: 4001 }, 4000)).toThrow();
});
