import 'reflect-metadata';
import { POLICY_CATALOG } from '../src/domain/ecosystem/policy.catalog';
import {
  mergePolicy,
  quietWindows,
  resolvePolicySources,
  validatePolicy,
} from '../src/domain/ecosystem/policy-rules';
import { policyMinor } from '../src/domain/ecosystem/policies';
import { PolicyValueDto } from '../src/domain/ecosystem/shared.dto';

const definition = (key: string) => POLICY_CATALOG.find((d) => d.key === key)!;
const object = (values: Record<string, string | boolean | number>): PolicyValueDto => ({
  kind: 'OBJECT',
  fields: Object.entries(values).map(([key, value]) => ({ key, value: String(value) })),
});
const range = (start: string, end: string): PolicyValueDto => ({
  kind: 'TIME_RANGE',
  start,
  end,
  timezone: 'Asia/Shanghai',
});

test('all 53 catalog defaults pass their own field constraints, and malformed values fail', () => {
  expect(POLICY_CATALOG).toHaveLength(53);
  for (const def of POLICY_CATALOG) {
    expect(() => validatePolicy(def, def.minor)).not.toThrow();
    expect(() => validatePolicy(def, def.adult)).not.toThrow();
  }
  expect(() =>
    validatePolicy(definition('chat.dm.student'), { kind: 'ENUM', choice: 'EVERYONE' }),
  ).toThrow();
  expect(() =>
    validatePolicy(definition('purchase.maxPrepaidMonths'), { kind: 'NUMBER', number: 12 }),
  ).toThrow();
  expect(() => validatePolicy(definition('chat.media'), object({ image: true }))).toThrow();
  expect(() =>
    validatePolicy(
      definition('ai.drafts'),
      object({ news: true, cards: true, grading: true, weeklyReport: true, humanApproval: false }),
    ),
  ).toThrow();
  expect(() =>
    validatePolicy(definition('notify.quietHours'), {
      ...range('22:00', '07:00'),
      timezone: 'UTC',
    }),
  ).toThrow();
});

test('permission booleans AND while protection booleans OR; visibility and retention take the strictest field', () => {
  const confidential = definition('channel.confidential');
  expect(
    mergePolicy(
      confidential,
      confidential.minor,
      object({ download: true, forward: true, screenshotNotice: false, watermark: false }),
    ),
  ).toEqual(confidential.minor);
  const video = definition('homework.video');
  expect(
    mergePolicy(video, video.minor, object({ enabled: false, retentionDays: 30, viewers: 'TEAM' })),
  ).toEqual(object({ enabled: false, retentionDays: 30, viewers: 'TEAM_TEACHERS' }));
});

test('quiet hours union handles midnight, disjoint windows, full days and disabled intervals', () => {
  expect(
    quietWindows([range('22:00', '07:00'), range('06:00', '08:00'), range('12:00', '13:00')]),
  ).toEqual([
    { startMinute: 0, endMinute: 480 },
    { startMinute: 720, endMinute: 780 },
    { startMinute: 1320, endMinute: 1440 },
  ]);
  expect(quietWindows([range('00:00', '00:00')])).toEqual([]);
  expect(quietWindows([range('00:00', '12:00'), range('12:00', '00:00')])).toEqual([
    { startMinute: 0, endMinute: 1440 },
  ]);
  const combined = mergePolicy(
    definition('notify.quietHours'),
    range('22:00', '07:00'),
    range('12:00', '13:00'),
  );
  expect(quietWindows([combined, range('13:00', '14:00')])).toHaveLength(3);
});

test('unknown age stays protected and locked minor policy cannot be broadened by platform settings', () => {
  expect(policyMinor({ isMinor: false, birthDate: null })).toBe(true);
  expect(policyMinor({ isMinor: true, birthDate: new Date('1990-01-01') })).toBe(true);
  expect(
    policyMinor(
      { isMinor: false, birthDate: new Date('2010-11-28') },
      new Date('2028-11-27T16:00:00Z'),
    ),
  ).toBe(false);
  const def = definition('org.contactIndividuals');
  const sources = [
    {
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
      value: { kind: 'ENUM' as const, choice: 'PARTIES_ONLY' },
      locked: false,
    },
  ];
  expect(resolvePolicySources(def, true, sources).choice).toBe('OFF');
  expect(resolvePolicySources(def, false, sources).choice).toBe('PARTIES_ONLY');
});

test('an explicit root setting can replace a default-off value, but a locked permissive branch never masks another restrictive branch', () => {
  expect(
    resolvePolicySources(definition('live.replayDownload'), false, [
      { scopeType: 'LIVE', scopeId: 'live', value: { kind: 'BOOL', boolean: true }, locked: false },
    ]).boolean,
  ).toBe(true);
  expect(
    resolvePolicySources(definition('chat.group.create'), true, [
      {
        scopeType: 'SCHOOL',
        scopeId: 'a',
        value: { kind: 'ENUM', choice: 'ON' },
        locked: true,
        applied: true,
      },
      {
        scopeType: 'SCHOOL',
        scopeId: 'b',
        value: { kind: 'ENUM', choice: 'OFF' },
        locked: false,
        applied: true,
      },
    ]).choice,
  ).toBe('OFF');
});
