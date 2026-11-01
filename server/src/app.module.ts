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
import { Settings } from './domain/site/settings';
import { Notifications } from './domain/notifications/notifications';
import { Verification } from './domain/auth/verification';
import { Consents } from './domain/auth/consents';
import { UserAuth } from './domain/auth/user-auth';
import { AccountDeletion } from './domain/auth/account-deletion';
import { MeController } from './api/public/me.controller';
import { Files } from './domain/files/files';
import { UserFilesController } from './api/public/files.controller';
import { AdminFilesController } from './api/admin/files.controller';
import { Jobs } from './jobs/jobs';
import { MembershipLevels } from './domain/memberships/levels';
import { AdminMembershipLevelsController } from './api/admin/membership-levels.controller';
import { Memberships } from './domain/memberships/memberships';
import { MembershipsController } from './api/public/memberships.controller';
import { AdminMembershipsController } from './api/admin/memberships.controller';
@Module({
  controllers: [
    SiteController,
    AdminAuthController,
    AdminController,
    RolesController,
    AuditController,
    UserSessionController,
    MeController,
    MembershipsController,
    AdminMembershipLevelsController,
    AdminMembershipsController,
    UserFilesController,
    AdminFilesController,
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
    Settings,
    Notifications,
    Verification,
    Consents,
    UserAuth,
    AccountDeletion,
    Files,
    Memberships,
    MembershipLevels,
    { provide: APP_GUARD, useClass: SecurityGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
