// UI entry point for shop writes: run a pure transaction from core.ts against the current shop.
// Phase H swaps this for fetch calls to /api/v1/t/:slug with the same payloads.
import { useCallback } from "react";
import { mockNow } from "../mock/store";
import type { Tenant } from "../types";
import { ShopError, type Ctx } from "./core";
import { shopStore, useShopTenant } from "./store";
import type { ShopDb } from "./types";

export { ShopError };

type Out = ShopDb | { db: ShopDb };
const isDb = (x: Out): x is ShopDb => !("db" in x && typeof (x as { db: unknown }).db === "object" && typeof (x as { db: ShopDb }).db?.schema === "number");

/** Run a transaction. Throws ShopError (nothing is saved) or returns the transaction's result. */
export function runShop<T extends Out>(t: Tenant, by: string, fn: (db: ShopDb, ctx: Ctx) => T): T {
  let out!: T;
  shopStore.update(t, db => {
    out = fn(db, { now: mockNow(), by });
    return isDb(out) ? out : out.db;
  });
  return out;
}

// Demo: who is acting in each shop (set by <ActorProvider>); phase H takes it from the session.
const actors = new Map<string, string>();
export const setActorName = (tenantId: string, name: string) => { actors.set(tenantId, name); };
export const actorName = (t: Tenant) => actors.get(t.id) ?? t.ownerName;

/** Hook form: `const run = useShopRun(); run((db, ctx) => completeSaleTx(db, input, ctx))`. */
export function useShopRun() {
  const t = useShopTenant();
  return useCallback(<T extends Out>(fn: (db: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn), [t]);
}

/** Message for a caught error (ShopError text, or a generic fallback). */
export const errorText = (e: unknown) => (e instanceof ShopError ? e.message : e instanceof Error ? e.message : "Something went wrong");
