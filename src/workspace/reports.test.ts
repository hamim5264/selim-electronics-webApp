// Billing reports: totals must reconcile with the underlying invoices and payments.
import { beforeEach, describe, expect, it } from "vitest";
import { mockNow, mockStore } from "../data/mock/store";
import { pdfText, tablesToCsvRows, tk } from "./export";
import { agingBucket, agingReport, buildReport, inPeriod, invoiceDoc, mrrByPlanReport, periodRange, REPORTS, revenueReport, vatReport } from "./reports";
import { tenantMrr } from "./logic";

const db = () => mockStore.get();
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

describe("billing reports", () => {
  beforeEach(() => mockStore.reset());

  it("period ranges cover the right months", () => {
    const now = new Date(2026, 11, 10, 15, 0);
    const lm = periodRange("last_month", now);
    expect(lm.from).toEqual(new Date(2026, 10, 1));
    expect(lm.to).toEqual(new Date(2026, 11, 1));
    expect(inPeriod(new Date(2026, 10, 30).toISOString(), lm)).toBe(true);
    expect(inPeriod(new Date(2026, 11, 1).toISOString(), lm)).toBe(false);
    expect(periodRange("ytd", now).from).toEqual(new Date(2026, 0, 1));
    expect(periodRange("all", now).from).toBeNull();
  });

  it("every report builds for every period with rows matching columns", () => {
    const now = mockNow();
    for (const p of ["this_month", "last_month", "3m", "6m", "ytd", "all"] as const) {
      for (const r of REPORTS) {
        const t = buildReport(r.id, db(), periodRange(p, now), now);
        t.rows.forEach(row => expect(row).toHaveLength(t.columns.length));
        if (t.totals) expect(t.totals).toHaveLength(t.columns.length);
      }
    }
  });

  it("all-time revenue reconciles with invoices and payments", () => {
    const now = mockNow();
    const r = revenueReport(db(), periodRange("all", now), now);
    const billed = db().platform.invoices.filter(i => i.status !== "void" && i.status !== "draft" && new Date(i.periodStart) < now);
    expect(r.totals![5]).toBe(sum(billed.map(i => i.total)));
    const ok = db().platform.payments.filter(p => p.status === "succeeded" && p.method !== "credit" && new Date(p.at) < now);
    expect(r.totals![6]).toBe(sum(ok.map(p => p.amount)));
  });

  it("refunds come off what was collected, and credit a shop used isn't counted twice", () => {
    const now = mockNow(), at = new Date(now.getTime() - 86400000).toISOString(), t = db().tenants[0].id, all = periodRange("all", now);
    const before = revenueReport(db(), all, now).totals!;
    const pay = (id: string, method: "bkash" | "credit", amount: number, status: "succeeded" | "refunded") => ({ id, tenantId: t, invoiceId: null, method, ref: id, amount, status, at });
    const more = { ...db(), platform: { ...db().platform, payments: [...db().platform.payments, pay("a", "bkash", 100000, "succeeded"), pay("b", "credit", 60000, "succeeded"), pay("c", "bkash", -40000, "refunded")] } };
    const r = revenueReport(more, all, now);
    expect((r.totals![6] as number) - (before[6] as number)).toBe(100000);
    expect((r.totals![7] as number) - (before[7] as number)).toBe(40000);
    expect(r.summary![1][1]).toBe(tk((r.totals![6] as number) - (r.totals![7] as number), 0));
  });

  it("aging buckets sum to the open balance", () => {
    const now = mockNow();
    expect(agingBucket(new Date(now.getTime() + 86400000).toISOString(), now)).toBe(0);
    expect(agingBucket(new Date(now.getTime() - 10 * 86400000).toISOString(), now)).toBe(1);
    expect(agingBucket(new Date(now.getTime() - 95 * 86400000).toISOString(), now)).toBe(4);
    const a = agingReport(db(), now);
    const open = sum(db().platform.invoices.filter(i => i.status === "open").map(i => i.total));
    expect(a.totals![8]).toBe(open);
    expect(sum([3, 4, 5, 6, 7].map(k => a.totals![k] as number))).toBe(open);
  });

  it("VAT report only counts paid invoices and MRR matches the tenants", () => {
    const now = mockNow();
    const v = vatReport(db(), periodRange("all", now));
    const paid = db().platform.invoices.filter(i => i.status === "paid");
    expect(v.totals![4]).toBe(sum(paid.map(i => i.vat)));
    const m = mrrByPlanReport(db(), now);
    expect(m.totals![5]).toBe(sum(db().tenants.map(t => tenantMrr(t, db()))));
  });

  it("CSV writes money as taka and PDF text drops glyphs the fonts lack", () => {
    const rows = tablesToCsvRows([{ title: "T", columns: [{ header: "Shop" }, { header: "Total", money: true }], rows: [["A", 119900]], totals: ["Total", 119900] }]);
    expect(rows[0]).toEqual(["Shop", "Total (BDT)"]);
    expect(rows[1]).toEqual(["A", "1199.00"]);
    expect(pdfText("৳1,199 − ok · সেলিম")).toBe("Tk 1,199 - ok ·");
    expect(tk(119900, 0)).toBe("Tk 1,199");
  });

  it("invoice document carries lines, totals and payments", () => {
    const inv = db().platform.invoices.find(i => i.status === "paid")!;
    const d = invoiceDoc(db(), inv);
    expect(d.number).toBe(inv.number);
    expect(d.total).toBe(inv.total);
    expect(d.lines).toEqual(inv.lines);
    expect(d.issuer.bin).toBe(db().platform.settings.tax.bin);
  });
});
