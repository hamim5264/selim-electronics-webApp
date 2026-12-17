import { describe, expect, it } from "vitest";
import { addMonths, daysBetween, firstDue, kistiRemind, kistiState, schedule } from "./kisti.ts";

describe("kisti dates", () => {
  it("keeps the day of the month, or the month's last day", () => {
    expect([1, 2, 3].map((n) => addMonths("2027-01-31", n))).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(addMonths("2027-12-15", 1)).toBe("2028-01-15");
    expect(firstDue("2026-12-28", "week")).toBe("2027-01-04");
    expect(daysBetween("2026-12-28", "2027-01-04")).toBe(7);
  });
});

describe("kisti schedule", () => {
  it("splits in whole taka and puts the rest on the last one", () => {
    const s = schedule({ total: 1_000_050, count: 3, every: "month", first: "2027-01-10" });
    expect(s).toEqual([{ dueOn: "2027-01-10", amount: 333_300 }, { dueOn: "2027-02-10", amount: 333_300 }, { dueOn: "2027-03-10", amount: 333_450 }]);
    expect(s.reduce((t, d) => t + d.amount, 0)).toBe(1_000_050);
  });
  it("refuses what can't be split", () => {
    expect(schedule({ total: 250, count: 3, every: "week", first: "2027-01-10" })).toEqual([]);
    expect(schedule({ total: 100_000, count: 0, every: "week", first: "2027-01-10" })).toEqual([]);
  });
});

describe("where a plan stands", () => {
  const dues = [{ dueOn: "2027-01-10", amount: 3000 }, { dueOn: "2027-02-10", amount: 3000 }, { dueOn: "2027-03-10", amount: 4000 }];
  it("pays the oldest first, partly and early", () => {
    const part = kistiState(dues, 1000, 0, "2027-01-15");
    expect(part).toMatchObject({ left: 9000, late: 2000, dueToday: 0, nextDue: "2027-01-10", nextAmount: 2000, daysLate: 5 });
    const early = kistiState(dues, 5000, 0, "2027-01-05");
    expect(early).toMatchObject({ left: 5000, late: 0, nextDue: "2027-02-10", nextAmount: 1000, daysLate: 0 });
    expect(early.rows.map((r) => r.state)).toEqual(["paid", "coming", "coming"]);
  });
  it("gets shorter from the end when goods come back", () => {
    const s = kistiState(dues, 3000, 5000, "2027-02-10");
    expect(s).toMatchObject({ left: 2000, dueToday: 2000, nextDue: "2027-02-10", nextAmount: 2000 });
    expect(s.rows[2]).toMatchObject({ amount: 0, left: 0, state: "paid" });
  });
  it("is finished when all of it is paid or returned", () => expect(kistiState(dues, 6000, 4000, "2028-01-01")).toMatchObject({ left: 0, late: 0, nextDue: null }));
});

describe("kisti reminders", () => {
  const s = { enabled: true, beforeDays: 2, lateEvery: 3 };
  const p = { nextDue: "2027-01-10", about: null, on: null };
  it("tells once before, then again while it is late", () => {
    expect(kistiRemind(s, p, "2027-01-07")).toBeNull();
    expect(kistiRemind(s, p, "2027-01-08")).toBe("before");
    expect(kistiRemind(s, { ...p, about: "2027-01-10", on: "2027-01-08" }, "2027-01-09")).toBeNull();
    expect(kistiRemind(s, { ...p, about: "2027-01-10", on: "2027-01-08" }, "2027-01-11")).toBe("late");
    expect(kistiRemind(s, { ...p, about: "2027-01-10", on: "2027-01-11" }, "2027-01-13")).toBeNull();
    expect(kistiRemind(s, { ...p, about: "2027-01-10", on: "2027-01-11" }, "2027-01-14")).toBe("late");
  });
  it("stays quiet when switched off or paid", () => {
    expect(kistiRemind({ ...s, enabled: false }, p, "2027-01-10")).toBeNull();
    expect(kistiRemind({ ...s, lateEvery: 0 }, p, "2027-02-10")).toBeNull();
    expect(kistiRemind(s, { ...p, nextDue: null }, "2027-01-10")).toBeNull();
  });
});
