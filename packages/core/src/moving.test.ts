import { describe, expect, it } from "vitest";
import { guessColumns, MOVING_EXAMPLES, MOVING_FIELDS, MOVING_KINDS, problemText, readNumber, readPhone, readRows } from "./moving.ts";

describe("moving in", () => {
  it("reads numbers and phones in both scripts, the way people type them", () => {
    expect(["১,২৫০", "৳ 1,250.50", "1250/-", "১২৫০ টাকা", "Tk. 99", "(300)", "", "-", "abc", "12-5"].map(readNumber)).toEqual([1250, 1250.5, 1250, 1250, 99, -300, null, null, NaN, NaN]);
    expect(["০১৭১২-৩৪৫৬৭৮", "1712345678", "+880 1712 345678", "01712345678 / 01812345678", "8801712345678", "0171234567", "02-9551234"].map(readPhone)).toEqual([...Array<string>(5).fill("+8801712345678"), null, null]);
  });
  it("finds the columns of its own examples, every one of them, in both languages", () => {
    for (const kind of MOVING_KINDS) for (const lang of ["en", "bn"] as const) {
      const [head, ...rows] = MOVING_EXAMPLES[kind][lang], map = guessColumns(kind, head);
      expect(Object.values(map).filter(i => i >= 0).sort((a, b) => a - b), `${kind} ${lang}`).toEqual(head.map((_, i) => i));
      expect(readRows(kind, rows, map).flatMap(r => r.problems), `${kind} ${lang}`).toEqual([]);
      for (const f of MOVING_FIELDS[kind]) if (f.required) expect(map[f.key]).toBeGreaterThanOrEqual(0);
    }
  });
  it("guesses longer headings, and never uses a column twice", () => {
    expect(guessColumns("customers", ["SL", "Customer Name *", "Mobile No. 1", "Total Due (Tk)", "বিবরণ"])).toMatchObject({ name: 1, phone: 2, due: 3, advance: -1, notes: -1 });
    expect(guessColumns("products", ["Item Name", "Sale Price", "Purchase Price"])).toMatchObject({ name: 0, price: 1, cost: 2, sku: -1 });
  });
  it("takes the advance off the due, and says what is wrong with a row", () => {
    const map = guessColumns("customers", ["name", "phone", "due", "advance"]);
    const rows = readRows("customers", [["রহিম", "০১৭১২৩৪৫৬৭৮", "১,০০০", "২৫০.৫০"], ["", "017", "x", ""], ["Karim", "1712345678", "", "100"], ["Nobody", "", "", ""]], map);
    expect(rows[0]).toEqual({ line: 2, title: "রহিম", row: { line: 2, name: "রহিম", phone: "+8801712345678", due: 74_950 }, problems: [] });
    expect(rows[1].problems.map(p => p.code)).toEqual(["phone_bad", "number_bad", "name_missing"]);
    expect(rows[2].problems).toEqual([{ code: "phone_repeats", v: "2" }]);
    expect(rows[3].problems).toEqual([{ code: "phone_missing" }]);
    expect(problemText({ code: "phone_repeats", v: "2" }, true)).toBe("একই নম্বর সারি 2-এ আছে");
  });
  it("reads products and stock: codes without blanks, quantities to three decimals, nothing below zero", () => {
    const head = ["sku", "barcode", "name", "price", "qty"];
    const [a, b] = readRows("products", [[" led 1 ", "৮৯৪ ১১০০", "Bulb", "180.555", "2.12345"], ["LED 1", "", "Again", "-5", ""]], guessColumns("products", head));
    expect(a.row).toEqual({ line: 2, sku: "led 1", barcode: "8941100", name: "Bulb", price: 18_056, qty: 2.123 });
    expect(b.problems.map(p => p.code)).toEqual(["below_zero", "code_repeats"]);
    expect(readRows("stock", [["", "", "", "", ""]], guessColumns("stock", head))[0].problems.map(p => p.code)).toEqual(["code_missing", "qty_missing"]);
  });
});
