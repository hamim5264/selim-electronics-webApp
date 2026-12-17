import { Body, Controller, Get, Headers, Inject, Module, Param, Put, Req } from "@nestjs/common";
import { versionFrom } from "../../common/validation/if-match.js";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ShopSettingsService } from "./shop-settings.service.js";
import { StoreCache } from "../storefront/store-cache.js";
import { ShopBrand } from "./shop-brand.js";

@Controller("t/:slug/settings")
export class ShopSettingsController {
  constructor(@Inject(ShopSettingsService) private readonly svc: ShopSettingsService, @Inject(ShopBrand) private readonly brand: ShopBrand, @Inject(StoreCache) private readonly cache: StoreCache) {}

  /** Everyone who works at the shop: receipts, tax and payment methods are on every screen. */
  @TenantRoute()
  @Get()
  all(@Req() req: TenantRequest) {
    return this.svc.all(whoIs(req));
  }

  /** Work rules (`hr`) belong to whoever keeps the attendance; everything else to whoever may change settings. */
  @TenantRoute({ write: true })
  @Put(":section")
  async save(@Req() req: TenantRequest, @Param("section") section: string, @Headers("if-match") ifMatch: string | undefined, @Body() body: unknown) {
    check({ permission: section === "hr" ? "hr.attendance.manage" : "settings.manage", ...(section === "hr" ? { feature: "hr.attendance" } : {}) }, req.tenantState!, req.permissions?.includes("*") ? "all" : (req.permissions ?? []));
    const saved = await this.svc.save(whoIs(req), section, versionFrom(ifMatch), body);
    if (section === "business") {
      await this.brand.keep(req.tenantState!.tenant.id);
      await this.cache.drop(req.tenantState!.tenant.slug); // its website shows the name, logo and icon
    }
    return saved;
  }
}

@Module({ controllers: [ShopSettingsController], providers: [ShopSettingsService, ShopBrand, StoreCache], exports: [ShopBrand] })
export class ShopSettingsModule {}
