import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { Env } from './config/env';
import { Db } from './infra/prisma';
import { RedisStore } from './infra/redis';
import { Providers } from './infra/providers';
import { RateLimit, Idempotency, TaggedCache } from './common/redis-tools';
import { Audit, AuditInterceptor } from './common/audit';
import { SecurityGuard } from './common/security';
import { Sessions } from './domain/auth/sessions';
import { AdminAuth } from './domain/auth/admin-auth';
import { AdminManagement } from './domain/auth/admin-management';
import { AdminAuthController } from './api/admin/auth.controller';
import {
  AdminController,
  RolesController,
  AuditController,
} from './api/admin/management.controller';
import { SiteController, SiteService } from './api/public/site.controller';
import { UserSessionController } from './api/public/auth.controller';
import { Jobs } from './jobs/jobs';
@Module({
  controllers: [
    SiteController,
    AdminAuthController,
    AdminController,
    RolesController,
    AuditController,
    UserSessionController,
  ],
  providers: [
    Env,
    Db,
    RedisStore,
    Providers,
    RateLimit,
    Idempotency,
    TaggedCache,
    Audit,
    Sessions,
    AdminAuth,
    AdminManagement,
    SiteService,
    Jobs,
    { provide: APP_GUARD, useClass: SecurityGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
