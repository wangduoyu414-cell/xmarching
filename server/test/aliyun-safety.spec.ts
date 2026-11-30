import { safetyRisk, AliyunSafety } from '../src/infra/aliyun-safety';
import { validateContentSafety } from '../src/config/content-safety';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';
import Client from '@alicloud/green20220302';
test('only an explicit no-risk verdict auto-passes', () => {
  expect(safetyRisk('none').verdict).toBe('PASS');
  expect(safetyRisk('high').verdict).toBe('BLOCK');
  for (const risk of ['low', 'medium', undefined, 'unknown'])
    expect(safetyRisk(risk).verdict).toBe('REVIEW');
});
test('real mode requires keys, domestic region and supported review services', () => {
  const values: Record<string, string> = {
      NODE_ENV: 'development',
      CONTENT_SAFETY_MODE: 'ALIYUN',
      SAFETY_ACCESS_KEY_ID: 'test',
      SAFETY_ACCESS_KEY_SECRET: 'test',
    },
    errors: string[] = [];
  validateContentSafety(values, errors);
  expect(errors).toEqual([]);
  expect(values.SAFETY_REGION).toBe('cn-shanghai');
  const bad: string[] = [];
  validateContentSafety(
    { ...values, SAFETY_REGION: 'ap-southeast-1', SAFETY_TEXT_SERVICE: 'text_aigc_detector' },
    bad,
  );
  expect(bad).toHaveLength(2);
  const production: Record<string, string> = { NODE_ENV: 'production' };
  validateContentSafety(production, []);
  expect(production.CONTENT_SAFETY_MODE).toBe('OFF');
});
test('the SDK request uses the saved task id for queries, with paid retries disabled', async () => {
  const env = {
    get: (key: string) =>
      ({
        CONTENT_SAFETY_MODE: 'ALIYUN',
        SAFETY_ACCESS_KEY_ID: 'test',
        SAFETY_ACCESS_KEY_SECRET: 'test',
      })[key] ?? '',
  } as unknown as Env;
  const service = new AliyunSafety(
    env,
    {} as Db,
    {} as Providers,
    { register: jest.fn() } as unknown as Jobs,
  );
  const client = (service as unknown as { client: Client }).client;
  const query = jest.spyOn(client, 'videoModerationResultWithOptions').mockResolvedValue({
    statusCode: 200,
    body: { code: 200, data: { riskLevel: 'none' } },
  } as never);
  expect(await service.request('VIDEO', 'videoDetection', { taskId: 'stored-task' }, true)).toEqual(
    { code: 200, data: { riskLevel: 'none' } },
  );
  expect(query.mock.calls[0][0].serviceParameters).toBe('{"taskId":"stored-task"}');
  expect(client._retryOptions.retryable).toBe(false);
});
