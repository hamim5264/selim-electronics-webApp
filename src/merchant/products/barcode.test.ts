import { describe, expect, it } from "vitest";
import { code128Modules, code128Valid, code128Values, ean13CheckDigit, ean13Complete, ean13Modules, ean13Valid, generateEan13 } from "./barcode";

const str = (m: boolean[]) => m.map(b => (b ? "1" : "0")).join("");

describe("Code 128-B", () => {
  it("adds start B, a mod-103 checksum and stop", () => {
    // (104 + 1×33 + 2×34) % 103 = 102
    expect(code128Values("AB")).toEqual([104, 33, 34, 102, 106]);
  });
  it("produces 11 modules per symbol and a 13-module stop", () => {
    const m = code128Modules("SKU-0042");
    expect(m.length).toBe(11 * (8 + 2) + 13);
    expect(str(m).startsWith("11010010000")).toBe(true); // start B
    expect(str(m).endsWith("1100011101011")).toBe(true); // stop
  });
  it("rejects non-ASCII", () => {
    expect(code128Valid("নাপা")).toBe(false);
    expect(() => code128Values("")).toThrow();
  });
});

describe("EAN-13", () => {
  it("computes and validates the check digit", () => {
    expect(ean13CheckDigit("590123412345")).toBe(7);
    expect(ean13Valid("5901234123457")).toBe(true);
    expect(ean13Valid("5901234123458")).toBe(false);
    expect(ean13Complete("590123412345")).toBe("5901234123457");
    expect(ean13Complete("5901234123458")).toBeNull();
  });
  it("encodes 95 modules with guard bars", () => {
    const m = str(ean13Modules("5901234123457"));
    expect(m.length).toBe(95);
    expect(m.slice(0, 3)).toBe("101");
    expect(m.slice(45, 50)).toBe("01010");
    expect(m.slice(-3)).toBe("101");
    // first digit 5 → parity LGGLLG; digit 9 in L = 0001011
    expect(m.slice(3, 10)).toBe("0001011");
  });
  it("generates valid in-store codes", () => {
    for (let i = 0; i < 20; i++) expect(ean13Valid(generateEan13())).toBe(true);
  });
});
