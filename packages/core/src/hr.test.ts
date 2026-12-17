// What the web app's fixtures (src/data/shop/hr.test.ts) don't cover: when an empty day counts as absent, corrections,
// leaving and joining in the middle of a month, and that nobody is ever paid less than nothing.
import { describe, expect, it } from "vitest";
import { checkAdvance, checkDecision, checkLeave, checkPayrollMonth, clockStep, computeLine, dayState, editDay, emptyHr, leaveBalance, monthSummary, type Hr } from "./hr.ts";

const at = (day: string, hm: string) => new Date(`${day}T${hm}:00+06:00`);
const hr = (more: Partial<Hr["hr"]> = {}): Hr => ({ hr: { ...emptyHr(), ...more } });
const pay = (more: object = {}) => ({ memberId: "a", baseSalary: 2_600_000, allowances: [], mealEligible: false, payMethod: "cash" as const, ...more });
const A = { id: "a", name: "Arif" };

describe("days", () => {
  it("before attendance was kept, or before somebody joined, nobody was absent", () => {
    expect(dayState(hr(), "a", "2026-11-02", "2026-12-09")).toBe("absent");
    expect(dayState(hr({ since: "2026-11-10" }), "a", "2026-11-02", "2026-12-09")).toBe("upcoming");
    expect(dayState(hr({ since: "2026-11-10" }), "a", "2026-11-11", "2026-12-09")).toBe("absent");
    expect(dayState(hr({ since: "2026-01-01", joined: { a: "2026-11-15" } }), "a", "2026-11-11", "2026-12-09")).toBe("upcoming");
    expect(dayState(hr({ since: "2026-01-01", joined: { a: "2026-11-15" } }), "a", "2026-11-11", "2026-12-09", "2026-11-01")).toBe("absent"); // the joining date that was typed in wins
  });

  it("a day at the edge of midnight belongs to the Dhaka day", () => {
    const s = emptyHr().settings;
    expect(editDay(null, { date: "2026-12-10", status: "absent" }, new Date("2026-12-09T18:30:00Z"))).toMatchObject({ problem: null }); // 00:30 in Dhaka
    expect(editDay(null, { date: "2026-12-10", status: "absent" }, new Date("2026-12-09T17:30:00Z"))).toMatchObject({ problem: { code: "invalid" } });
    expect(clockStep(s, null, at("2026-12-09", "10:15"))).toMatchObject({ action: "in", next: { status: "present" } });
    expect(clockStep(s, null, at("2026-12-09", "10:16"))).toMatchObject({ next: { status: "late" } });
  });

  it("an absence wipes the hours, and a leave day can't be overwritten", () => {
    const rec = { in: at("2026-11-02", "10:00").toISOString(), out: at("2026-11-02", "23:00").toISOString(), status: "present" as const };
    expect(editDay(rec, { date: "2026-11-02", status: "absent" }, at("2026-12-09", "10:00"))).toMatchObject({ next: { in: null, out: null } });
    expect(editDay(rec, { date: "2026-11-02", status: "present", out: "09:00" }, at("2026-12-09", "10:00"))).toMatchObject({ problem: { code: "invalid" } });
    expect(editDay({ status: "leave" }, { date: "2026-11-02", status: "present", in: "10:00" }, at("2026-12-09", "10:00"))).toMatchObject({ problem: { code: "state" } });
  });
});

describe("leave", () => {
  const leave = (more: object) => ({ id: "l", memberId: "a", typeId: "lt_casual", from: "2026-11-02", to: "2026-11-04", days: 3, reason: "x", status: "approved" as const, at: "", by: "", ...more });
  it("approved and waiting days both count against the year", () => {
    const db = hr({ leaves: [leave({}), leave({ id: "m", status: "pending", from: "2026-12-01", to: "2026-12-05", days: 4 }), leave({ id: "n", from: "2025-11-02" })] });
    expect(leaveBalance(db, "a", "2026")[0]).toMatchObject({ used: 3, pending: 4, left: 7 });
    expect(checkLeave(db, { memberId: "a", typeId: "lt_casual", from: "2026-12-20", to: "2026-12-23", reason: "x" })).toMatchObject({ problem: { code: "limit_reached" } });
    expect(checkLeave(db, { memberId: "a", typeId: "lt_unpaid", from: "2026-12-20", to: "2026-12-23", reason: "x" })).toMatchObject({ problem: null, days: 4 });
    expect(checkLeave(db, { memberId: "a", typeId: "lt_unpaid", from: "2026-01-01", to: "2026-12-31", reason: "x" })).toMatchObject({ problem: { code: "invalid" } });
  });
  it("a decision is made once; a refusal says why", () => {
    expect(checkDecision("pending", "rejected", "")?.code).toBe("invalid");
    expect(checkDecision("approved", "approved", "")?.code).toBe("state");
    expect(checkDecision("approved", "cancelled", "")).toBeNull();
    expect(checkDecision("cancelled", "cancelled", "")?.code).toBe("state");
  });
  it("unpaid leave costs the day, paid leave doesn't", () => {
    const db = (typeId: string) => hr({ since: "2026-11-30", profiles: [pay()], leaves: [leave({ typeId })] });
    expect(computeLine(db("lt_casual"), A, "2026-11", "2026-12-09").net).toBe(2_600_000 - 100_000); // only the 30th was missed
    expect(computeLine(db("lt_unpaid"), A, "2026-11", "2026-12-09").net).toBe(2_600_000 - 400_000);
  });
});

