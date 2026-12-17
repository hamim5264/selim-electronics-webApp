import { describe, expect, it } from "vitest";
import { DEFAULT_NOTICE_PREFS as P, audienceOf, bigDiscount, khataDueNotice, lowStockNotice, noticeAudience, noticeOn, usageNotice, varianceNotice } from "./notices.ts";

const at = (s: string) => new Date(`${s}:00+06:00`);
describe("notices", () => {
  it("who hears what depends on the owner, the manager role or the right to change settings", () => {
    expect(audienceOf({ owner: true, roleId: "role_owner", can: () => true })).toBe("owner");
    expect(audienceOf({ owner: false, roleId: "role_manager", can: () => false })).toBe("manager");
    expect(audienceOf({ owner: false, roleId: "custom", can: (p) => p === "settings.manage" })).toBe("manager");
    expect(audienceOf({ owner: false, roleId: "role_cashier", can: () => false })).toBe("none");
    expect(noticeAudience(P, "large_discount", "manager")).toBe(false);
    expect(noticeAudience(P, "void", "manager")).toBe(true);
    expect(noticeAudience(P, "void", "none")).toBe(false);
    expect(noticeOn({ ...P, rules: { ...P.rules, void: { to: [], channels: ["in_app"] } } }, "void")).toBe(false);
  });
  it("a discount counts from the shop's own percent on", () => {
    expect(bigDiscount(P, { subtotal: 100_000, discount: 14_999 })).toBe(0);
    expect(bigDiscount(P, { subtotal: 100_000, discount: 15_000 })).toBe(15);
    expect(bigDiscount(P, { subtotal: 0, discount: 0 })).toBe(0);
  });
  it("keys: low stock once a Dhaka day, khata once a week, limits at 80% and 100% once a month", () => {
    expect(lowStockNotice(1, [{ en: "Fan" }], at("2026-12-09T23:59")).key).not.toBe(lowStockNotice(1, [{ en: "Fan" }], at("2026-12-10T00:01")).key);
    expect(khataDueNotice(2, 100, 30, at("2026-12-09T10:00")).key).toBe(khataDueNotice(3, 200, 30, at("2026-12-09T22:00")).key);
    const u = { key: "limit.staff", label: "Staff", labelBn: "স্টাফ", max: 10 };
    expect(new Set([usageNotice({ ...u, used: 8 }, at("2026-12-09T10:00")), usageNotice({ ...u, used: 9 }, at("2026-12-19T10:00")), usageNotice({ ...u, used: 10 }, at("2026-12-19T10:00"))].map((n) => n.key)).size).toBe(2);
  });
  it("says whether the drawer is over or short", () => {
    expect(varianceNotice({ id: "1", number: "S1", variance: -5_000 }).title).toBe("Cash short by ৳50");
    expect(varianceNotice({ id: "1", number: "S1", variance: 5_000 }).title).toBe("Cash over by ৳50");
  });
});
