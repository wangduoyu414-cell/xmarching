import { randomBytes } from 'node:crypto';
export function testEnv() {
  const secret = () => randomBytes(32).toString('hex');
  return {
    NODE_ENV: 'test',
    DATABASE_URL: 'mysql://test:test@127.0.0.1:3306/xmarching_test',
    REDIS_URL: 'redis://127.0.0.1:6379/15',
    MEILI_HOST: 'http://127.0.0.1:7700',
    MEILI_MASTER_KEY: secret(),
    JWT_USER_SECRET: secret(),
    JWT_ADMIN_SECRET: secret(),
    PREVIEW_SECRET: secret(),
    HASH_PEPPER: secret(),
    ID_ENCRYPTION_KEYS: JSON.stringify({ '1': randomBytes(32).toString('base64') }),
    ID_ENCRYPTION_ACTIVE_KEY: '1',
    APP_BASE_URL: 'http://localhost:3001',
    WEB_ORIGIN: 'http://localhost:3001',
    ADMIN_ORIGIN: 'http://localhost:3002',
    REVALIDATE_URL: 'http://localhost:3001/api/revalidate',
    REVALIDATE_SECRET: secret(),
    STORAGE_ENDPOINT: 'http://127.0.0.1:9000',
    STORAGE_REGION: 'us-east-1',
    STORAGE_ACCESS_KEY_ID: 'test',
    STORAGE_ACCESS_KEY_SECRET: secret(),
    STORAGE_PUBLIC_BUCKET: 'public',
    STORAGE_PRIVATE_BUCKET: 'private',
    CDN_BASE_URL: 'http://127.0.0.1:9000/public',
    SMTP_HOST: '127.0.0.1',
    EMAIL_FROM: 'test@example.test',
    LOG_LEVEL: 'silent',
  };
}
