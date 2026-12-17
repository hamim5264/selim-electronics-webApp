import { Global, Module } from "@nestjs/common";
import { AuthDb } from "./auth-db.js";
import { DatabaseDays } from "./database-days.js";
import { DataDb } from "./data-db.js";
import { DbHealth } from "./db-health.js";
import { PlatformDb } from "./platform-db.js";
import { PrismaService } from "./prisma.service.js";
import { TenantDb } from "./tenant-db.js";
import { BrandName } from "./brand-name.js";

// PrismaService is deliberately not exported: only the scoped wrappers and DbHealth are.
@Global()
@Module({
  providers: [PrismaService, TenantDb, PlatformDb, AuthDb, DbHealth, DataDb, DatabaseDays, BrandName],
  exports: [TenantDb, PlatformDb, AuthDb, DbHealth, DataDb, DatabaseDays],
})
export class DbModule {}
