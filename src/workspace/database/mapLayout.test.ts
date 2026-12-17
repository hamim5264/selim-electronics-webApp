import { describe, expect, it } from "vitest";
import { allBranches, areaId, cleanLinks, curve, fit, mapLayout, parents, pathTo, ROOT, treeLayout, type Layout } from "./mapLayout";

const t = (name: string, group: string) => ({ name, group, rows: 0 });
const tables = [t("tenants", "Shops"), t("branches", "Shops"), t("products", "Stock"), t("categories", "Stock"), t("bundle_items", "Stock"), t("sales", "Sales"), t("sale_lines", "Sales"), t("returns", "Sales"), t("return_lines", "Sales"), t("loop_a", "Loop"), t("loop_b", "Loop")];
const links = cleanLinks([["branches", "tenants"], ["products", "tenants"], ["products", "categories"], ["categories", "categories"], ["bundle_items", "products"], ["bundle_items", "products"], ["sale_lines", "sales"], ["sale_lines", "products"], ["returns", "sales"], ["return_lines", "returns"], ["loop_a", "loop_b"], ["loop_b", "loop_a"]].map(([from, to]) => ({ from, to })));
const overlap = (l: Layout) => { const s = [...l.spots.values()]; return s.flatMap((a, i) => s.slice(i + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map(b => `${a.id} on ${b.id}`)); };

describe("the picture of the database", () => {
  it("hangs a table under the one it belongs to, in its own area", () => {
    const p = parents(tables, links);
    expect([p.get("sale_lines"), p.get("return_lines"), p.get("products"), p.get("branches")]).toEqual(["sales", "returns", "categories", undefined]);
    expect([p.get("loop_a"), p.get("loop_b")].filter(Boolean)).toHaveLength(1); // a circle is opened somewhere
  });
  it("shows every table once, and none on top of another", () => {
    for (const l of [mapLayout(tables, 2), mapLayout(tables, 5), treeLayout(tables, links, allBranches(tables, links))]) {
      expect(tables.filter(x => !l.spots.has(x.name))).toEqual([]);
      expect(overlap(l)).toEqual([]);
    }
  });
  it("opens branch by branch", () => {
    const shut = treeLayout(tables, links, new Set());
    expect([...shut.spots.keys()].sort()).toEqual([ROOT, ...["Loop", "Sales", "Shops", "Stock"].map(areaId)].sort());
    expect(shut.spots.get(areaId("Sales"))?.closed).toBe(4);
    const some = treeLayout(tables, links, new Set(pathTo("return_lines", tables, links)));
    expect(some.spots.has("return_lines")).toBe(true);
    expect(some.spots.has("products")).toBe(false);
    expect(some.spots.get(areaId("Sales"))?.side).toBe(shut.spots.get(areaId("Sales"))?.side);
  });
  it("fits places into the window", () => {
    const v = fit([{ x: 0, y: 0, w: 1000, h: 100 }], 580, 400);
    expect(v.k).toBeCloseTo(0.5);
    expect(v.x).toBeCloseTo(40);
  });
  it("draws from side to side", () => {
    expect(curve({ x: 0, y: 0, w: 10, h: 10 }, { x: 110, y: 0, w: 10, h: 10 })).toMatch(/^M10,5 .* 110,5$/);
    expect(curve({ x: 110, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 })).toMatch(/^M110,5 .* 10,5$/);
  });
});
