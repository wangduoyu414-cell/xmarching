import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';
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
    }),
  });
}
@Injectable()
export class Db implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;
  constructor(env: Env) {
    this.client = createPrisma(env.get('DATABASE_URL'));
  }
  async onModuleInit() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.client.$connect();
  }
  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
