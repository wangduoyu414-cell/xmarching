import Redis from 'ioredis';
import { sha256 } from '../src/common/crypto';

// Supertest gives every suite the same loopback IP. Isolate independent files
// while retaining the real HTTP quota, verification limits and sessions within each suite.
beforeAll(async () => {
  const url = process.env.TEST_REDIS_URL;
  if (!url || process.env.NODE_ENV !== 'test' || process.env.REDIS_URL !== url)
    throw new Error('Run integration tests via scripts/e2e.cjs with a dedicated Redis URL.');
  const target = new URL(url);
  if (!['localhost', '127.0.0.1', 'redis'].includes(target.hostname) || target.pathname !== '/15')
    throw new Error('Loopback quota fixtures require the dedicated Redis database 15.');
  const redis = new Redis(url, {
    db: 15,
    lazyConnect: true,
    connectTimeout: 3000,
    retryStrategy: () => null,
  });
  try {
    await redis.connect();
    const keys = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].map(
      (ip) => 'limit:' + sha256('public:' + ip),
    );
    await redis.del(...keys);
  } finally {
    redis.disconnect();
  }
});
