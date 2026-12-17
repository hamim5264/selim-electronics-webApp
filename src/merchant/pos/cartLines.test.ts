import { describe, expect, it } from "vitest";
import type { CartLine, Customer, Product, ShopDb } from "../../data/shop/types";
import { lookupCode } from "../kit";
import { firstRow, inUnit, leftOf, rowAmount, buyBody } from "../purchases/BuyLine";
import { packsWrong } from "../products/ProductExtras";
import { moved, photoOf, shotsFrom } from "../products/PhotoCard";
import { readyChart } from "../products/SizeCharts";
import { buildRows } from "../products/Import";
import { draftOf, levelOf, levelWrong } from "../customers/DealerLevel";
import { levelProblems, packsOf, problemKey, repriceLines, switchUnit, withCount } from "./cartLines";
import { bannersOf, linesShown, payShown } from "./display/shown";

const soap = { id: "soap", nameEn: "Soap", sku: "SOAP", barcode: "111", kind: "standard", tracking: "none", unitId: "pc", price: 5_000, cost: 4_167, packs: [{ unitId: "ctn", factor: 24, price: 110_000, barcode: "222", buyDefault: true }, { unitId: "dz", factor: 12 }] } as unknown as Product;
const db = {
  products: [soap], customerGroups: [{ id: "g", name: "Dealer A", nameBn: "", priceListId: "pl", level: { minOrder: 100_000, rules: [{ productId: "soap", minQty: 12, step: 6 }], suggest: null } }],
  units: [{ id: "pc", name: "pcs", nameBn: "পিস", base: true, decimals: 0, conversions: [] }, { id: "ctn", name: "Carton", nameBn: "কার্টন", decimals: 0, conversions: [] }, { id: "dz", name: "Dozen", nameBn: "ডজন", decimals: 0, conversions: [] }],
  priceLists: [{ id: "pl", name: "Dealer", nameBn: "", kind: "dealer", prices: { soap: 4_000 } }], serials: [], categories: [], settings: { vat: { status: "none", defaultRate: 0, pricesIncludeVat: true }, scale: { enabled: false } },
} as unknown as ShopDb;
const line = (qty: number): CartLine => ({ key: "k", productId: "soap", qty, unitPrice: 5_000, listPrice: 5_000, discount: { kind: "fixed", value: 0 } });
const reprice = (l: CartLine, c: Customer | null = null) => repriceLines(db, [l], c, true, true)[0];

describe("cartons at the till", () => {
  it("48 pieces become 2 cartons at the carton's price, and back", () => {
    const two = reprice(switchUnit(db, soap, line(48), "ctn"));
    expect(two).toMatchObject({ qty: 48, pack: { qty: 2, factor: 24, price: 110_000 } });
    expect(reprice(withCount(two, 3))).toMatchObject({ qty: 72, pack: { qty: 3 } });
    const back = reprice(switchUnit(db, soap, two, null));
    expect(back.pack).toBeUndefined();
    expect(back).toMatchObject({ qty: 2, unitPrice: 5_000 });
  });
  it("without its own price a dozen costs 12 pieces, and a dealer pays the cheaper of the two", () => {
    expect(reprice(switchUnit(db, soap, line(1), "dz")).pack!.price).toBe(60_000);
    expect(reprice(switchUnit(db, soap, line(1), "ctn"), { groupId: "g" } as Customer).pack!.price).toBe(96_000);
  });
  it("a serial number belongs to one piece; a unit that went away leaves the pieces", () => {
    expect(packsOf({ ...soap, tracking: "serial" })).toEqual([]);
    const two = reprice(switchUnit(db, soap, line(48), "ctn"));
    const [left] = repriceLines({ ...db, products: [{ ...soap, packs: [] }] }, [two], null, true, true);
    expect(left).toMatchObject({ qty: 48, unitPrice: 5_000 });
    expect(left.pack).toBeUndefined();
  });
  it("the carton's barcode rings a carton, the product's a piece", () => {
    expect(lookupCode(db, "222")).toMatchObject({ product: { id: "soap" }, unitId: "ctn" });
    expect(lookupCode(db, "111")!.unitId).toBeUndefined();
  });
});

describe("dealer levels at the till", () => {
  const dealer = { groupId: "g" } as Customer;
  it("says which minimum or step a sale misses", () => {
    expect(levelProblems(db, dealer, [line(5)], 20_000).map(p => p.code)).toEqual(["min_qty", "min_order"]);
    expect(levelProblems(db, dealer, [line(20)], 120_000)).toMatchObject([{ code: "step", next: 24 }]);
    expect(levelProblems(db, dealer, [line(24)], 120_000)).toEqual([]);
    expect(levelProblems(db, null, [line(1)], 1)).toEqual([]);
  });
  it("an approval is for the quantity it was given for", () => {
    const [a] = levelProblems(db, dealer, [line(5)], 200_000), [b] = levelProblems(db, dealer, [line(4)], 200_000);
    expect(problemKey(a)).not.toBe(problemKey(b));
  });
  it("the editor keeps a level as it was", () => {
    const level = { minOrder: 5, rules: [{ productId: "soap", minQty: 12, step: 6 }, { productId: "x", minQty: 2, step: undefined }], suggest: { months: 3, spent: 9 } };
    expect(levelOf(draftOf(level))).toEqual(level);
    expect(levelWrong({ ...draftOf(level), rules: [{ productId: "soap", min: "", step: "" }] })).not.toBeNull();
  });
});

