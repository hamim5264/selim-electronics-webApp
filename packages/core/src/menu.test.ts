import { describe, expect, it } from "vitest";
import { DEFAULT_MENU, inMenu, MENU_PARTS, SIMPLE_ITEMS } from "./menu";

describe("the owner's menu", () => {
  it("shows everything until something is put away", () => {
    expect(MENU_PARTS.flatMap(p => p.items).every(i => inMenu(DEFAULT_MENU, i) && inMenu(undefined, i))).toBe(true);
  });
  it("puts away every page of a part, and nothing else", () => {
    const m = { simple: false, hidden: ["online", "vat"] };
    expect(["orders", "unfinished", "online-store", "vat"].map(i => inMenu(m, i))).toEqual([false, false, false, false]);
    expect(["delivery", "khata", "sales", "reports"].every(i => inMenu(m, i))).toBe(true);
  });
  it("keeps the simple pages and the way back in Simple mode", () => {
    const m = { simple: true, hidden: ["khata"] };
    expect([...SIMPLE_ITEMS, "settings", "billing", "help", "notifications"].every(i => inMenu(m, i))).toBe(true);
    expect(["sales", "orders", "staff", "inventory", "vat"].some(i => inMenu(m, i))).toBe(false);
  });
  it("never puts away Home, Settings or the plan", () => {
    const m = { simple: false, hidden: [...MENU_PARTS.map(p => p.key), "dashboard", "settings"] };
    expect(["dashboard", "settings", "billing", "pos", "products"].every(i => inMenu(m, i))).toBe(true);
  });
  it("names each part and each page once", () => {
    const items = MENU_PARTS.flatMap(p => p.items);
    expect(new Set(items).size).toBe(items.length);
    expect(new Set(MENU_PARTS.map(p => p.key)).size).toBe(MENU_PARTS.length);
  });
});
