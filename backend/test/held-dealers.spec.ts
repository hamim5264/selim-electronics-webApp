// Sales on hold at every counter (pos.hold_resume) and dealer levels (pack.wholesale).
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { connect, startApp } from "./setup/helpers.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: Till, anna: Awaited<ReturnType<typeof memberClient>>, bela: typeof anna, other: Till;
const code = (r: { body: any }) => r.body?.error?.code;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  other = await tillShop(url, staff, admin);
  anna = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  bela = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch2]);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("sales on hold", () => {
  const cart = (productId: string) => ({ lines: [{ key: "a", productId, qty: 2, unitPrice: 15_000, discount: { kind: "fixed", value: 0 } }], cartDiscount: { kind: "fixed", value: 0 } });
  const body = (productId: string, more: object = {}) => ({ id: newId(), branchId: s.branch1, registerId: s.register1, label: "Red shirt", cart: cart(productId), total: 30_000, ...more });
  const list = async (branchId = s.branch1, c: Client = s.owner) => s.ok(c.get(s.path(`/held-sales?branchId=${branchId}`)));
  const take = (id: string, c: Client = s.owner, registerId: string | null = null) => c.send("POST", s.path(`/held-sales/${id}/take`), { registerId });

  it("another counter of the branch sees it and takes it, with who and when", async () => {
    const p = await s.product(), b = body(p.id);
    const h = await s.ok(anna.send("POST", s.path("/held-sales"), b));
    expect(h).toMatchObject({ id: b.id, label: "Red shirt", items: 1, total: 30_000, by: expect.any(String), cart: b.cart });
    expect(Date.parse(h.expiresAt) - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    expect(await s.ok(anna.send("POST", s.path("/held-sales"), b))).toEqual(h); // sent twice, held once
    expect((await list()).filter((x: any) => x.id === b.id)).toHaveLength(1);
    const got = await s.ok(take(b.id));
    expect(got.cart.lines[0]).toMatchObject({ productId: p.id, qty: 2 });
    expect((await list()).some((x: any) => x.id === b.id)).toBe(false);
    expect(code(await take(b.id, anna))).toBe("version_conflict");
    expect((await take(b.id)).status).toBe(200); // the answer was lost: the same person asks again
    expect((await s.level(p.id)).onHand).toBe(0); // nothing is reserved or sold by holding
  });

  it("20 counters press at once: exactly one gets it", async () => {
    const p = await s.product();
    for (let round = 0; round < 3; round++) {
      const b = body(p.id);
      await s.ok(s.owner.send("POST", s.path("/held-sales"), b));
      const all = await Promise.all(Array.from({ length: 20 }, () => take(b.id, s.owner, newId())));
      expect(all.filter((r) => r.status === 200)).toHaveLength(1);
      expect(new Set(all.filter((r) => r.status !== 200).map(code))).toEqual(new Set(["version_conflict"]));
    }
  });

  it("stays inside its branch, its shop and the plan", async () => {
    const p = await s.product(), b = body(p.id);
    await s.ok(anna.send("POST", s.path("/held-sales"), b));
    expect((await bela.get(s.path(`/held-sales?branchId=${s.branch1}`))).status).toBe(403);
    expect((await take(b.id, bela)).status).toBe(404);
    expect((await bela.send("POST", s.path("/held-sales"), body(p.id))).status).toBe(403);
    expect((await other.owner.send("POST", other.path(`/held-sales/${b.id}/take`), {})).status).toBe(404);
    const small = await approvedShop(url, staff, "plan_lite");
    expect(code(await small.owner.get(`/t/${small.slug}/held-sales?branchId=${newId()}`))).toBe("feature_locked");
    const stock = await memberClient(url, admin, s.tenantId, "role_stock", []);
    expect((await stock.get(s.path(`/held-sales?branchId=${s.branch1}`))).status).toBe(403);
    expect((await anna.send("DELETE", s.path(`/held-sales/${b.id}`))).status).toBe(204);
    expect((await take(b.id)).body.error.message).toMatch(/removed/);
  });

  it("is let go after the shop's own number of days", async () => {
    const set = await s.ok(s.get("/settings"));
    await s.ok(s.put("/settings/selling", { ...set.selling.value, heldDays: 2 }, { "if-match": String(set.selling.version) }));
    const p = await s.product(), b = body(p.id), h = await s.ok(s.owner.send("POST", s.path("/held-sales"), b));
    expect(Math.round((Date.parse(h.expiresAt) - Date.now()) / 86_400_000)).toBe(2);
    const jobs = app.get(ShopJobs, { strict: false });
    // the job walks every shop, also those of the other test files: look at this sale only
    const status = async () => (await admin.query("select status from held_sales where id = $1", [b.id])).rows[0]?.status;
    await jobs.sweepHeld(new Date(Date.now() + 1.9 * 86_400_000));
    expect(await status()).toBe("held");
    expect(await jobs.sweepHeld(new Date(Date.now() + 2.1 * 86_400_000))).toBeGreaterThanOrEqual(1);
    expect((await take(b.id)).body.error.message).toMatch(/too long/);
    await jobs.sweepHeld(new Date(Date.now() + 100 * 86_400_000));
    expect((await take(b.id)).status).toBe(404);
  });
});

describe("dealer levels", () => {
  const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const customer = (groupId: string | null) => s.ok(s.post("/customers", { nameEn: "Dealer Mia", phone: phone(), groupId }));
  const level = (more: object = {}, x: object = {}) => s.ok(s.owner.send("POST", s.path("/customer-groups"), { name: `Dealer ${newId().slice(-6)}`, level: { minOrder: 0, rules: [], suggest: null, ...more }, ...x }));

  it("the server holds a dealer to the level; a manager can allow an exception once", async () => {
    const manager = await memberClient(url, admin, s.tenantId, "role_manager");
    expect((await manager.send("PUT", s.path("/me/pin"), { pin: "4821" })).status).toBe(204);
    const p = await s.stocked(200, { price: 10_000, cost: 1_000, vatRate: 0 });
    const list = await s.ok(s.post("/price-lists", { name: `D ${newId()}`, kind: "dealer", prices: { [p.id]: 8_000 } }));
    const g = await level({ minOrder: 120_000, rules: [{ productId: p.id, minQty: 12, step: 6 }] }, { priceListId: list.id });
    expect(g.level).toEqual({ minOrder: 120_000, rules: [{ productId: p.id, minQty: 12, step: 6 }], suggest: null });
    const c = await customer(g.id);
    const buy = (qty: number, more: object = {}, who: Client = anna) => s.sell([s.line({ id: p.id, price: 8_000 }, qty)], { customerId: c.id, ...more }, who);
    const few = await buy(6);
    expect([code(few), few.body.error.details.permission]).toEqual(["approval_required", "sales.price.below_min"]);
    expect(few.body.error.message).toMatch(/from 12, then in steps of 6/);
    expect(code(await buy(20))).toBe("approval_required");
    expect((await buy(12)).body.error.message).toMatch(/at least ৳1200/);
    expect((await buy(18)).status).toBe(201);
    const ok = (await anna.send("POST", s.path("/approvals"), { permission: "sales.price.below_min", pin: "4821" })).body.id;
    expect((await buy(6, { approvalIds: [ok] })).status).toBe(201);
    expect(code(await buy(6, { approvalIds: [ok] }))).toBe("approval_required"); // once
    expect((await buy(6, {}, s.owner)).status).toBe(201); // the owner decides alone
    expect((await s.sell([s.line(p, 1)], {}, anna)).status).toBe(201); // other customers buy what they like
  });

  it("counts the variants of a product together", async () => {
    const body = s.input({ kind: "variant_parent", price: 10_000, vatRate: 0, options: [{ name: "Size", values: ["M", "L"] }], variants: ["M", "L"].map((v) => ({ attributes: { Size: v }, sku: `D-${v}-${newId().slice(-6)}`, price: 10_000, cost: 1_000, opening: [{ branchId: s.branch1, qty: 50 }] })) } as never);
    const { product, variants } = await s.ok(s.post("/products", body)), g = await level({ rules: [{ productId: product.id, minQty: 10 }] }), c = await customer(g.id);
    const buy = (m: number, l: number) => s.sell([{ productId: variants[0].id, qty: m, unitPrice: 10_000 }, { productId: variants[1].id, qty: l, unitPrice: 10_000 }], { customerId: c.id }, anna);
    expect(code(await buy(4, 5))).toBe("approval_required");
    expect((await buy(4, 6)).status).toBe(201);
  });

  it("suggests a level by what was bought, and moves nobody by itself", async () => {
    const p = await s.stocked(1_000, { price: 10_000, cost: 1_000, vatRate: 0 });
    const a = await level({ suggest: { months: 3, spent: 5_000_000 } }), b = await level({ suggest: { months: 3, spent: 2_000_000 } });
    const c = await customer(null);
    const pay = (n: number) => s.ok(s.sell([s.line({ id: p.id, price: 10_000 }, n)], { customerId: c.id }));
    const mine = async () => (await s.ok(s.get("/customer-groups/suggestions"))).find((x: any) => x.customerId === c.id);
    await pay(150);
    expect(await mine()).toBeUndefined();
    await pay(100);
    expect(await mine()).toMatchObject({ toGroupId: b.id, groupId: null, spent: 2_500_000, months: 3 });
    expect((await s.ok(s.get(`/customers/${c.id}`))).groupId).toBeNull();
    await s.ok(s.put(`/customer-groups/members/${c.id}`, { groupId: b.id }));
    expect(await mine()).toBeUndefined();
    await pay(260);
    expect(await mine()).toMatchObject({ toGroupId: a.id, groupId: b.id });
    expect((await other.owner.send("PUT", other.path(`/customer-groups/members/${c.id}`), { groupId: null })).status).toBe(404);
  });

  it("needs the plan, keeps a level a save says nothing about, and refuses products of another shop", async () => {
    const g = await level({ minOrder: 5_000 });
    const same = await s.ok(s.put(`/customer-groups/${g.id}`, { name: g.name }));
    expect(same.level.minOrder).toBe(5_000);
    expect((await s.ok(s.put(`/customer-groups/${g.id}`, { name: g.name, level: null }))).level).toBeUndefined();
    const foreign = await other.product();
    expect((await s.owner.send("POST", s.path("/customer-groups"), { name: newId(), level: { rules: [{ productId: foreign.id, minQty: 2 }] } })).status).toBe(404);
    const small = await approvedShop(url, staff, "plan_starter");
    expect(code(await small.owner.get(`/t/${small.slug}/customer-groups/suggestions`))).toBe("feature_locked");
  });
});
