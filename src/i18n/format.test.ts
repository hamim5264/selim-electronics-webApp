import { describe, expect, it } from "vitest";
import { formatDate, formatMoney, formatMoneyShort, formatNumber, groupIndian, normalizeBdPhone, toAsciiDigits, toBnDigits } from "./format";

describe("Bangladesh formatting", () => {
  it("groups by lakh and crore", () => {
    expect(groupIndian("999")).toBe("999");
    expect(groupIndian("1000")).toBe("1,000");
    expect(groupIndian("100000")).toBe("1,00,000");
    expect(groupIndian("12345678")).toBe("1,23,45,678");
    expect(formatNumber(-125000)).toBe("-1,25,000");
  });
  it("formats paisa as taka", () => {
    expect(formatMoney(12500000)).toBe("৳1,25,000");
    expect(formatMoney(12345)).toBe("৳123.45");
    expect(formatMoney(12500000, { digits: "bn" })).toBe("৳১,২৫,০০০");
    expect(formatMoney(100, { decimals: 2 })).toBe("৳1.00");
  });
  it("short money", () => {
    expect(formatMoneyShort(2_000_000_00)).toBe("৳20L");
    expect(formatMoneyShort(3_45_00_000_00)).toBe("৳3.45Cr");
    expect(formatMoneyShort(85000)).toBe("৳850");
  });
  it("converts digits both ways", () => {
    expect(toBnDigits("2026")).toBe("২০২৬");
    expect(toAsciiDigits("০১৭১১")).toBe("01711");
  });
  it("normalises BD phone numbers", () => {
    expect(normalizeBdPhone("01711-000001")).toBe("+8801711000001");
    expect(normalizeBdPhone("+8801911000003")).toBe("+8801911000003");
    expect(normalizeBdPhone("০১৮১১০০০০০২")).toBe("+8801811000002");
    expect(normalizeBdPhone("0123")).toBeNull();
    expect(normalizeBdPhone("01211000000")).toBeNull();
  });
  it("formats dates DD/MM/YYYY in Dhaka time", () => {
    expect(formatDate("2026-12-09T20:30:00Z")).toBe("10/12/2026"); // 02:30 next day in Dhaka
  });
});
