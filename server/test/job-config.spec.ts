import { validateEnv } from '../src/config/env';
import { testEnv } from './env';

test('background jobs reserve capacity for interactive requests by default', () => {
  expect(validateEnv(testEnv()).JOB_CONCURRENCY).toBe('2');
});

test.each(['1', '2', '3', '4'])('accepts a per-process job limit of %s', (value) => {
  expect(validateEnv({ ...testEnv(), JOB_CONCURRENCY: value }).JOB_CONCURRENCY).toBe(value);
});

test.each(['0', '-1', '5', '1.5', '2s', ''])('rejects an invalid job limit %j', (value) => {
  expect(() => validateEnv({ ...testEnv(), JOB_CONCURRENCY: value })).toThrow('JOB_CONCURRENCY');
});
