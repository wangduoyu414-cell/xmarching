import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { Env } from '../config/env';
@Injectable()
export class RedisStore implements OnModuleDestroy {
  readonly client: Redis;
  constructor(env: Env) {
    this.client = new Redis(env.get('REDIS_URL'), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      retryStrategy: () => null,
    });
    this.client.on('error', () => {});
  }
  async onModuleDestroy() {
    this.client.disconnect();
  }
}
