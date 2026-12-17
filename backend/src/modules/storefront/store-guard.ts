import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ClsService } from "nestjs-cls";
import { Public } from "../../common/auth/public.decorator.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { TenantDb } from "../../db/tenant-db.js";
import { EntitlementsService, type TenantState } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { storeWho, type Who } from "../tenancy/who.js";
import { readCookie } from "../../common/auth/cookies.js";

/** Somebody signed in on a shop's website. */
export type Buyer = { id: string; phone: string };
export type StoreVisit = { tenantId: string; slug: string; state: TenantState; who: Who; /** live, not published, or not usable now */ status: "live" | "draft" | "closed"; buyer: Buyer | null };
export type StoreRequest = Request & { store?: StoreVisit };

/** On localhost every shop shares one address, so each has a cookie of its own. */
export const storeCookie = (slug: string) => `de_store_${slug}`;
const NEEDS_LIVE = "devengine:store-live";

/**
 * A request of a shop's public website: /store/:slug → the shop, its plan, and who is signed in there. No account of
 * DevEngine is involved, and nothing here opens a shop's own pages.
 */
@Injectable()
export class StoreGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<StoreRequest>();
    const slug = String(req.params.slug ?? "").toLowerCase(), tenantId = await this.shops.idOf(slug);
    if (!tenantId) throw new AppError("not_found", "Shop not found.");
    this.cls.set("tenantId", tenantId);
    const state = await this.entitlements.load(tenantId), who = storeWho(state);
    const token = readCookie(req, storeCookie(slug));
    const { row, buyer } = await this.db.run(async (tx) => {
      const row = await tx.storefront.findFirst({ select: { status: true } });
      const s = token ? await tx.storeSession.findFirst({ where: { tokenHash: sha256(token), expiresAt: { gt: new Date() } }, select: { customer: { select: { id: true, phone: true } } } }) : null;
      return { row, buyer: s?.customer ?? null };
    });
    const open = state.effective.mode !== "locked" && who.has("storefront.basic");
    req.store = { tenantId, slug, state, who, status: !open ? "closed" : row?.status === "live" ? "live" : "draft", buyer };
    if (this.reflector.get<boolean>(NEEDS_LIVE, ctx.getHandler()) !== false && req.store.status !== "live") throw new AppError("not_found", "This store isn't open.", { reason: "not_live" });
    return true;
  }
}

/** A route of shops' websites. `live: false`: works although the store isn't published (its state, an order's own page). */
export const StoreRoute = (o: { live?: boolean } = {}) => applyDecorators(Public(), SetMetadata(NEEDS_LIVE, o.live ?? true), UseGuards(StoreGuard));