describe("buying by the carton", () => {
  it("the bill is cartons × the carton's cost, to the paisa", () => {
    const row = { ...inUnit({ qty: 72, cost: 1 }, soap, "ctn") };
    const bill = { ...row, pack: { ...row.pack!, cost: 100_001 } };
    expect(rowAmount(bill)).toBe(300_003);
    expect(buyBody(bill).pack).toEqual({ unitId: "ctn", qty: 3, cost: 100_001 });
  });
  it("starts in the unit marked for buying; what is left stays in cartons while whole ones are left", () => {
    expect(firstRow(soap, 1).pack).toMatchObject({ unitId: "ctn", qty: 1 });
    const pack = { unitId: "ctn", factor: 24, cost: 100_000 };
    expect(leftOf({ qty: 72, receivedQty: 24, cost: 4_167, pack })).toMatchObject({ qty: 48, pack: { qty: 2, cost: 100_000 } });
    expect(leftOf({ qty: 72, receivedQty: 30, cost: 4_167, pack }).pack).toBeUndefined();
  });
});

describe("product setup", () => {
  it("checks the other units in both languages", () => {
    const base = { unitId: "pc", decimals: 0 };
    expect(packsWrong(soap.packs, base, "111")).toBeNull();
    expect(packsWrong(soap.packs, base, "222")).not.toBeNull();
    const zero = packsWrong([{ unitId: "ctn", factor: 0 }], base)!;
    expect(zero[1]).not.toBe(zero[0]);
  });
  it("photos are one list with the cover first", () => {
    const list = shotsFrom({ imageId: "a", img: "a.webp", gallery: [{ id: "b", image: null }, { id: "c", image: { sm: "c", md: "c", lg: "c" } }] });
    expect(list.map(s => s.id)).toEqual(["a", "b", "c"]);
    const next = photoOf(moved(list, 0, 1));
    expect([next.imageId, next.gallery!.map(g => g.id)]).toEqual(["b", ["a", "c"]]);
    expect(photoOf([])).toEqual({ img: undefined, imageId: null, gallery: [] });
  });
  it("a size chart needs headings and a size in each row; empty rows go", () => {
    const c = { name: "Shirt", nameBn: "", unit: "inch" as const, columns: ["Size", "Chest"], rows: [["M", "40"], ["", ""]] };
    expect(readyChart(c)!.rows).toEqual([["M", "40"]]);
    expect(readyChart({ ...c, columns: ["Size", ""] })).toBeNull();
    expect(readyChart({ ...c, rows: [["", "40"]] })).toBeNull();
  });
  it("import reads the other unit and medicine columns", () => {
    const cols = ["nameEn", "price", "packUnit", "packQty", "packPrice", "packBarcode", "generic", "prescription"];
    const map = Object.fromEntries(cols.map((c, i) => [c, i])) as Parameters<typeof buildRows>[2];
    const [ok, bad, taken] = buildRows(db, [["Napa", "2", "Carton", "২৪", "40", "999", "Paracetamol", "Yes"], ["Ace", "2", "Carton", "", "", "", "", ""], ["Fast", "2", "Carton", "10", "", "222", "", ""]], map, en => en);
    expect(ok.errors).toEqual([]);
    expect(ok.extra).toMatchObject({ packUnit: "Carton", packQty: 24, packPrice: 4_000, packBarcode: "999", generic: "Paracetamol", prescription: true });
    expect(bad.errors).toHaveLength(1);
    expect(taken.errors).toHaveLength(1);
  });
});

describe("the customer's screen", () => {
  it("shows cartons, savings and where to pay", () => {
    const two = reprice(switchUnit(db, soap, line(48), "ctn"));
    const priced = { lines: [{ lineDiscount: 1_000, promoDiscount: 500, total: 218_500 }] } as unknown as Parameters<typeof linesShown>[1];
    expect(linesShown([two], priced, { nameOf: () => "Soap", pieceOf: () => "pcs", bn: false, num: n => n })).toEqual([{ key: "k", name: "Soap", qty: "2 Carton (48 pcs)", price: 110_000, total: 218_500, off: 1_500 }]);
    const s = { pay: { wallets: { bkash: { number: "01700000000" } } }, payments: { qrImage: "/qr.png" } } as unknown as Parameters<typeof payShown>[1];
    expect(payShown([{ method: "bkash", amount: 5 }, { method: "bangla_qr", amount: 5 }, { method: "cash", amount: 5 }, { method: "nagad", amount: 0 }], s)).toEqual([
      { method: "bkash", amount: 5, number: "01700000000", qr: null }, { method: "bangla_qr", amount: 5, number: null, qr: "/qr.png" }, { method: "cash", amount: 5, number: null, qr: null }]);
  });
  it("idle pictures are the website's banners, each once, never a hidden one", () => {
    expect(bannersOf({ home: [{ settings: { image: "/a.webp" } }, { hidden: true, settings: { image: "/b.webp" } }, { blocks: [{ image: "/a.webp" }, { image: "javascript:x" }] }] })).toEqual(["/a.webp"]);
    expect(bannersOf(null)).toEqual([]);
  });
});
