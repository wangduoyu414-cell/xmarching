import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { Env } from '../config/env';
export function createPrisma(url: string) {
  const u = new URL(url);
  return new PrismaClient({
    adapter: new PrismaMariaDb({
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.slice(1),
      connectionLimit: 10,
      timezone: 'Z',
      connectTimeout: 5000,
      // Local MySQL loses its caching_sha2 fast-auth cache after Docker restarts.
      allowPublicKeyRetrieval:
        process.env.NODE_ENV !== 'production' &&
        ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname),
    }),
  });
}
@Injectable()
export class Db implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;
  constructor(env: Env) {
    this.client = createPrisma(env.get('DATABASE_URL'));
  }
  publicRead<T>(read: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.client.$transaction(read, { maxWait: 5000, timeout: 15000 });
  }
  async onModuleInit() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.client.$connect();
  }
  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