describe("pay", () => {
  it("somebody who started in the middle of the month is paid from that day", () => {
    const db = hr({ since: "2026-12-01", profiles: [pay({ joinDate: "2026-11-16" })] }), line = computeLine(db, A, "2026-11", "2026-12-09");
    expect(line.deductions).toEqual([{ label: "Before joining (13 days)", amount: 1_300_000, kind: "joined", n: 13 }]);
    expect(line.net).toBe(1_300_000);
  });
  it("an advance is cut last, never below zero, oldest first, and a cancelled one not at all", () => {
    const adv = (id: string, at: string, more: object = {}) => ({ id, memberId: "a", amount: 90_000, perMonth: 90_000, recovered: 0, at, by: "", ...more });
    const db = hr({ since: "2026-12-01", profiles: [pay({ baseSalary: 100_000 })], advances: [adv("new", "2026-11-02"), adv("old", "2026-10-02"), adv("gone", "2026-09-02", { cancelledAt: "2026-09-03" })] });
    const line = computeLine(db, A, "2026-11", "2026-12-09");
    expect(line.advanceRecovery).toEqual([{ advanceId: "old", amount: 90_000 }, { advanceId: "new", amount: 10_000 }]);
    expect(line.net).toBe(0);
    expect(computeLine(db, A, "2026-11", "2026-12-09", -500_000, "Broken screen").net).toBe(0);
  });
  it("net is always what was earned minus what was cut", () => {
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let i = 0; i < 200; i++) {
      const attendance = Array.from({ length: 30 }, (_, d) => ({ id: `${d}`, memberId: "a", date: `2026-11-${String(d + 1).padStart(2, "0")}`, by: "", status: (["present", "late", "half_day", "absent"] as const)[rnd(4)], in: at("2026-11-02", "10:00").toISOString(), out: at("2026-11-02", `${18 + rnd(6)}:0${rnd(10)}`).toISOString() })).filter(() => rnd(5) > 0);
      const l = computeLine(hr({ attendance, profiles: [pay({ baseSalary: rnd(5_000_000), mealEligible: true })] }), A, "2026-11", "2026-12-09", rnd(200_000) - 100_000, "x");
      const sum = (xs: { amount: number }[]) => xs.reduce((n, x) => n + x.amount, 0);
      expect([l.gross, l.net]).toEqual([sum(l.earnings), Math.max(0, sum(l.earnings) - sum(l.deductions))]);
      expect([...l.earnings, ...l.deductions].every((x) => Number.isInteger(x.amount))).toBe(true);
    }
  });
  it("a month's sales commission is a line of its own, for the right person only", () => {
    const db = hr({ since: "2026-12-01", profiles: [pay({ baseSalary: 100_000 })], commissions: [{ memberId: "a", month: "2026-10", amount: 2_500 }, { memberId: "b", month: "2026-10", amount: 9_999 }, { memberId: "a", month: "2026-11", amount: 0 }] });
    const line = computeLine(db, A, "2026-11", "2026-12-09");
    expect(line.earnings.filter((e) => e.kind === "commission")).toEqual([{ label: "Sales commission (2026-10)", amount: 2_500, kind: "commission", n: 202610 }]);
    expect(line.net).toBe(102_500);
  });
  it("months and advances are checked", () => {
    expect(checkPayrollMonth("2027-01", "2026-12-09", [])?.code).toBe("invalid");
    expect(checkPayrollMonth("2026-11", "2026-12-09", ["2026-11"])?.code).toBe("duplicate");
    expect(checkAdvance({ amount: 100, perMonth: 200 }, 0)?.code).toBe("invalid");
    expect(checkAdvance({ amount: 500, perMonth: 300 }, 200)?.code).toBe("invalid");
    expect(monthSummary(hr({ since: "2026-12-01" }), "a", "2026-11", "2026-12-09").workDays).toBe(26);
  });
});
