import { Module } from "@nestjs/common";
import { BillingServicesModule } from "../billing/billing.module.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { CouriersAdminController } from "./couriers-admin.controller.js";
import { CouriersAdminService } from "./couriers-admin.service.js";
import { DesignsController, DesignsService } from "./designs.controller.js";
import { EngageController } from "./engage.controller.js";
import { EngageService } from "./engage.service.js";
import { PlatformAccessController } from "./platform-access.controller.js";
import { PlatformAccessService } from "./platform-access.service.js";
import { PlatformAdminController } from "./platform-admin.controller.js";
import { PlatformAdminService } from "./platform-admin.service.js";
import { AuditLogService } from "./audit-log.service.js";
import { ShopCareController } from "./shop-care.controller.js";
import { ShopCareService } from "./shop-care.service.js";
import { SystemService } from "./system.service.js";
import { SiteController } from "./site.controller.js";

/** Super Admin on real data: catalogue, shops, audit, support sessions, settings, team, flags, announcements and tickets. */
@Module({
  imports: [BillingServicesModule, CouriersModule],
  controllers: [PlatformAdminController, PlatformAccessController, EngageController, CouriersAdminController, DesignsController, SiteController, ShopCareController],
  providers: [CouriersAdminService, DesignsService, PlatformAdminService, PlatformAccessService, EngageService, ShopCareService, AuditLogService, SystemService],
})
export class PlatformAdminModule {}
