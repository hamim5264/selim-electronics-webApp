import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseInterceptors } from "@nestjs/common";
import { CampaignActInput, CampaignDraft, CampaignInput, CampaignQuery, OfferStopInput } from "@devengine/contracts/campaigns";
import { DraftQuery, DraftUpdateInput, GROWTH_INPUT, GrowthSaveInput, WalletPaymentQuery, WalletRefuseInput, WhatsappConnectInput, WhatsappTemplatesInput, WhatsappTestInput, type GrowthPart } from "@devengine/contracts/growth";
import type { Request, Response } from "express";
import { Public } from "../../common/auth/public.decorator.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { StoreCache } from "../storefront/store-cache.js";
import { TenantRoute, check, type Requirement, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { CampaignsService } from "./campaigns.service.js";
import { DraftsService } from "./drafts.service.js";
import { GrowthServicesModule } from "./growth-services.module.js";
import { GrowthService } from "./growth.service.js";
import { TrackingService } from "./tracking.service.js";
import { WalletService } from "./wallet.service.js";
import { WhatsappService } from "./whatsapp.service.js";

/** Who may change which part: each belongs to a plan feature of its own. */
const NEED: Record<GrowthPart, Requirement> = {
  orders: { feature: "orders.status_sms", permission: "settings.manage" }, unfinished: { feature: "orders.incomplete", permission: "orders.edit" }, tracking: { feature: "storefront.server_tracking", permission: "store.edit" },
  wallet: { feature: "storefront.basic", permission: "store.edit" }, reviews: { feature: "storefront.basic", permission: "store.edit" }, channels: { feature: "messages.whatsapp_api", permission: "settings.manage" },
};
const WA = { feature: "messages.whatsapp_api", permission: "settings.manage", write: true } as const;
const DRAFTS = { feature: "orders.incomplete", permission: "orders.view" } as const;
const MONEY = { feature: "orders.inbox", permission: "orders.edit", write: true, money: true } as const;
const OFFERS = { feature: "promo.sms_campaigns", permission: "promotions.create", write: true } as const;
const slugOf = (req: TenantRequest) => req.tenantState!.tenant.slug;

@UseInterceptors(StoreCache)
@Controller("t/:slug/growth")
export class GrowthController {
  constructor(@Inject(GrowthService) private readonly svc: GrowthService, @Inject(WhatsappService) private readonly whatsapp: WhatsappService, @Inject(TrackingService) private readonly tracking: TrackingService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  /** Reading needs no plan feature: the pages say themselves what the plan doesn't have. Keys are never in it. */
  @TenantRoute()
  @Get()
  view(@Req() req: TenantRequest) {
    const who = whoIs(req);
    if (!["settings.view", "settings.manage", "store.view", "orders.view"].some(who.can)) throw new AppError("forbidden", "Your role can't see this.");
    return this.svc.view(who, slugOf(req));
  }
  @TenantRoute({ feature: "storefront.server_tracking", permission: "store.view" })
  @Get("tracking-events")
  log() {
    return this.tracking.log();
  }

  @TenantRoute(WA)
  @Put("whatsapp")
  async connect(@Req() req: TenantRequest, @Body(new ZodPipe(WhatsappConnectInput)) body: WhatsappConnectInput) {
    const who = whoIs(req);
    await this.limits.hit(`whatsapp:${who.tenantId}`, 20, 600);
    return this.svc.connect(who, slugOf(req), body);
  }
  /** Allowed after a downgrade too: a shop must be able to take its keys back. */
  @TenantRoute({ permission: "settings.manage" })
  @Delete("whatsapp")
  disconnect(@Req() req: TenantRequest) {
    return this.svc.disconnect(whoIs(req), slugOf(req));
  }
  @TenantRoute(WA)
  @Put("whatsapp/templates")
  templates(@Req() req: TenantRequest, @Body(new ZodPipe(WhatsappTemplatesInput)) body: WhatsappTemplatesInput) {
    return this.svc.templates(whoIs(req), slugOf(req), body);
  }
  @TenantRoute(WA)
  @Post("whatsapp/verify-token")
  @HttpCode(200)
  verifyToken(@Req() req: TenantRequest) {
    return this.svc.newVerifyToken(whoIs(req), slugOf(req));
  }
  @TenantRoute(WA)
  @Post("whatsapp/test")
  @HttpCode(200)
  async test(@Req() req: TenantRequest, @Body(new ZodPipe(WhatsappTestInput)) body: WhatsappTestInput) {
    const who = whoIs(req);
    await this.limits.hit(`whatsapp-test:${who.tenantId}`, 10, 600);
    return this.whatsapp.test(who, body);
  }

  @TenantRoute({ write: true })
  @Put(":part")
  save(@Req() req: TenantRequest, @Param("part") part: string, @Body(new ZodPipe(GrowthSaveInput)) body: GrowthSaveInput) {
    if (!Object.hasOwn(GROWTH_INPUT, part)) throw new AppError("not_found", "Settings not found.");
    const key = part as GrowthPart;
    check({ ...NEED[key], write: true }, req.tenantState!, req.permissions?.includes("*") ? "all" : (req.permissions ?? []));
    return this.svc.save(whoIs(req), slugOf(req), key, body.seen, new ZodPipe(GROWTH_INPUT[key]).transform(body.value) as never);
  }
}

@Controller("t/:slug")
export class GrowthListsController {
  constructor(@Inject(DraftsService) private readonly drafts: DraftsService, @Inject(WalletService) private readonly wallets: WalletService, @Inject(CampaignsService) private readonly campaigns: CampaignsService) {}

  // ── unfinished orders ──
  @TenantRoute(DRAFTS)
  @Get("unfinished")
  unfinished(@Query(new ZodPipe(DraftQuery)) q: DraftQuery) {
    return this.drafts.list(q);
  }
  @TenantRoute(DRAFTS)
  @Get("unfinished/:id")
  draft(@Param("id", ParseUUIDPipe) id: string) {
    return this.drafts.one(id);
  }
  @TenantRoute({ ...DRAFTS, permission: "orders.edit", write: true })
  @Put("unfinished/:id")
  setDraft(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DraftUpdateInput)) body: DraftUpdateInput) {
    return this.drafts.update(whoIs(req), id, body);
  }

  // ── money sent to the shop's own number ──
  @TenantRoute({ permission: "orders.view" })
  @Get("wallet-payments")
  payments(@Req() req: TenantRequest, @Query(new ZodPipe(WalletPaymentQuery)) q: WalletPaymentQuery) {
    return this.wallets.list(whoIs(req), q);
  }
  @TenantRoute(MONEY)
  @Idempotent()
  @Post("wallet-payments/:id/confirm")
  @HttpCode(200)
  confirm(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.wallets.confirm(whoIs(req), id);
  }
  @TenantRoute(MONEY)
  @Idempotent()
  @Post("wallet-payments/:id/refuse")
  @HttpCode(200)
  refuse(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(WalletRefuseInput)) body: { reason?: string }) {
    return this.wallets.refuse(whoIs(req), id, body.reason);
  }

  // ── SMS campaigns ──
  @TenantRoute({ permission: "promotions.view" })
  @Get("campaigns")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(CampaignQuery)) q: CampaignQuery) {
    return this.campaigns.list(whoIs(req), q);
  }
  @TenantRoute(OFFERS)
  @Post("campaigns/preview")
  @HttpCode(200)
  preview(@Req() req: TenantRequest, @Body(new ZodPipe(CampaignDraft)) body: CampaignDraft) {
    return this.campaigns.preview(whoIs(req), slugOf(req), body);
  }
  @TenantRoute({ ...OFFERS, money: true })
  @Idempotent()
  @Post("campaigns")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(CampaignInput)) body: CampaignInput) {
    return this.campaigns.create(whoIs(req), slugOf(req), body);
  }
  /** Stopping works after a downgrade too. */
  @TenantRoute({ permission: "promotions.edit" })
  @Post("campaigns/:id/act")
  @HttpCode(200)
  act(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CampaignActInput)) body: CampaignActInput) {
    if (body.action === "resume") check({ ...OFFERS, permission: undefined }, req.tenantState!, "all");
    return this.campaigns.act(whoIs(req), id, body);
  }
}

/** The "no more offers" link in a campaign's SMS. Works for every shop, with or without a website. */
@Controller("store/:slug/offers")
export class OffersController {
  constructor(@Inject(CampaignsService) private readonly campaigns: CampaignsService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}
  private async open(req: Request, res: Response): Promise<void> {
    res.set({ "cache-control": "no-store", "x-robots-tag": "noindex" });
    await this.limits.hit(`offers:${sha256(req.ip ?? "unknown").slice(0, 24)}`, 30, 600);
  }

  @Public()
  @Get(":code")
  async view(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param("slug") slug: string, @Param("code") code: string) {
    await this.open(req, res);
    return this.campaigns.stopView(slug, code);
  }
  @Public()
  @Post(":code")
  @HttpCode(200)
  async set(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param("slug") slug: string, @Param("code") code: string, @Body(new ZodPipe(OfferStopInput)) body: { stop: boolean }) {
    await this.open(req, res);
    return this.campaigns.stop(slug, code, body.stop);
  }
}

@Module({ imports: [GrowthServicesModule], controllers: [GrowthController, GrowthListsController, OffersController], providers: [IdempotencyInterceptor, StoreCache] })
export class GrowthModule {}
