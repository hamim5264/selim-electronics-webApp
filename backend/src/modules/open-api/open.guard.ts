import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_PER_MINUTE, KEY_PREFIX, SCOPE_PERMISSIONS, type ApiScope } from "@devengine/core/openData";
import { ClsService } from "nestjs-cls";
import { Public } from "../../common/auth/public.decorator.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb } from "../../db/tenant-db.js";
import { EntitlementsService, type TenantState } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { systemWho, type Who } from "../tenancy/who.js";

export type OpenRequest = TenantRequest & { openWho?: Who };
export type OpenRouteInfo = { scope: ApiScope; write?: boolean; response: unknown; summary: string };
export const OPEN_ROUTE = "devengine:open";
/** "Last used" is written at most this often. */
const USED_MS = 5 * 60_000;

/** Other software with a key of the shop: which shop, what the key may do, and how often. Everything after it runs as that shop. */
@Injectable()
export class OpenGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ShopLookup) private readonly shops: ShopLookup,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(RateLimiter) private readonly limits: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(TenantDb) private readonly db: TenantDb,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<OpenRequest>(), head = req.headers.authorization, token = head?.startsWith("Bearer ") ? head.slice(7).trim() : "";
    const key = token.startsWith(KEY_PREFIX) && token.length < 100 ? await this.shops.byApiKey(sha256(token)) : null;
    if (!key) throw new AppError("unauthenticated", "Send a valid API key: Authorization: Bearer dek_…");
    await this.limits.hit(`api-key:${key.id}`, API_PER_MINUTE, 60, `This key can send ${API_PER_MINUTE} requests a minute.`);
    this.cls.set("tenantId", key.tenantId);
    this.cls.set("userId", key.id);
    this.cls.set("branchIds", null);
    const state = await this.entitlements.load(key.tenantId), need = this.reflector.get<OpenRouteInfo>(OPEN_ROUTE, ctx.getHandler());
    check({ feature: "api.access", write: need.write }, state, "all");
    if (!key.scopes.includes(need.scope)) throw new AppError("forbidden", `This key doesn't have "${need.scope}".`, { scope: need.scope });
    if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > USED_MS) await this.db.runSide(key.tenantId, (tx) => tx.apiKey.updateMany({ where: { id: key.id }, data: { lastUsedAt: new Date() } }));
    req.tenantState = state;
    req.openWho = keyWho(state, key, (req as { id?: string }).id);
    return true;
  }
}

/** The key as the one who did it: the rights of its scopes, and never what goods cost. */
function keyWho(state: TenantState, key: { id: string; name: string; scopes: string[] }, requestId?: string): Who {
  const may = new Set((key.scopes as ApiScope[]).flatMap((s) => SCOPE_PERMISSIONS[s] ?? []));
  return { ...systemWho(state), userId: key.id, name: `API: ${key.name}`, seesCost: false, can: (p) => may.has(p), requestId };
}

/** A route of the open API: what the key needs, and what comes back (for the documentation). */
export const OpenRoute = (info: OpenRouteInfo) => applyDecorators(Public(), SetMetadata(OPEN_ROUTE, info), UseGuards(OpenGuard));
