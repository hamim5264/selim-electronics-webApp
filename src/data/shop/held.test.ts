// Held sales: on the server for every counter, on this device without a connection, never twice.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tenant } from "../types";
import type { CartLine } from "./types";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
vi.mock("../../api/config", () => ({ apiOn: () => true, anyApi: () => true, API_BASE: "/api/v1" }));
let online = true;
vi.mock("../../api/online", async original => ({ ...(await original<typeof import("../../api/online")>()), isOnline: () => online }));
const call = vi.fn<(method: string, path: string, body?: unknown) => Promise<unknown>>();
vi.mock("../../api/client", async original => ({ ...(await original<typeof import("../../api/client")>()), api: (m: string, p: string, b?: unknown) => call(m, p, b) }));

const { ApiError } = await import("../../api/client");
const { holdSale, takeHeld, uploadHeld, removeHeld } = await import("./held");
const { shopStore } = await import("./store");

const tenant = { id: "th", slug: "shop", name: "Shop", nameBn: "", vertical: "general", status: "active", addons: [], overrides: [], usage: {}, ownerName: "Owner", branches: [{ id: "b1", nameEn: "Main", nameBn: "", isDefault: true }], registers: [{ id: "r1", name: "C1", branchId: "b1", no: 1 }], createdAt: "2026-01-01T00:00:00.000Z" } as unknown as Tenant;
const ID = "0190b1a2-0000-7000-8000-000000000001";
const line: CartLine = { key: "k", productId: "p1", qty: 48, unitPrice: 4_583, discount: { kind: "fixed", value: 0 }, pack: { unitId: "ctn", name: "Carton", factor: 24, qty: 2, price: 110_000 } };
const hold = (id = ID) => holdSale(tenant, { id, branchId: "b1", registerId: "r1", customerId: null, lines: [line], cartDiscount: { kind: "fixed", value: 0 }, note: "Karim", total: 220_000 });
const held = () => shopStore.get(tenant).held;
const posts = () => call.mock.calls.filter(c => c[0] === "POST" && c[1].endsWith("/held-sales"));
const view = (b: { id: string; branchId: string; cart: unknown; total: number }) => ({ id: b.id, branchId: b.branchId, registerId: "r1", customerId: null, label: "Karim", cart: b.cart, total: b.total, by: "Rahim", at: "2026-12-17T00:00:00.000Z", expiresAt: "2026-12-24T00:00:00.000Z" });
const lost = () => new ApiError(0, "network", "no answer");

beforeEach(() => {
  online = true;
  kept.clear();
  call.mockReset();
  call.mockImplementation(async (m, p, b) => {
    if (p.includes("/held-sales")) return m === "POST" && p.endsWith("/held-sales") ? view(b as never) : m === "GET" ? [] : undefined;
    throw new Error(`unexpected ${m} ${p}`);
  });
  shopStore.update(tenant, d => ({ ...d, held: [] }));
});

describe("held sales", () => {
  it("with a connection it goes to the server, cartons and all", async () => {
    expect(await hold()).toBe(true);
    expect(held()).toEqual([]);
    expect(posts()[0][2]).toMatchObject({ id: ID, branchId: "b1", label: "Karim", total: 220_000, cart: { lines: [{ pack: { qty: 2, price: 110_000 } }] } });
  });
  it("without one it waits here and goes up once, with the same id", async () => {
    online = false;
    expect(await hold()).toBe(false);
    expect(held()).toHaveLength(1);
    expect(call).not.toHaveBeenCalled();
    online = true;
    expect(await uploadHeld(tenant)).toBe(1);
    expect(await uploadHeld(tenant)).toBe(0);
    expect(posts().map(c => (c[2] as { id: string }).id)).toEqual([ID]);
    expect(held()).toEqual([]);
  });
  it("a lost answer keeps it here; the same id goes up again", async () => {
    call.mockRejectedValueOnce(lost());
    expect(await hold()).toBe(false);
    expect(held()[0]).toMatchObject({ id: ID, tried: true });
    expect(await uploadHeld(tenant)).toBe(1);
    expect(posts()).toHaveLength(2);
  });
  it("taken here while the server may have it: the server is asked first, and an offline take is removed there later", async () => {
    call.mockRejectedValueOnce(lost());
    await hold();
    call.mockRejectedValueOnce(lost());
    expect((await takeHeld(tenant, held()[0], "r1")).lines).toHaveLength(1);
    expect(held()).toEqual([]);
    await uploadHeld(tenant);
    expect(call.mock.calls.filter(c => c[0] === "DELETE").map(c => c[1])).toEqual([expect.stringContaining(`/held-sales/${ID}`)]);
    expect(posts()).toHaveLength(1);
  });
  it("another counter was first: this one is told so and gets nothing", async () => {
    call.mockRejectedValueOnce(lost());
    await hold();
    call.mockRejectedValueOnce(new ApiError(409, "version_conflict", "Somebody took it"));
    await expect(takeHeld(tenant, held()[0], "r1")).rejects.toThrow("Somebody took it");
    expect(held()).toEqual([]);
  });
  it("a sale the server refuses stays on this device until somebody removes it", async () => {
    online = false;
    await hold();
    online = true;
    call.mockRejectedValueOnce(new ApiError(403, "forbidden", "no"));
    expect(await uploadHeld(tenant)).toBe(0);
    expect(held()).toHaveLength(1);
    await removeHeld(tenant, held()[0]);
    expect(held()).toEqual([]);
  });
});
