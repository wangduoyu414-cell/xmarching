const { spawnSync } = require('node:child_process');
require('dotenv').config({ quiet: true });
const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !['localhost', '127.0.0.1', 'mysql'].includes(new URL(url).hostname) ||
  !/^xmarching_test(?:_[a-z0-9]+)?$/.test(new URL(url).pathname.slice(1))
) {
  console.error(
    'TEST_DATABASE_URL must target a dedicated xmarching_test database. No migrations were applied.',
  );
  process.exit(2);
}
if (
  !process.env.TEST_REDIS_URL ||
  !['localhost', '127.0.0.1', 'redis'].includes(new URL(process.env.TEST_REDIS_URL).hostname) ||
  !/\/15$/.test(new URL(process.env.TEST_REDIS_URL).pathname)
) {
  console.error('TEST_REDIS_URL must select the dedicated Redis database 15.');
  process.exit(2);
}
// Workflow tests use explicit mocks. Live adapters have separate protocol and opt-in live probes.
const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: url,
  REDIS_URL: process.env.TEST_REDIS_URL,
  SMS_PROVIDER: 'MOCK',
  CAPTCHA_PROVIDER: 'MOCK',
  FX_ENABLED: 'true', // Exercise the opt-in FX suite alongside the default CNY-only cases.
  FX_PROVIDER: 'MOCK',
  TRANSLATE_PROVIDER: 'MOCK',
  VOD_PROVIDER: 'MOCK',
  OAUTH_MODE: 'MOCK',
  COMPANION_MODE: 'MOCK',
  CONTENT_PACK_AI_MODE: 'MOCK',
  CONTENT_SAFETY_MODE: 'MOCK',
  RTC_PROVIDER: 'MOCK',
};
for (const key of Object.keys(env))
  if (key.startsWith('WX_PAY_') || key.startsWith('ALIPAY_')) delete env[key];
env.PAYMENT_MODE = 'MOCK';
env.SEED_DEMO = 'false';
env.SEED_PUBLIC_CONTENT = 'false';
env.OPS_DIGEST_MODE = 'MOCK';
env.TRTC_RECORDING_MODE = 'OFF';
env.IM_PROVIDER = 'MOCK';
env.WECOM_CS_MODE = 'OFF';
env.WECHAT_NOTIFY_MODE = 'OFF';
env.CLINIC_AI_MODE = 'MOCK';
env.WX_PLATFORM_MODE = 'OFF';
env.ALIPAY_PLATFORM_MODE = 'OFF';
delete env.OPS_DIGEST_WECOM_WEBHOOK;
env.ALIPAY_ENV = 'OFF';
require('node:fs').mkdirSync('.local/full-plan', { recursive: true });
const prisma = require('node:path').resolve(
  'node_modules/prisma',
  require('prisma/package.json').bin.prisma,
);
for (const args of [
  [prisma, 'migrate', 'deploy'],
  [
    prisma,
    'migrate',
    'diff',
    '--from-config-datasource',
    '--to-schema',
    'prisma/schema.prisma',
    '--exit-code',
  ],
  // These tables are read by the first HTTP request. Individual suites must not
  // depend on a previous suite having installed the foundation seed.
  ['--import', 'tsx', 'prisma/seed/index.ts'],
  [
    '--experimental-vm-modules',
    'node_modules/jest/bin/jest.js',
    // All suites share a database. Keep one worker, recycling its TypeScript
    // and Nest metadata between files before a full run exhausts the heap.
    ...(process.argv.includes('--runInBand') || process.argv.includes('-i')
      ? []
      : ['--maxWorkers=1', '--workerIdleMemoryLimit=2600MB']),
    '--config',
    'jest.e2e.config.cjs',
    ...process.argv.slice(2),
  ],
]) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
