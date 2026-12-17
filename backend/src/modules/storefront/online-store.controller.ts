import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req, UseInterceptors } from "@nestjs/common";
import { DomainInput, DraftInput, GatewayInput, MenusInput, PublishInput, StorePageInput, StoreSettingsInput, ThemeDocInput } from "@devengine/contracts/online-store";
import type { StoreSettings, ThemeDoc } from "@devengine/core/storefront";
import { z } from "zod";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { PaymentsService } from "../payments/payments.service.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { DomainsService } from "./domains.service.js";
import { StoreCache } from "./store-cache.js";
import { OnlineStoreService } from "./online-store.service.js";

const VIEW = { feature: "storefront.basic", permission: "store.view" } as const;
const EDIT = { feature: "storefront.basic", permission: "store.edit", write: true } as const;
const PAY = { feature: "storefront.online_payment", permission: "store.edit", write: true } as const;
const DOMAIN = { feature: "storefront.custom_domain", permission: "store.edit", write: true } as const;
const PreviewInput = z.object({ doc: ThemeDocInput });

/** The shop's side of its website: look, pages, rules, payment gateway and domain. */
@UseInterceptors(StoreCache)
@Controller("t/:slug")
export class OnlineStoreController {
  constructor(
    @Inject(OnlineStoreService) private readonly svc: OnlineStoreService, @Inject(PaymentsService) private readonly payments: PaymentsService, @Inject(DomainsService) private readonly domains: DomainsService, @Inject(RateLimiter) private readonly limits: RateLimiter,
  ) {}

  @TenantRoute(VIEW)
  @Get("storefront")
  view(@Req() req: TenantRequest) {
    return this.svc.view(whoIs(req), req.tenantState!);
  }
  @TenantRoute(VIEW)
  @Get("storefront/stats")
  stats() {
    return this.svc.stats();
  }
  @TenantRoute(EDIT)
  @Put("storefront/settings")
  settings(@Req() req: TenantRequest, @Body(new ZodPipe(StoreSettingsInput)) body: StoreSettings) {
    return this.svc.saveSettings(whoIs(req), req.tenantState!, body);
  }
  @TenantRoute(EDIT)
  @Put("storefront/menus")
  menus(@Req() req: TenantRequest, @Body(new ZodPipe(MenusInput)) body: MenusInput) {
    return this.svc.saveMenus(whoIs(req), req.tenantState!, body);
  }

  // ── theme ─────────────────────────────────────────────────────────────────────────────
  @TenantRoute(EDIT)
  @Put("storefront/draft")
  draft(@Req() req: TenantRequest, @Body(new ZodPipe(DraftInput)) body: DraftInput) {
    return this.svc.saveDraft(whoIs(req), req.tenantState!, body);
  }
  /** Which products a draft's sections would show. Changes nothing. */
  @TenantRoute(VIEW)
  @Post("storefront/preview")
  @HttpCode(200)
  preview(@Req() req: TenantRequest, @Body(new ZodPipe(PreviewInput)) body: { doc: ThemeDoc }) {
    return this.svc.preview(whoIs(req), body.doc);
  }
  @TenantRoute(EDIT)
  @Post("storefront/publish")
  @HttpCode(200)
  publish(@Req() req: TenantRequest, @Body(new ZodPipe(PublishInput)) body: PublishInput) {
    return this.svc.publish(whoIs(req), req.tenantState!, body.note);
  }
  @TenantRoute(EDIT)
  @Post("storefront/unpublish")
  @HttpCode(200)
  unpublish(@Req() req: TenantRequest) {
    return this.svc.unpublish(whoIs(req), req.tenantState!);
  }
  @TenantRoute(EDIT)
  @Post("storefront/versions/:id/restore")
  @HttpCode(200)
  restore(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.restore(whoIs(req), req.tenantState!, id);
  }

  // ── pages ─────────────────────────────────────────────────────────────────────────────
  @TenantRoute(EDIT)
  @Put("store-pages/:id")
  page(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(StorePageInput)) body: StorePageInput) {
    return this.svc.savePage(whoIs(req), req.tenantState!, id, body);
  }
  @TenantRoute(EDIT)
  @Delete("store-pages/:id")
  removePage(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removePage(whoIs(req), req.tenantState!, id);
  }

  // ── payment gateway: the password goes in and never comes out ─────────────────────────
  @TenantRoute({ ...PAY, money: true })
  @Put("storefront/gateway")
  async connect(@Req() req: TenantRequest, @Body(new ZodPipe(GatewayInput)) body: GatewayInput) {
    const who = whoIs(req);
    await this.limits.hit(`gateway:${who.tenantId}`, 10, 600);
    return this.payments.connect(who, body);
  }
  @TenantRoute({ permission: "store.edit", write: true, money: true })
  @Delete("storefront/gateway")
  @HttpCode(204)
  disconnect(@Req() req: TenantRequest): Promise<void> {
    return this.payments.disconnect(whoIs(req));
  }

  // ── the shop's own domain ─────────────────────────────────────────────────────────────
  @TenantRoute(DOMAIN)
  @Post("domains")
  addDomain(@Req() req: TenantRequest, @Body(new ZodPipe(DomainInput)) body: DomainInput) {
    return this.domains.add(whoIs(req), body.hostname);
  }
  @TenantRoute(DOMAIN)
  @Post("domains/check")
  @HttpCode(200)
  async checkDomain(@Req() req: TenantRequest) {
    const { tenant } = req.tenantState!;
    await this.limits.hit(`domain:${tenant.id}`, 20, 600);
    return this.domains.check(tenant.id, tenant.slug);
  }
  @TenantRoute({ permission: "store.edit", write: true })
  @Delete("domains")
  @HttpCode(204)
  removeDomain(@Req() req: TenantRequest): Promise<void> {
    return this.domains.remove(whoIs(req));
  }
}
