// Stock and purchases (H2): the prototype's fixtures, the property test (levels = Σ movements),
// and parallel changes of the same product.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client;
let s: Shop;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await stockShop(url, staff, admin);
});
afterAll(async () => {
  await admin?.end();
  await app?.close();
});

const order = async (lines: object[], branchId = s.branch1) => (await s.ok(s.post("/purchases", { supplierId: s.supplier, branchId, lines }))) as { id: string; number: string };
const ordered = async (lines: object[]) => {
  const po = await order(lines);
  await s.ok(s.post(`/purchases/${po.id}/status`, { to: "ordered" }));
  return po;
};

describe("purchases", () => {
  it("moves the average cost on receive and spreads charges over the lines", async () => {
    const p = await s.product({ cost: 10_000, opening: [{ branchId: s.branch1, qty: 10 }] as never });
    expect(await s.level(p.id)).toMatchObject({ onHand: 10, avgCost: 10_000 });
    const g = await s.ok(s.grn(p.id, 10, 12_000, {}, [{ label: "Transport", amount: 20_000 }]));
    expect(g.number).toMatch(/^GRN-\d{4}-\d{4}$/);
    expect(g).toMatchObject({ total: 140_000, lines: [{ cost: 12_000, landedCost: 14_000 }] });
    // (10 × 100 + 10 × 140) / 20 = 120 taka
    expect(await s.level(p.id)).toMatchObject({ onHand: 20, avgCost: 12_000 });
    // the product's own cost is the purchase price without charges, and its version moved on
    expect((await s.get(`/products/${p.id}`)).body.product).toMatchObject({ cost: 12_000, version: 2 });
  });

  it("GRN with serials makes them sellable; a transfer hides them until received", async () => {
    const phone = await s.product({ nameEn: "Phone", tracking: "serial" });
    const po = await order([{ productId: phone.id, qty: 2, cost: 100 }]);
    const receive = (serials: string[]) => s.post("/grns", { poId: po.id, supplierId: s.supplier, branchId: s.branch1, lines: [{ productId: phone.id, qty: 2, cost: 100, serials }], charges: [{ label: "Courier", amount: 20_000 }] });
    expect((await receive(["111"])).body.error.message).toMatch(/ordered/);
    await s.ok(s.post(`/purchases/${po.id}/status`, { to: "ordered" }));
    expect((await receive(["111"])).body.error.message).toMatch(/serial/);
    expect((await receive(["111", "111"])).body.error.code).toBe("already_exists");
    await s.ok(receive(["IMEI-1", "IMEI-2"]));
    expect((await s.get("/purchases")).body.orders.find((o: { id: string }) => o.id === po.id).status).toBe("received");
    expect((await s.grn(phone.id, 1, 100, { serials: ["IMEI-1"] })).body.error).toMatchObject({ code: "already_exists", message: expect.stringContaining("IMEI-1") });

    const serial = async (no: string) => (await s.stock()).serials.find((x: { serial: string }) => x.serial === no);
    const sid = (await serial("IMEI-1")).id;
    const tr = await s.ok(s.post("/transfers", { fromBranchId: s.branch1, toBranchId: s.branch2, lines: [{ productId: phone.id, qty: 1, serialIds: [sid] }] }));
    await s.ok(s.post(`/transfers/${tr.id}/send`));
    expect(await serial("IMEI-1")).toMatchObject({ status: "in_transfer" });
    expect(await s.level(phone.id)).toMatchObject({ onHand: 1 });
    expect((await s.post(`/transfers/${tr.id}/send`)).body.error.code).toBe("version_conflict");
    await s.ok(s.post(`/transfers/${tr.id}/receive`, { lines: [] }));
    expect(await serial("IMEI-1")).toMatchObject({ status: "in_stock", branchId: s.branch2 });
    // it left branch 1, so it can't be written off there
    expect((await s.post("/stock/adjustments", { branchId: s.branch1, reason: "lost", lines: [{ productId: phone.id, qty: -1, serialIds: [sid] }] })).status).toBe(400);
    expect((await s.verify()).ok).toBe(true);
  });

  it("receives part of an order, never more than ordered, and nothing that isn't on it", async () => {
    const p = await s.product();
    const other = await s.product();
    const po = await ordered([{ productId: p.id, qty: 10, cost: 100 }]);
    const receive = (productId: string, qty: number) => s.post("/grns", { poId: po.id, supplierId: s.supplier, branchId: s.branch1, lines: [{ productId, qty, cost: 100 }] });
    await s.ok(receive(p.id, 4));
    expect((await receive(p.id, 7)).body.error.message).toMatch(/More received/);
    expect((await receive(other.id, 1)).body.error.message).toMatch(/isn't on this order/);
    await s.ok(receive(p.id, 6));
    expect((await s.get("/purchases")).body.orders.find((o: { id: string }) => o.id === po.id)).toMatchObject({ status: "received", lines: [{ receivedQty: 10 }] });
    expect(await s.level(p.id)).toMatchObject({ onHand: 10 });
  });

  it("a plan without partial receiving takes whole orders only", async () => {
    const st = await stockShop(url, staff, admin, "plan_starter");
    const p = await st.product();
    const po = await st.ok(st.post("/purchases", { supplierId: st.supplier, branchId: st.branch1, lines: [{ productId: p.id, qty: 5, cost: 100 }] }));
    await st.ok(st.post(`/purchases/${po.id}/status`, { to: "ordered" }));
    const receive = (qty: number) => st.post("/grns", { poId: po.id, supplierId: st.supplier, branchId: st.branch1, lines: [{ productId: p.id, qty, cost: 100 }] });
    expect((await receive(3)).body.error).toMatchObject({ code: "feature_locked", details: { feature: "purchases.partial_receive" } });
    expect(await st.level(p.id)).toMatchObject({ onHand: 0 });
    await st.ok(receive(5));
  });

  it("repeating a receipt with the same key receives once", async () => {
    const p = await s.product();
    const body = { supplierId: s.supplier, branchId: s.branch1, lines: [{ productId: p.id, qty: 3, cost: 100 }] };
    const key = newId();
    const [x, y] = [await s.post("/grns", body, key), await s.post("/grns", body, key)];
    expect(y.body).toEqual(x.body);
    expect(await s.level(p.id)).toMatchObject({ onHand: 3 });
    expect((await s.owner.post(s.path("/grns"), body)).body.error.code).toBe("validation_failed"); // no key
  });
});

describe("batches", () => {
  it("leaves first what expires first, never what is expired, and arrives as the same batch", async () => {
    const p = await s.product({ nameEn: "Syrup", tracking: "batch" });
    expect((await s.grn(p.id, 5, 100)).body.error.message).toMatch(/batch number and expiry/);
    for (const [batchNo, expiryDate] of [["OLD", "2020-01-01"], ["LATE", "2031-01-01"], ["SOON", "2030-01-01"]]) await s.ok(s.grn(p.id, 5, 100, { batchNo, expiryDate }));
    expect((await s.grn(p.id, 1, 100, { batchNo: "SOON", expiryDate: "2030-02-01" })).body.error.message).toMatch(/already in stock with expiry/);
    const send = async (qty: number) => {
      const t = await s.ok(s.post("/transfers", { fromBranchId: s.branch1, toBranchId: s.branch2, lines: [{ productId: p.id, qty }] }));
      return { id: t.id, res: await s.post(`/transfers/${t.id}/send`) };
    };
    expect((await send(11)).res.body.error).toMatchObject({ code: "out_of_stock" });
    const { id, res } = await send(7);
    expect(res.body.lines.map((l: { qty: number }) => l.qty)).toEqual([5, 2]);

    // partial receive needs a reason
    expect((await s.post(`/transfers/${id}/receive`, { lines: [{ index: 0, qty: 4 }] })).body.error.message).toMatch(/didn't arrive/);
    const done = await s.ok(s.post(`/transfers/${id}/receive`, { lines: [{ index: 0, qty: 4 }], lossReason: "One bottle broken" }));
    expect(done).toMatchObject({ status: "partially_received", lossReason: "One bottle broken" });
    const at2 = (await s.stock()).batches.filter((b: { productId: string; branchId: string }) => b.productId === p.id && b.branchId === s.branch2);
    expect(at2.map((b: { batchNo: string; qty: number }) => [b.batchNo, b.qty])).toEqual([["SOON", 4], ["LATE", 2]]);
    expect((await s.verify()).ok).toBe(true);
  });
});

describe("adjustments and counts", () => {
  it("numbers adjustments, keeps reasons, and never goes below zero", async () => {
    const p = await s.product({ opening: [{ branchId: s.branch1, qty: 5 }] as never });
    const adj = (qty: number, reason = "damaged") => s.post("/stock/adjustments", { branchId: s.branch1, reason, note: "shelf fell", lines: [{ productId: p.id, qty }] });
    expect((await adj(-6)).body.error).toMatchObject({ code: "out_of_stock", details: { onHand: 5 } });
    const done = await s.ok(adj(-2));
    expect(done).toMatchObject({ reason: "damaged", note: "shelf fell", by: "Shop Owner", lines: [{ productId: p.id, qty: -2 }] });
    expect(done.number).toMatch(/^ADJ-\d{4}-\d{4}$/);
    const moves = (await s.get(`/stock/movements?productId=${p.id}`)).body.items;
    expect(moves.map((m: { qty: number; reason: string }) => [m.reason, m.qty])).toEqual([["damaged", -2], ["opening", 5]]);
    expect((await s.get(`/stock/movements?productId=${p.id}&limit=1`)).body).toMatchObject({ items: [{ reason: "damaged" }], nextCursor: moves[0].id });
  });

  it("stock count variance posts the right movements", async () => {
    const shelf = `sh-${newId().slice(-6)}`;
    const open = (qty: number) => ({ shelf, opening: [{ branchId: s.branch1, qty }] as never });
    const [a, b, c] = [await s.product(open(10)), await s.product(open(8)), await s.product(open(3))];
    const count = await s.ok(s.post("/stock/counts", { branchId: s.branch1, scope: { kind: "shelf", value: shelf, label: shelf } }));
    expect(count.lines).toHaveLength(3);
    expect((await s.post(`/stock/counts/${count.id}/approve`)).body.error.message).toMatch(/Submit/);
    expect((await s.post(`/stock/counts/${count.id}/submit`)).body.error.message).toMatch(/at least one/);
    await s.ok(s.put(`/stock/counts/${count.id}/lines`, { lines: [{ productId: a.id, counted: 12 }, { productId: b.id, counted: 7 }] }));
    // sold or damaged while counting: the difference is applied to what is there now
    await s.ok(s.post("/stock/adjustments", { branchId: s.branch1, reason: "damaged", lines: [{ productId: a.id, qty: -1 }] }));
    await s.ok(s.post(`/stock/counts/${count.id}/submit`));
    await s.ok(s.post(`/stock/counts/${count.id}/approve`));
    expect((await s.level(a.id)).onHand).toBe(11);
    expect((await s.level(b.id)).onHand).toBe(7);
    expect((await s.level(c.id)).onHand).toBe(3); // not counted, not changed
    expect((await s.post(`/stock/counts/${count.id}/approve`)).body.error.code).toBe("version_conflict");
    expect((await s.verify()).ok).toBe(true);
  });
});

describe("who may do what", () => {
  it("keeps branch staff at their branch and costs away from cashiers", async () => {
    const p = await s.product({ opening: [{ branchId: s.branch1, qty: 5 }, { branchId: s.branch2, qty: 5 }] as never });
    const keeper = await memberClient(url, admin, s.tenantId, "role_inventory", [s.branch2]);
    expect((await s.post("/stock/adjustments", { branchId: s.branch1, reason: "lost", lines: [{ productId: p.id, qty: -1 }] }, newId(), keeper)).body.error.code).toBe("forbidden");
    await s.ok(s.post("/stock/adjustments", { branchId: s.branch2, reason: "lost", lines: [{ productId: p.id, qty: -1 }] }, newId(), keeper));
    const seen = (await keeper.get(s.path("/stock"))).body.levels;
    expect(seen.every((l: { branchId: string }) => l.branchId === s.branch2)).toBe(true);

    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await cashier.get(s.path(`/products/${p.id}`))).body.product.cost).toBeNull();
    expect((await cashier.get(s.path("/stock"))).body.levels[0].avgCost).toBeNull();
    expect((await s.post("/stock/adjustments", { branchId: s.branch1, reason: "lost", lines: [{ productId: p.id, qty: -1 }] }, newId(), cashier)).status).toBe(403);
    expect((await cashier.get(s.path("/purchases"))).status).toBe(403);
  });
});

