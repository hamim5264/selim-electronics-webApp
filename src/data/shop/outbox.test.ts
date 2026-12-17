// Selling without a connection: what waits on this device, how it is sent, and that stock is never counted twice.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextResponse } from "@devengine/contracts/context";
import type { SaleInput } from "@devengine/contracts/sales";
import type { Tenant } from "../types";
import type { Product, ShopDb } from "./types";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
vi.mock("../../api/config", () => ({ apiOn: () => true, anyApi: () => true, API_BASE: "/api/v1" }));
const call = vi.fn<(method: string, path: string, body?: unknown, audience?: string, headers?: Record<string, string>) => Promise<unknown>>();
vi.mock("../../api/client", async original => ({ ...(await original<typeof import("../../api/client")>()), api: (...a: Parameters<typeof call>) => call(...a) }));

const { ApiError } = await import("../../api/client");
const { connectShop, patchShop, shopStatus } = await import("./connected");
const { outboxOf, raiseReceipts, readOutbox, setOutbox, takeOff, tillDb } = await import("./localDb");
const { dropFromOutbox, offlineLimit, queueSale, syncOutbox } = await import("./outbox");
const { shopStore } = await import("./store");

const tenant = {
  id: "t1", slug: "shop", name: "Shop", nameBn: "", vertical: "general", status: "active", planVersionId: "", addons: [], overrides: [], usage: {}, ownerName: "Owner", ownerPhone: "", district: "",
  branches: [{ id: "b1", nameEn: "Main", nameBn: "Main", kind: "store", district: "", isDefault: true }], registers: [{ id: "r1", name: "Counter 1", branchId: "b1", no: 3 }], createdAt: "2026-01-01T00:00:00.000Z",
} as unknown as Tenant;
const ctx = {
  tenant: { createdAt: tenant.createdAt }, member: { id: "m1", userId: "u1", roleId: "role_owner", isOwner: true, branchIds: null }, permissions: ["*"], effective: { features: ["pos.core"], paused: [], limits: {}, mode: "full", status: "active" }, viaSupport: false,
} as unknown as ContextResponse;
const product = { id: "p1", sku: "P1", nameEn: "Cable", nameBn: "", kind: "standard", tracking: "none", trackStock: true, unitId: "u", categoryId: null, brandId: null, price: 10_000, cost: 5_000, vatRate: 0, sdRate: 0, priceIncludesVat: true, archivedAt: null } as unknown as Product;
const level = () => shopStore.get(tenant).levels["p1|b1"]?.onHand;

let n = 0;
const sell = (qty = 1, at?: Date) => queueSale(tenant, {
  id: `sale-${++n}`, branchId: "b1", registerId: "r1", sessionId: null, customerId: null, cartDiscount: { kind: "fixed", value: 0 }, total: 10_000 * qty, approvals: [], approvedBy: null, capPct: 100, features: {}, cashier: { id: "m1", userId: "u1", name: "Rahim" },
  lines: [{ key: "k", productId: "p1", qty, unitPrice: 10_000, discount: { kind: "fixed", value: 0 } }], payments: [{ method: "cash", amount: 10_000 * qty }],
}, at);
const done = (b: SaleInput, onHand: number) => ({
  sale: { id: b.id, invoiceNo: `INV-${b.id}`, receiptNo: b.offline!.receiptNo, branchId: "b1", registerId: "r1", cashierId: "u1", cashierName: "Rahim", customerId: null, lines: [], payments: [], total: b.total, status: "completed", createdAt: b.offline!.soldAt, flags: [] },
  stock: { levels: [{ productId: "p1", branchId: "b1", onHand, avgCost: 5_000 }], batches: [] },
});
/** Answers of the server: stock reads give `onHand.now`, sales go through `sale`. */
const onHand = { now: 10 };
let sale: (b: SaleInput, headers: Record<string, string>) => unknown;
const key = (c: (typeof call.mock.calls)[number]) => c[4]?.["idempotency-key"];
const sent = () => call.mock.calls.filter(c => c[0] === "POST" && c[1].endsWith("/sales"));

beforeEach(async () => {
  call.mockReset();
  onHand.now = 10;
  sale = b => { onHand.now -= b.lines[0].qty; return done(b, onHand.now); };
  call.mockImplementation(async (method, path, body, _a, headers) => {
    if (method === "POST" && path.endsWith("/sales")) return sale(body as SaleInput, headers ?? {});
    if (path.includes("/pos/bootstrap")) throw new ApiError(503, "unavailable", "not in this test");
    if (path.endsWith("/stock")) return { levels: [{ productId: "p1", branchId: "b1", onHand: onHand.now, avgCost: 5_000 }], batches: [], serials: [] };
    if (path.includes("/customers?")) return { items: [], nextCursor: null };
    if (path.endsWith("/customer-groups") || path.endsWith("/promotions")) return [];
    if (path.includes("/register-sessions")) return { items: [], nextCursor: null };
    throw new Error(`unexpected ${method} ${path}`);
  });
  await tillDb().outbox.clear();
  await tillDb().counters.clear();
  setOutbox("t1", { rows: [], sending: false });
  connectShop(tenant, ctx, "Rahim");
  shopStatus(tenant).syncedAt = Date.now();
  patchShop(tenant, () => ({ products: [product], levels: { "p1|b1": { onHand: 10, avgCost: 5_000 } } as ShopDb["levels"], serials: [], batches: [] }));
});

