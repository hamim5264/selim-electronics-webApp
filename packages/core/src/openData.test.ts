import { describe, expect, it } from "vitest";
import { DEFAULT_MENU, inMenu, MENU_PARTS } from "./menu.ts";
import { API_SCOPES, MAX_TRIES, nextTry, SCOPE_PERMISSIONS } from "./openData.ts";
import { ALL_PERMISSIONS } from "./team/permissions.ts";

describe("menu", () => {
  it("hides only what was put away, and simple mode keeps seven pages and the way back", () => {
    expect(inMenu(undefined, "khata")).toBe(true);
    expect(inMenu(DEFAULT_MENU, "gift-cards")).toBe(true);
    const some = { simple: false, hidden: ["cards", "khata"] };
    expect(["gift-cards", "loyalty", "khata", "customers", "products"].map(i => inMenu(some, i))).toEqual([false, false, false, true, true]);
    const simple = { simple: true, hidden: ["khata"] };
    expect(["dashboard", "pos", "products", "khata", "customers", "expenses", "reports", "settings", "billing", "help"].every(i => inMenu(simple, i))).toBe(true);
    expect(["sales", "inventory", "orders", "staff", "vat"].some(i => inMenu(simple, i))).toBe(false);
  });
  it("puts a page in one part only", () => {
    const items = MENU_PARTS.flatMap(p => p.items);
    expect(new Set(items).size).toBe(items.length);
  });
});
describe("open data", () => {
  it("knows every right a key can have, and never gives costs or profit", () => {
    for (const s of API_SCOPES) for (const p of SCOPE_PERMISSIONS[s]) expect(ALL_PERMISSIONS).toContain(p);
    const all = new Set(Object.values(SCOPE_PERMISSIONS).flat());
    for (const p of ["reports.profit.view", "purchases.view", "products.edit"]) expect(all.has(p)).toBe(false);
  });
  it("waits longer each time, then gives up", () => {
    const now = new Date("2026-12-16T00:00:00Z"), waits = Array.from({ length: MAX_TRIES }, (_, i) => nextTry(i + 1, now));
    expect(waits.at(-1)).toBeNull();
    const ms = waits.slice(0, -1).map(d => d!.getTime());
    expect(ms).toEqual([...ms].sort((a, b) => a - b));
    expect(ms[0] - now.getTime()).toBe(60_000);
  });
});
