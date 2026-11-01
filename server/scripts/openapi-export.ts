import 'reflect-metadata';
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
// Documentation generation requires no running dependencies and starts no workers.
process.env.OPENAPI_EXPORT = 'true';
const local = {
  NODE_ENV: 'test',
  DATABASE_URL: 'mysql://docs:docs@127.0.0.1:3306/docs',
  REDIS_URL: 'redis://127.0.0.1:6379',
  MEILI_HOST: 'http://localhost:7700',
  MEILI_MASTER_KEY: randomBytes(32).toString('hex'),
  JWT_USER_SECRET: randomBytes(32).toString('hex'),
  JWT_ADMIN_SECRET: randomBytes(32).toString('hex'),
  PREVIEW_SECRET: randomBytes(32).toString('hex'),
  HASH_PEPPER: randomBytes(32).toString('hex'),
  ID_ENCRYPTION_KEYS: JSON.stringify({ '1': randomBytes(32).toString('base64') }),
  ID_ENCRYPTION_ACTIVE_KEY: '1',
  APP_BASE_URL: 'http://localhost:3001',
  WEB_ORIGIN: 'http://localhost:3001',
  ADMIN_ORIGIN: 'http://localhost:3002',
  REVALIDATE_URL: 'http://localhost:3001/api/revalidate',
  REVALIDATE_SECRET: randomBytes(32).toString('hex'),
  STORAGE_ENDPOINT: 'http://localhost:9000',
  STORAGE_REGION: 'us-east-1',
  STORAGE_ACCESS_KEY_ID: 'docs',
  STORAGE_ACCESS_KEY_SECRET: randomBytes(32).toString('hex'),
  STORAGE_PUBLIC_BUCKET: 'public',
  STORAGE_PRIVATE_BUCKET: 'private',
  CDN_BASE_URL: 'http://localhost:9000/public',
  SMTP_HOST: 'localhost',
  EMAIL_FROM: 'docs@example.test',
};
Object.assign(process.env, local);
async function run() {
  const { createApp, document } = await import('../src/bootstrap');
  const app = await createApp();
  try {
    const path = resolve(process.cwd(), '../contracts/openapi.json');
    await mkdir(resolve(path, '..'), { recursive: true });
    await writeFile(path, JSON.stringify(document(app), null, 2) + '\n');
    process.stdout.write(`Exported ${path}\n`);
  } finally {
    await app.close();
  }
}
run().catch((e) => {
  process.stderr.write(String(e) + '\n');
  process.exitCode = 1;
});
