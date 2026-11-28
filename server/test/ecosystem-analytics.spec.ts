import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { activityContext, currentMemberWhere } from '../src/domain/ecosystem/activity-facts';
import { clientActivityContext } from '../src/domain/ecosystem/activity';
import {
  beijingDay,
  dayStart,
  fallbackSeasonYear,
  percent,
  yesterday,
  EcosystemMetrics,
} from '../src/domain/ecosystem/metrics';
import { ActivityEventInputDto } from '../src/domain/ecosystem/operations.dto';
import { playbackState } from '../src/domain/courses/playback-state';
import { Db } from '../src/infra/prisma';
import { Jobs } from '../src/jobs/jobs';
import { Audit } from '../src/common/audit';
import { ulid } from 'ulid';

test('Beijing business days and seasons cross midnight and December explicitly', () => {
  expect(beijingDay(new Date('2026-11-30T16:00:00Z'))).toBe('2026-12-01');
  expect(yesterday(new Date('2026-11-30T16:00:00Z'))).toBe('2026-11-30');
  expect(dayStart('2024-02-29').toISOString()).toBe('2024-02-28T16:00:00.000Z');
  for (const bad of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-1-1', 'text'])
    expect(() => dayStart(bad)).toThrow();
  expect(fallbackSeasonYear('2026-11-30')).toBe(2026);
  expect(fallbackSeasonYear('2026-12-01')).toBe(2027);
  expect(percent(2, 3)).toBe(66.67);
  expect(percent(0, 0)).toBe(0);
});
test('event context is typed and cannot carry arbitrary personal fields or text', () => {
  expect(activityContext({ surface: 'LEARN', entry: 'COURSE' })).toEqual({
    surface: 'LEARN',
    entry: 'COURSE',
  });
  for (const invalid of [
    { phone: 'private' },
    { surface: 'https://example.test' },
    { entry: 'WEB' },
    { primary: 'true' },
    { persona: 'unknown' },
    { courseId: 'not-id' },
    { seasonYear: 1900 },
  ])
    expect(() => activityContext(invalid as never)).toThrow();
  expect(() =>
    clientActivityContext([
      { key: 'entry', value: 'COURSE' },
      { key: 'entry', value: 'DIRECT' },
    ]),
  ).toThrow();
  expect(() => clientActivityContext([{ key: 'email', value: 'private' }] as never)).toThrow();
});
test('public event DTO requires a target, rejects forged business facts and unknown identity fields', async () => {
  const valid = {
    type: 'notification_clicked',
    targetType: 'NOTIFICATION',
    targetId: ulid(),
    context: [{ key: 'surface', value: 'WEB' }],
  };
  const check = (v: object) =>
    validate(plainToInstance(ActivityEventInputDto, v), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  expect(await check(valid)).toHaveLength(0);
  for (const bad of [
    { ...valid, type: 'claim_approved' },
    { ...valid, targetId: undefined },
    { ...valid, anonymousId: 'x' },
    { ...valid, userId: ulid() },
    { ...valid, context: null },
    { ...valid, teamId: null },
    { ...valid, context: [{ key: 'email', value: 'x' }] },
  ])
    expect(await check(bad)).not.toHaveLength(0);
});
test('playback state is bound to a lesson; old or corrupt values do not authorize progress', () => {
  const input = { token: ulid(), lessonId: ulid(), issuedAt: new Date().toISOString() };
  expect(playbackState(JSON.stringify(input))).toEqual(input);
  for (const raw of [
    null,
    'old-token',
    '{}',
    'null',
    JSON.stringify({ ...input, lessonId: 'x' }),
    JSON.stringify({ ...input, issuedAt: 'bad' }),
  ])
    expect(playbackState(raw)).toBeNull();
});
test('membership attribution checks confirmation, effective years and creation cutoff', () => {
  const at = new Date('2026-12-31T16:00:00Z');
  expect(currentMemberWhere('u', at)).toMatchObject({
    userId: 'u',
    status: 'CONFIRMED',
    graduatedAt: null,
    createdAt: { lte: at },
    AND: [
      { OR: [{ fromYear: null }, { fromYear: { lte: 2027 } }] },
      { OR: [{ toYear: null }, { toYear: { gte: 2027 } }] },
    ],
  });
});
test('the daily scheduler uses Beijing midnight plus 15 minutes and skips a disabled feature', async () => {
  let handler: (() => Promise<unknown>) | undefined;
  const jobs = {
    register: (_name: string, h: () => Promise<unknown>) => {
      handler = h;
    },
    schedule: jest.fn().mockResolvedValue(undefined),
  };
  const db = {
    client: { featureFlag: { findUnique: jest.fn().mockResolvedValue({ enabled: false }) } },
  };
  const service = new EcosystemMetrics(db as unknown as Db, jobs as unknown as Jobs, {} as Audit);
  await service.onApplicationBootstrap();
  expect(jobs.schedule).toHaveBeenCalledWith('analytics.daily', '15 0 * * *');
  expect(await handler!()).toEqual({ skipped: 'FEATURE_DISABLED' });
});
