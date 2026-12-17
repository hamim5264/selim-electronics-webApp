import { Global, Module } from "@nestjs/common";
import { CatalogService } from "./catalog.service.js";
import { EngageReader } from "./engage-reader.js";
import { EntitlementsService } from "./entitlements.service.js";
import { TenancyController } from "./tenancy.controller.js";
import { People } from "./people.js";
import { ShopLookup } from "./shop-lookup.js";
import { StoreReader } from "./store-reader.js";
import { SupportReader } from "./support-reader.js";
import { TenantGuard } from "./tenant.guard.js";

/** Shop resolution and entitlements, used by every shop module through @TenantRoute(). */
@Global()
@Module({
  controllers: [TenancyController],
  providers: [CatalogService, EntitlementsService, TenantGuard, SupportReader, EngageReader, StoreReader, People, ShopLookup],
  exports: [CatalogService, EntitlementsService, TenantGuard, People, ShopLookup],
})
export class TenancyModule {}
