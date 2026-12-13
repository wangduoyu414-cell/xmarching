import { Injectable } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { Env } from '../config/env';
import { RedisStore } from '../infra/redis';
import { BizException } from './errors/biz.exception';
import { sha256 } from './crypto';

export function canonical(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  );
}
@Injectable()
export class RateLimit {
  constructor(private readonly store: RedisStore) {}
  async submission(scope: string, identity: string) {
    await this.check(`submission:${scope}:${identity}:minute`, 5, 60000);
    await this.check(`submission:${scope}:${identity}:day`, 50, 86400000);
  }
  async check(
    key: string,
    limit: number,
    windowMs: number,
    code: 'RATE_LIMITED' | 'TOO_MANY_LOGIN_ATTEMPTS' = 'RATE_LIMITED',
  ) {
    const now = Date.now();
    const wait = Number(
      await this.store.client.eval(
        `local k=KEYS[1]; local now=tonumber(ARGV[1]); local window=tonumber(ARGV[2]); local limit=tonumber(ARGV[3]); redis.call('ZREMRANGEBYSCORE',k,'-inf',now-window); if redis.call('ZCARD',k)>=limit then local x=redis.call('ZRANGE',k,0,0,'WITHSCORES'); return math.ceil((tonumber(x[2])+window-now)/1000); end; redis.call('ZADD',k,now,ARGV[4]); redis.call('PEXPIRE',k,window); return 0;`,
        1,
        'limit:' + sha256(key),
        now,
        windowMs,
        limit,
        randomUUID(),
      ),
    );
    if (wait > 0) throw new BizException(code, 429, undefined, wait);
  }
}
@Injectable()
export class Idempotency {
  constructor(
    private readonly store: RedisStore,
    private readonly env: Env,
  ) {}
  async execute<T>(
    scope: string,
    key: string,
    body: unknown,
    fn: () => Promise<{ httpStatus: number; body: T }>,
  ): Promise<{ httpStatus: number; body: T }> {
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'Idempotency-Key', message: 'UUID v4 required' },
      ]);
    const redisKey = `idem:${scope}:${key}`;
    const requestHash = createHmac('sha256', this.env.get('HASH_PEPPER'))
      .update('idempotency:v1:')
      .update(canonical(body))
      .digest('hex');
    const owner = randomUUID();
    const entry = JSON.stringify({ requestHash, status: 'PROCESSING', owner });
    const result = await this.store.client.set(redisKey, entry, 'EX', 86400, 'NX');
    if (!result) {
      const old = JSON.parse((await this.store.client.get(redisKey)) ?? '{}') as {
        requestHash: string;
        status: string;
        httpStatus: number;
        body: T;
      };
      if (old.requestHash !== requestHash) throw new BizException('IDEMPOTENCY_CONFLICT');
      if (old.status !== 'DONE') throw new BizException('IDEMPOTENCY_IN_PROGRESS');
      return { httpStatus: old.httpStatus, body: old.body };
    }
    try {
      const response = await fn();
      await this.store.client.eval(
        `if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('SET',KEYS[1],ARGV[2],'EX',86400) end return 0`,
        1,
        redisKey,
        entry,
        JSON.stringify({ requestHash, status: 'DONE', ...response }),
      );
      return response;
    } catch (err) {
      await this.store.client.eval(
        `if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0`,
        1,
        redisKey,
        entry,
      );
      throw err;
    }
  }
}
@Injectable()
export class TaggedCache {
  constructor(
    private readonly store: RedisStore,
    private readonly env: Env,
  ) {}
  async remember<T>(
    path: string,
    query: unknown,
    lang: string,
    tags: string[],
    ttl: number,
    load: () => Promise<T>,
  ): Promise<T> {
    const revisions = tags.length ? await this.store.client.mget(tags.map((t) => 'tag:' + t)) : [];
    const key =
      'cache:' +
      sha256(canonical({ path, query, lang, tags, revisions, exchangeRates: this.env.fxEnabled }));
    const hit = await this.store.client.get(key);
    if (hit) return JSON.parse(hit) as T;
    const data = await load();
    await this.store.client.set(key, JSON.stringify(data), 'EX', ttl);
    return data;
  }
  async invalidate(tags: string[]) {
    const p = this.store.client.multi();
    for (const tag of tags) p.incr('tag:' + tag);
    await p.exec();
  }
}