describe("the ledger holds", () => {
  it("parallel receipts and adjustments of one product lose nothing", async () => {
    const p = await s.product({ opening: [{ branchId: s.branch1, qty: 100 }] as never });
    const q = await s.product({ opening: [{ branchId: s.branch1, qty: 100 }] as never });
    const jobs = Array.from({ length: 30 }, (_, i) =>
      i % 2
        ? s.grn(p.id, 3, 11_000)
        // both products, in opposite orders: the fixed lock order prevents deadlocks
        : s.post("/stock/adjustments", { branchId: s.branch1, reason: "damaged", lines: (i % 4 ? [p, q] : [q, p]).map((x) => ({ productId: x.id, qty: -2 })) }));
    const done = await Promise.all(jobs);
    expect(done.map((r) => r.status)).toEqual(done.map(() => 201));
    expect((await s.level(p.id)).onHand).toBe(100 + 15 * 3 - 15 * 2);
    expect((await s.level(q.id)).onHand).toBe(100 - 15 * 2);
    const numbers = (await s.get("/stock/adjustments")).body.map((a: { number: string }) => a.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect((await s.verify()).ok).toBe(true);
  });

  it("parallel write-offs can't take the same stock twice", async () => {
    const p = await s.product({ opening: [{ branchId: s.branch1, qty: 5 }] as never });
    const r = await Promise.all(Array.from({ length: 10 }, () => s.post("/stock/adjustments", { branchId: s.branch1, reason: "lost", lines: [{ productId: p.id, qty: -1 }] })));
    expect(r.filter((x) => x.status === 201)).toHaveLength(5);
    expect(r.filter((x) => x.body.error?.code === "out_of_stock")).toHaveLength(5);
    expect((await s.level(p.id)).onHand).toBe(0);
  });

  it("property: after a random sequence of changes, every level is the sum of its movements", async () => {
    const t = await stockShop(url, staff, admin);
    let seed = 20261215;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    const products = [
      await t.product(), await t.product({ opening: [{ branchId: t.branch1, qty: 20 }] as never }), await t.product({ nameEn: "Batch item", tracking: "batch" }), await t.product({ nameEn: "Serial item", tracking: "serial" }),
    ];
    const other = (b: string) => (b === t.branch1 ? t.branch2 : t.branch1);
    const tally: Record<string, number> = {};
    for (let i = 0; i < 120; i++) {
      const p = products[rnd(products.length)];
      const branchId = rnd(2) ? t.branch1 : t.branch2;
      const qty = 1 + rnd(6) + (p.tracking === "serial" ? 0 : rnd(4) / 4);
      const serials = (await t.stock()).serials.filter((x: any) => x.productId === p.id && x.branchId === branchId && x.status === "in_stock").map((x: any) => x.id);
      const batches = (await t.stock()).batches.filter((x: any) => x.productId === p.id && x.branchId === branchId);
      let r: { status: number };
      const op = ["grn", "adjust", "transfer", "count"][rnd(4)];
      if (op === "grn") {
        const extra = p.tracking === "batch" ? { batchNo: `B${rnd(4)}`, expiryDate: "2031-05-01" } : p.tracking === "serial" ? { serials: Array.from({ length: qty }, () => newId()) } : {};
        r = await t.grn(p.id, qty, 5_000 + rnd(9_000), extra, rnd(2) ? [{ label: "Van", amount: rnd(5_000) }] : [], branchId);
      } else if (op === "adjust") {
        const line = p.tracking === "serial" ? { qty: -Math.min(1, serials.length), serialIds: serials.slice(0, 1) } : p.tracking === "batch" ? { qty: -qty, batchId: batches[0]?.id } : { qty: rnd(2) ? qty : -qty };
        r = await t.post("/stock/adjustments", { branchId, reason: "correction", lines: [{ productId: p.id, ...line }] });
      } else if (op === "transfer") {
        const n = p.tracking === "serial" ? Math.min(2, serials.length) : qty;
        const tr = await t.post("/transfers", { fromBranchId: branchId, toBranchId: other(branchId), lines: [{ productId: p.id, qty: n, serialIds: serials.slice(0, n) }] });
        r = await t.post(`/transfers/${tr.body.id}/send`);
        if (r.status === 200) r = await t.post(`/transfers/${tr.body.id}/receive`, { lines: [{ index: 0, qty: Math.max(0, n - rnd(2)) }], lossReason: "lost on the way" });
      } else {
        const c = await t.post("/stock/counts", { branchId, scope: { kind: "all", label: "All" } });
        await t.put(`/stock/counts/${c.body.id}/lines`, { lines: c.body.lines.map((l: any) => ({ productId: l.productId, counted: Math.max(0, l.expected + rnd(5) - 2) })) });
        await t.post(`/stock/counts/${c.body.id}/submit`);
        r = await t.post(`/stock/counts/${c.body.id}/approve`);
      }
      expect([200, 201, 400, 409], JSON.stringify(r)).toContain(r.status);
      if (r.status < 300) tally[op] = (tally[op] ?? 0) + 1;
    }
    // the run really exercised everything
    expect(Object.keys(tally).sort()).toEqual(["adjust", "count", "grn", "transfer"]);
    expect(await t.verify()).toMatchObject({ ok: true, mismatches: [] });
    const { levels, serials } = await t.stock();
    expect(levels.every((l: { onHand: number }) => l.onHand >= 0)).toBe(true);
    for (const b of [t.branch1, t.branch2]) {
      const inStock = serials.filter((x: any) => x.productId === products[3].id && x.branchId === b && x.status === "in_stock").length;
      expect(levels.find((l: any) => l.productId === products[3].id && l.branchId === b)?.onHand ?? 0).toBe(inStock);
    }
  }, 120_000);

  it("history can't be changed, and the nightly check finds a level that drifted", async () => {
    const t = await stockShop(url, staff, admin);
    const p = await t.product({ opening: [{ branchId: t.branch1, qty: 5 }] as never });
    const c = await connect("app");
    await c.query("select set_config('app.tenant_id', $1, false)", [t.tenantId]);
    for (const sql of ["update stock_movements set qty = 9", "delete from stock_movements", "update grns set total = 0", "delete from stock_adjustments"]) await expect(c.query(sql)).rejects.toMatchObject({ code: "42501" });
    await c.end();

    const jobs = app.get(ShopJobs, { strict: false });
    expect((await jobs.verifyLedgers()).wrong).not.toContain(t.tenantId);
    await admin.query("update stock_levels set on_hand = 6 where product_id = $1", [p.id]);
    expect((await jobs.verifyLedgers()).wrong).toContain(t.tenantId);
    expect(await t.verify()).toMatchObject({ ok: false, mismatches: [{ productId: p.id, level: 6, movements: 5 }] });
    await admin.query("update stock_levels set on_hand = 5 where product_id = $1", [p.id]);
  });
});
