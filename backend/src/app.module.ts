import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ContextModule } from "./common/context/context.module.js";
import { AllExceptionsFilter } from "./common/errors/exception.filter.js";
import { LoggingModule } from "./common/logging/logging.module.js";
import { ConfigModule } from "./config/config.module.js";
import { DbModule } from "./db/db.module.js";
import { AccessModule } from "./modules/access/access.module.js";
import { DocsModule } from "./modules/docs/docs.module.js";
import { ApplicationsModule } from "./modules/applications/applications.module.js";
import { PlatformAdminModule } from "./modules/platform-admin/platform-admin.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { PlatformAuthModule } from "./modules/platform-auth/platform-auth.module.js";
import { TenancyModule } from "./modules/tenancy/tenancy.module.js";
import { RedisModule } from "./redis/redis.module.js";

// Order matters: the request context (ContextModule) must be set up before logging reads it.
@Module({
  imports: [
    ConfigModule,
    ContextModule,
    LoggingModule,
    DbModule,
    RedisModule,
    AuthModule,
    TenancyModule,
    HealthModule,
    PlatformAuthModule,
    ApplicationsModule,
    PlatformAdminModule,
    AccessModule,
    DocsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
