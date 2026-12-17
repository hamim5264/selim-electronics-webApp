import type pg from "pg";
import { newId } from "../../src/common/ids.js";
import type { Client } from "./shop.js";
import { stockShop } from "./stock.js";

export type Till = Awaited<ReturnType<typeof tillShop>>;
type Line = { productId: string; qty: number; unitPrice: number; [k: string]: unknown };

/** A shop with stock helpers and an open register at each of two branches. */
export async function tillShop(url: string, staff: Client, admin: pg.Client, plan = "plan_enterprise") {
  const s = await stockShop(url, staff, admin, plan);
  const register1 = (await s.ok(s.get("/registers")))[0].id as string;
  const register2 = (await s.ok(s.post("/registers", { name: "Second counter", branchId: s.branch2 }))).id as string;
  const open = async (registerId: string, float = 350_000, c: Client = s.owner) => (await s.ok(s.post("/register-sessions", { registerId, float }, newId(), c))).id as string;
  const session1 = await open(register1);
  const session2 = await open(register2);
  /** A cash sale of these lines at their normal prices unless told otherwise. */
  const body = (lines: Line[], more: Record<string, unknown> = {}): Record<string, unknown> => {
    const total = Math.round(lines.reduce((n, l) => n + l.unitPrice * l.qty, 0) / 100) * 100;
    return { id: newId(), branchId: s.branch1, registerId: register1, sessionId: session1, lines, payments: [{ method: "cash", amount: (more.total as number) ?? total }], total, ...more };
  };
  const sell = (lines: Line[], more: Record<string, unknown> = {}, c: Client = s.owner) => s.post("/sales", body(lines, more), newId(), c);
  const line = (p: { id: string; price: number }, qty = 1, more: Record<string, unknown> = {}): Line => ({ productId: p.id, qty, unitPrice: p.price, ...more });
  /** A product with stock at the first branch. */
  const stocked = async (qty: number, p: Parameters<typeof s.product>[0] = {}, extra: object = {}) => {
    const product = await s.product(p);
    await s.ok(s.grn(product.id, qty, p?.cost ?? 10_000, extra));
    return product;
  };
  const summary = async (id = session1) => (await s.ok(s.get(`/register-sessions/${id}`))).summary;
  return { ...s, register1, register2, session1, session2, open, body, sell, line, stocked, summary };
}
