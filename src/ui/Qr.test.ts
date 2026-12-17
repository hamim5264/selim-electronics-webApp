import { describe, expect, it } from "vitest";
import { qr } from "./Qr";

// The codes were read back with a real scanner when this was written; the sums below keep them as they were.
const sum = (rows: boolean[][]) => rows.flat().reduce((h, on) => ((h * 31) ^ (on ? 1 : 2)) >>> 0, 7);
describe("QR codes", () => {
  it("grow with the text, and give up when it is too long", () => {
    expect(qr("hi")!.length).toBe(21);
    expect(qr("k".repeat(120))!.length).toBe(45);
    expect(qr("k".repeat(287))!.length).toBe(65);
    expect(qr("k".repeat(288))).toBeNull();
  });
  it("stay the same", () => {
    expect([sum(qr("hi")!), sum(qr("otpauth://totp/DevEngine:a@b.c?secret=JBSWY3DPEHPK3PXP&issuer=DevEngine")!), sum(qr("k".repeat(250))!)]).toMatchInlineSnapshot(`
      [
        1685880909,
        2874956887,
        4088296008,
      ]
    `);
  });
});