describe("selling without a connection", () => {
  it("a sale of cartons keeps the unit and the carton's exact price, and takes the pieces off stock", async () => {
    patchShop(tenant, d => ({ levels: { ...d.levels, "p1|b1": { ...d.levels["p1|b1"], onHand: 100 } } }));
    const before = level()!;
    const pack = { unitId: "ctn", name: "Carton", nameBn: "", factor: 24, qty: 2, price: 240_001 };
    const made = await queueSale(tenant, {
      id: "sale-carton", branchId: "b1", registerId: "r1", sessionId: null, customerId: null, cartDiscount: { kind: "fixed", value: 0 }, total: 480_000, approvals: [], approvedBy: null, capPct: 100, features: {}, cashier: { id: "m1", userId: "u1", name: "Rahim" },
      lines: [{ key: "k", productId: "p1", qty: 48, unitPrice: 10_000, discount: { kind: "fixed", value: 0 }, pack }], payments: [{ method: "cash", amount: 480_000 }],
    });
    expect(made.lines[0].total).toBe(480_002); // the shop rounds the sale to whole taka, never the line
    expect(made.total).toBe(480_000);
    expect(made.lines[0]).toMatchObject({ qty: 48, pack: { qty: 2, price: 240_001 } });
    expect(level()).toBe(before - 48);
    expect((await readOutbox("t1"))[0].body.lines[0]).toMatchObject({ qty: 48, pack });
  });
  it("gives each sale its own receipt number and takes it off the stock here", async () => {
    const a = await sell(2), b = await sell();
    expect([a.invoiceNo, b.invoiceNo]).toEqual(["R3-0001", "R3-0002"]);
    expect(a.pending).toBe(true);
    expect(level()).toBe(7);
    setOutbox("t1", { rows: [] }); // a reload: memory is gone, the sales aren't
    expect((await readOutbox("t1")).map(r => r.sale.invoiceNo)).toEqual(["R3-0001", "R3-0002"]);
  });

  it("goes on after the numbers another browser used on this counter, and never back", async () => {
    await raiseReceipts("t1", { r1: 7 });
    expect((await sell()).invoiceNo).toBe("R3-0008");
    await raiseReceipts("t1", { r1: 2 });
    expect((await sell()).invoiceNo).toBe("R3-0009");
  });

  it("the same sale twice is one sale", async () => {
    const s = await sell();
    n--;
    expect(await sell()).toEqual(s);
    expect(outboxOf("t1").rows).toHaveLength(1);
  });

  it("stops after three days without the server", async () => {
    expect(offlineLimit(tenant)).toBeNull();
    const old = new Date(Date.now() - 73 * 3_600_000);
    shopStatus(tenant).syncedAt = old.getTime();
    expect(offlineLimit(tenant)).toMatch(/3 days/);
    await expect(sell()).rejects.toThrow(/3 days/);
  });
});

describe("sending what waits", () => {
  it("sends in the order of selling and ends with the server's stock", async () => {
    await sell(2);
    await sell();
    await syncOutbox(tenant);
    expect(sent().map(c => (c[2] as SaleInput).offline!.receiptNo)).toEqual(["R3-0001", "R3-0002"]);
    expect(sent().every(c => (c[2] as SaleInput).offline!.cashierId === "u1")).toBe(true);
    expect(outboxOf("t1").rows).toEqual([]);
    expect(await tillDb().outbox.count()).toBe(0);
    expect(level()).toBe(7);
    expect(shopStore.get(tenant).sales.map(s => s.invoiceNo)).toContain(`INV-sale-${n}`);
  });

  it("goes again with the same key when the line drops halfway", async () => {
    await sell();
    const ok = sale;
    sale = () => { throw new ApiError(0, "network", "down"); };
    await syncOutbox(tenant);
    expect(outboxOf("t1").rows[0].error).toBeNull();
    expect(level()).toBe(9);
    sale = ok;
    await syncOutbox(tenant);
    expect(new Set(sent().map(key)).size).toBe(1);
    expect(outboxOf("t1").rows).toEqual([]);
    expect(level()).toBe(9);
  });

  it("keeps a refused sale with its reason and goes on with the next", async () => {
    await sell();
    await sell(3);
    const ok = sale;
    sale = (b, h) => { if (b.lines[0].qty === 1) throw new ApiError(400, "validation_failed", "This product was removed."); return ok(b, h); };
    await syncOutbox(tenant);
    expect(outboxOf("t1").rows.map(r => r.error)).toEqual(["This product was removed."]);
    expect(level()).toBe(6); // 3 sent, 1 still waiting
    await syncOutbox(tenant); // refused ones wait for "try again"
    expect(sent()).toHaveLength(2);
    sale = ok;
    await syncOutbox(tenant, true);
    expect(outboxOf("t1").rows).toEqual([]);
    expect(level()).toBe(6);
  });

  it("only a refused sale can be dropped, and its stock comes back", async () => {
    const s = await sell();
    await dropFromOutbox(tenant, s.id);
    expect(outboxOf("t1").rows).toHaveLength(1);
    sale = () => { throw new ApiError(400, "validation_failed", "no"); };
    await syncOutbox(tenant);
    await dropFromOutbox(tenant, s.id);
    expect(outboxOf("t1").rows).toEqual([]);
    expect(level()).toBe(10);
  });
});

it("takes a waiting sale off stock, batches and serials", () => {
  const d = takeOff({ levels: { "p|b": { onHand: 5, avgCost: 1 } }, batches: [{ id: "x", qty: 3 }], serials: [{ id: "s1" }, { id: "s2" }] } as unknown as ShopDb, { levels: { "p|b": 1.5 }, batches: { x: 1 }, serials: ["s1"] });
  expect([d.levels!["p|b"].onHand, d.batches![0].qty, d.serials!.map(s => s.id)]).toEqual([3.5, 2, ["s2"]]);
});
