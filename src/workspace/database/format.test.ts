import { describe, expect, it } from "vitest";
import type { TableColumn } from "@devengine/contracts/database";
import { cellText, changes, fromLocal, listOrder, listToText, plain, size, textToList, toLocal } from "./format";

const col = (name: string, kind: TableColumn["kind"], more: Partial<TableColumn> = {}): TableColumn => ({ name, kind, type: "text", nullable: true, default: null, key: false, secret: false, edit: true, add: true, choices: null, ref: null, ...more });

describe("values of the database", () => {
  it("shows times in Dhaka and gives them back with their zone", () => {
    expect(toLocal("2026-12-16T18:30:00.123+00:00")).toBe("2026-12-17T00:30");
    expect(Date.parse(fromLocal("2026-12-17T00:30"))).toBe(Date.parse("2026-12-16T18:30:00Z"));
  });
  it("edits a list one entry a line", () => {
    expect(listToText('["vip","old, friend"]')).toBe("vip\nold, friend");
    expect(textToList("vip\n\n old, friend ")).toBe('["vip","old, friend"]');
    expect(textToList("")).toBe("[]");
  });
  it("sends only what changed, and not other spaces in JSON", () => {
    const cols = [col("name", "text"), col("rule", "json"), col("tags", "list"), col("note", "text")];
    expect(changes(cols, { name: "A", rule: '{"a": 1}', tags: "[]", note: null }, { name: "B", rule: '{\n  "a": 1\n}', tags: "[]", note: null })).toEqual({ values: { name: "B" }, before: { name: "A" } });
  });
  it("names empty, hidden and long values", () => {
    const d = () => "date", m = (p: number) => `৳${p / 100}`;
    expect(cellText(col("a", "text"), null, d, m)).toBe("—");
    expect(cellText(col("a", "text"), "", d, m)).toBe("(empty text)");
    expect(cellText(col("a", "text", { secret: true }), "", d, m)).toBe("hidden");
    expect(cellText(col("a", "money"), "12500", d, m)).toBe("৳125");
    expect(cellText(col("a", "uuid"), "01a27ed7-1d5a-7446-91a4-c44d6fb34f51", d, m)).toBe("…6fb34f51");
  });
  it("puts ids last, and leaves out secrets and the chosen shop", () => {
    const cols = [col("id", "uuid"), col("tenant_id", "uuid"), col("kind", "text"), col("token_hash", "text", { secret: true }), col("data", "json"), col("name", "text")];
    expect(listOrder(cols, true).map(c => c.name)).toEqual(["name", "kind", "data", "id"]);
    expect(listOrder(cols, false).map(c => c.name)).toContain("tenant_id");
  });
  it("reads like words", () => expect(["tenant_id", "tenants", "name_en", "vat_rate", "category_id", "sku", "position"].map(plain)).toEqual(["Shop", "Shops", "Name (English)", "VAT rate", "Category", "SKU", "Position"]));
  it("writes sizes", () => expect([size(0), size(8192), size(5 * 1024 ** 2)]).toEqual(["0 KB", "8 KB", "5.0 MB"]));
});
