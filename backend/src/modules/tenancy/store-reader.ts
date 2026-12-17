import { Inject, Injectable } from "@nestjs/common";
import type { ContextResponse } from "@devengine/contracts/context";
import type { FeatureKey } from "@devengine/core/entitlements/catalogue";
import type { StoreSettings } from "@devengine/core/storefront";
import { ENV, storeUrl, type Env } from "../../config/env.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import type { TenantState } from "./entitlements.service.js";

/** The address of a shop's website: its own domain once that works, else its place at DevEngine. */
export async function publicUrl(tx: Tx, env: Env, has: (f: FeatureKey) => boolean, slug: string): Promise<string> {
  const d = has("storefront.custom_domain") ? await tx.storeDomain.findFirst({ where: { status: "live" }, select: { hostname: true } }) : null;
  return d ? `https://${d.hostname}` : storeUrl(env, slug);
}

/** Where the shop's website is and what is set up on it, for /context. */
@Injectable()
export class StoreReader {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(ENV) private readonly env: Env) {}

  forShop(state: TenantState): Promise<ContextResponse["store"]> {
    return this.db.run(async (tx) => {
      const s = await tx.storefront.findFirst({ select: { status: true, settings: true } }), g = await tx.paymentGateway.findFirst({ select: { sandbox: true } }), set = s?.settings as StoreSettings | undefined;
      return { url: await publicUrl(tx, this.env, (f) => state.effective.features.has(f), state.tenant.slug), live: s?.status === "live", gateway: g ? (g.sandbox ? "test" : "live") : null, pixelId: set?.pixelId ?? "", ga4Id: set?.ga4Id ?? "" };
    });
  }
}
