// Shared plumbing for the shop transactions: errors, ids, document numbers, the audit trail.
import type { ShopAudit, ShopDb } from "./types";

export type ShopErrorCode =
  | "empty" | "not_found" | "stock" | "serial" | "batch" | "payment" | "trx" | "customer" | "approval" | "window"
  | "limit_reached" | "duplicate" | "state" | "invalid" | "auth" | "offline";
export class ShopError extends Error {
  code: ShopErrorCode;
  constructor(code: ShopErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
export const fail = (code: ShopErrorCode, msg: string): never => { throw new ShopError(code, msg); };

export type Ctx = { now: Date; by: string };

let n = 0;
export const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(n++ % 1296).toString(36).padStart(2, "0")}${Math.floor(Math.random() * 1296).toString(36)}`;

export const branchCode = (_db: Pick<ShopDb, "tenantId">, branchId: string, branchIds: string[]) => `BR${Math.max(1, branchIds.indexOf(branchId) + 1)}`;
/** Gap-free per-branch, per-year document numbers: BR1-2026-000123. */
export function nextNo(d: ShopDb, branchId: string, doc: string, now: Date, prefix: string, width = 6) {
  const y = now.getFullYear();
  const k = `${branchId}:${doc}:${y}`;
  const v = d.seq[k] ?? 1;
  d.seq[k] = v + 1;
  return `${prefix}-${y}-${String(v).padStart(width, "0")}`;
}

/** Append to the shop's audit trail (newest first, capped like a rolling log; phase H keeps all rows). */
export function audit(d: ShopDb, ctx: Ctx, action: string, target: string, extra: Partial<Pick<ShopAudit, "detail" | "customerId" | "supplierId">> = {}) {
  const row: ShopAudit = { id: uid("au"), at: ctx.now.toISOString(), by: ctx.by, action, target, ...extra };
  d.audit = [row, ...(d.audit ?? [])].slice(0, 1500);
}

/** Integer taka from a string the user typed ("1,250.50" or Bangla digits are normalised by the caller). */
export const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
