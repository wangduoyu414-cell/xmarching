import type { Env } from '../src/config/env';
import type { Db } from '../src/infra/prisma';
import type { Providers } from '../src/infra/providers';
import { permissionsForRoles } from '../src/domain/auth/permissions';
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  nextTaskStatus,
  defaultOpsDue,
  validateAutomation,
  AUTOMATION_RULES,
} from '../src/domain/ecosystem/operations';
import {
  inQuietHours,
  minuteOfDay,
  shanghaiClock,
  OpsDigestAdapter,
} from '../src/domain/ecosystem/ops-digests';
import { OpsDigestPreferenceDto, OpsTaskBatchDto } from '../src/domain/ecosystem/operations.dto';

test('task state machine prevents silent repeated decisions', () => {
  expect(nextTaskStatus('OPEN', 'DONE')).toBe('DONE');
  expect(nextTaskStatus('OPEN', 'ASSIGN')).toBe('OPEN');
  expect(nextTaskStatus('DISMISSED', 'REOPEN')).toBe('OPEN');
  for (const [state, action] of [
    ['DONE', 'DONE'],
    ['DONE', 'ASSIGN'],
    ['OPEN', 'REOPEN'],
    ['bad', 'DONE'],
  ] as const)
    expect(() => nextTaskStatus(state, action)).toThrow();
});
test('automation parameters preserve the policy source of truth and bound SLA hours', () => {
  for (const rule of AUTOMATION_RULES) expect(validateAutomation(rule.key, rule.params)).toBe(rule);
  expect(() =>
    validateAutomation('claim.autoApprove', [{ key: 'always', value: 'true' }]),
  ).toThrow();
  expect(() => validateAutomation('constructor', [])).toThrow();
  const sla = AUTOMATION_RULES.find((r) => r.key === 'ops.sla')!;
  expect(() =>
    validateAutomation(
      sla.key,
      sla.params.map((p, i) => ({ ...p, value: i === 0 ? '0' : p.value })),
    ),
  ).toThrow();
  expect(() => validateAutomation(sla.key, [...sla.params.slice(1), sla.params[1]])).toThrow();
});
test('Beijing scheduling and quiet hours use exact inclusive/exclusive boundaries', () => {
  expect(shanghaiClock(new Date('2026-11-28T00:00:00Z'))).toEqual({
    day: '2026-11-28',
    minute: 480,
  });
  expect(shanghaiClock(new Date('2026-11-27T16:00:00Z'))).toEqual({ day: '2026-11-28', minute: 0 });
  expect(inQuietHours(480, '22:00', '08:00')).toBe(false);
  expect(inQuietHours(479, '22:00', '08:00')).toBe(true);
  expect(inQuietHours(1320, '22:00', '08:00')).toBe(true);
  expect(inQuietHours(600, '10:00', '12:00')).toBe(true);
  expect(inQuietHours(0, '00:00', '00:00')).toBe(false);
  for (const time of ['24:00', '08:60', '8:00']) expect(() => minuteOfDay(time)).toThrow();
});
test('bulk and notification input reject missing fields and invalid clocks', async () => {
  expect(
    await validate(
      plainToInstance(OpsTaskBatchDto, {
        tasks: [],
        command: { action: 'DONE', reason: 'x', version: 1 },
      }),
    ),
  ).not.toHaveLength(0);
  expect(
    await validate(
      plainToInstance(OpsDigestPreferenceDto, {
        subscribed: true,
        quietStart: '25:00',
        quietEnd: '08:00',
        version: 0,
      }),
    ),
  ).not.toHaveLength(0);
});
test('default digest transport is deterministic simulation with no external delivery', async () => {
  const provider = new OpsDigestAdapter(
    { get: () => 'MOCK' } as unknown as Env,
    {} as Db,
    {} as Providers,
  );
  const input = {
    idempotencyKey: 'fixture',
    channel: 'EMAIL' as const,
    recipientAdminId: 'fixture',
    day: '2026-11-28',
    summary: { open: 1, overdue: 0, sources: [] },
  };
  expect(await provider.send(input)).toEqual(await provider.send(input));
  expect(await provider.send(input)).toMatchObject({ provider: 'MOCK', simulated: true });
});

test('stored super admin roles receive newly added permissions without reseeding', () => {
  expect(permissionsForRoles([{ code: 'SUPER_ADMIN', permissions: [] }])).toContain(
    'ecosystem_operations:write',
  );
  expect(
    permissionsForRoles([{ code: 'READER', permissions: ['ecosystem_operations:read'] }]),
  ).toEqual(['ecosystem_operations:read']);
});

test('default SLA follows source deadlines and system tasks end on the Beijing business day', () => {
  expect(defaultOpsDue('SYSTEM', new Date('2026-11-28T14:00:00Z')).toISOString()).toBe(
    '2026-11-28T15:59:59.999Z',
  );
  expect(defaultOpsDue('SCHOOL', new Date('2026-11-28T00:00:00Z')).toISOString()).toBe(
    '2026-12-01T00:00:00.000Z',
  );
});
