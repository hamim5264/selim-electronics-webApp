import { describe, expect, it } from "vitest";
import { imeiProblem, luhnOk } from "./imei.ts";
import { jobCanMove, jobCharges, jobLate, warrantyState } from "./service.ts";

describe("imei", () => {
  it("checks the last digit of a 15-digit number", () => {
    expect(luhnOk("490154203237518")).toBe(true);
    expect(imeiProblem("490154203237518")).toBeNull();
    expect(imeiProblem("49 015420 323751 8")).toBeNull();
    expect(imeiProblem("490154203237519")).toBe("check");
    expect(imeiProblem("49015420323751")).toBe("length");
  });
  it("leaves other serials alone", () => {
    for (const s of ["C02XK1ABCD", "SN-000123", "12345", "4901542032375189"]) expect(imeiProblem(s)).toBeNull();
  });
});

describe("service jobs", () => {
  it("moves freely while it is open, and never out of the end", () => {
    expect(jobCanMove("received", "at_brand")).toBe(true);
    expect(jobCanMove("ready", "checking")).toBe(true);
    expect(jobCanMove("ready", "delivered")).toBe(false);
    expect(jobCanMove("cancelled", "received")).toBe(false);
  });
  it("is late only while the shop still has work to do", () => {
    const j = { status: "checking", promisedOn: "2027-01-10" };
    expect(jobLate(j, "2027-01-10")).toBe(false);
    expect(jobLate(j, "2027-01-11")).toBe(true);
    expect(jobLate({ ...j, status: "ready" }, "2027-01-11")).toBe(false);
  });
  it("charges for parts that aren't free", () => expect(jobCharges([{ qty: 2, price: 150, free: false }, { qty: 1, price: 900, free: true }], 500)).toBe(800));
  it("knows the warranty", () => {
    const now = new Date("2027-01-10T10:00:00Z");
    expect([warrantyState(null, now), warrantyState("2027-01-11T00:00:00Z", now), warrantyState("2027-01-01T00:00:00Z", now)]).toEqual(["none", "in", "over"]);
  });
});
