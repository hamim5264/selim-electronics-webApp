import { Global, Module } from "@nestjs/common";
import { CatalogService } from "./catalog.service.js";
import { EntitlementsService } from "./entitlements.service.js";
import { TenancyController } from "./tenancy.controller.js";
import { SupportReader } from "./support-reader.js";
import { TenantGuard } from "./tenant.guard.js";

/** Shop resolution and entitlements, used by every shop module through @TenantRoute(). */
@Global()
@Module({
  controllers: [TenancyController],
  providers: [CatalogService, EntitlementsService, TenantGuard, SupportReader],
  exports: [CatalogService, EntitlementsService, TenantGuard],
})
export class TenancyModule {}
