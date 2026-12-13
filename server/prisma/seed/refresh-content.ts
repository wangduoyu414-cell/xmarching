import { Queue } from 'bullmq';
import { RedisStore } from '../../src/infra/redis';
import { TaggedCache } from '../../src/common/redis-tools';
import { Env } from '../../src/config/env';

export async function refreshSeedContent(env: Env, tags: string[], searchJobId: string) {
  const redis = new RedisStore(env),
    queue = new Queue('xmarching', { connection: redis.client });
  try {
    await new TaggedCache(redis, env).invalidate(tags);
    if (env.get('NODE_ENV') !== 'test')
      await queue.add(
        'revalidate.web',
        { tags },
        {
          attempts: 4,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    await queue.add(
      'search.rebuild',
      {},
      {
        jobId: searchJobId,
        attempts: 4,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  } finally {
    await queue.close();
    await redis.onModuleDestroy();
  }
}
