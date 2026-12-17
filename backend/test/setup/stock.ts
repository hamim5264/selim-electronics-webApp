import type pg from "pg";
import type { ProductInput } from "@devengine/contracts/catalogue";
import { newId } from "../../src/common/ids.js";
import { approvedShop, type Client } from "./shop.js";

export type Shop = Awaited<ReturnType<typeof stockShop>>;

/** An approved Enterprise shop (every feature) with two branches and helpers for stock tests. */
export async function stockShop(url: string, staff: Client, admin: pg.Client, plan = "plan_enterprise") {
  const s = await approvedShop(url, staff, plan);
  const branch2 = newId();
  await admin.query("insert into branches (id, tenant_id, code, name_en) values ($1, $2, 'B2', 'Second')", [branch2, s.tenantId]);
  const branch1 = (await admin.query("select id from branches where tenant_id = $1 and code = 'MAIN'", [s.tenantId])).rows[0].id as string;
  const path = (p: string) => `/t/${s.slug}${p}`;
  const setup = (await s.owner.get(path("/catalogue/setup"))).body;
  const unitId = setup.units.find((u: { base: boolean }) => u.base).id as string;
  /** POST with a fresh Idempotency-Key */
  const post = (p: string, body: unknown = {}, key = newId(), c: Client = s.owner) => c.send("POST", path(p), body, { "idempotency-key": key });
  const ok = async (r: Promise<{ status: number; body: any }>) => {
    const { status, body } = await r;
    if (status >= 300) throw new Error(`${status} ${JSON.stringify(body)}`);
    return body;
  };
  const input = (p: Partial<ProductInput> = {}): Record<string, unknown> => ({
    kind: "standard", nameEn: "Bulb", sku: `S-${newId().slice(-8)}`, unitId, trackStock: true, tracking: "none", vatRate: 5, sdRate: 0, priceIncludesVat: true, cost: 10_000, price: 15_000,
    online: { published: false, slug: "" }, ...p,
  });
  const product = async (p: Partial<ProductInput> = {}) => (await ok(post("/products", input(p)))).product;
  const supplier = (await ok(post("/suppliers", { name: "Walton", phone: "01711000000" }))).id as string;
  const grn = (productId: string, qty: number, cost: number, extra: object = {}, charges: object[] = [], branchId = branch1) => post("/grns", { supplierId: supplier, branchId, lines: [{ productId, qty, cost, ...extra }], charges });
  const stock = async () => ok(s.owner.get(path("/stock")));
  const level = async (productId: string, branchId = branch1) => (await stock()).levels.find((l: { productId: string; branchId: string }) => l.productId === productId && l.branchId === branchId) ?? { onHand: 0, avgCost: 0 };
  const verify = async () => ok(s.owner.get(path("/stock/verify")));
  return { ...s, branch1, branch2, unitId, path, post, ok, input, product, supplier, grn, stock, level, verify, get: (p: string) => s.owner.get(path(p)), put: (p: string, b: unknown, h: Record<string, string> = {}) => s.owner.send("PUT", path(p), b, { "idempotency-key": newId(), ...h }) };
}
