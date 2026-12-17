// H9: every report against the demo's own report code on the same data, the VAT figures worked out by hand, roles and
// branches, debit notes, supplier invoices, the turnover monitor and exports.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { REPORT_LIST, reportInfo } from "@devengine/core/reports/catalogue";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { asDemo } from "./setup/as-demo.js";
import { orderTools } from "./setup/courier.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop, jobs: ShopJobs;
const DAY = 86_400_000;
const day = (ago = 0) => new Date(Date.now() - ago * DAY + 6 * 3_600_000).toISOString().slice(0, 10);
const range = (from: number, to = 0) => `from=${day(from)}&to=${day(to)}`;
const pay = (method: string, amount: number, more: object = {}) => ({ method, amount, ...more });
const report = async (key: string, q = range(120), c?: Client) => s.ok((c ?? s.owner).get(s.path(`/reports/${key}?${q}`)));
const kpi = (r: any, en: string) => r.kpis.find((k: any) => k.en === en)?.value;
const saveTax = async (shop: MoneyShop, vat: object) => {
  const { tax } = await shop.ok(shop.get("/settings"));
  const { history: _, ...rest } = tax.value.tax;
  return shop.ok(shop.put("/settings/tax", { ...tax.value, vat: { ...tax.value.vat, ...vat }, tax: rest, effectiveFrom: new Date().toISOString() }, { "if-match": String(tax.version) }));
};
const moveBack = async (table: string, column: string, id: string, days: number) => { await admin.query(`update ${table} set ${column} = ${column} - make_interval(days => $2) where id = $1`, [id, days]); };

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
  jobs = app.get(ShopJobs, { strict: false });
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

// The demo's reports are in the web app, which the backend-only branch doesn't have.
const DEMO_REPORTS = fileURLToPath(new URL("../../src/data/shop/reports.ts", import.meta.url)), hasDemo = existsSync(DEMO_REPORTS);
describe("every report says what the demo says", () => {
  let demo: Awaited<ReturnType<typeof asDemo>>, build: (key: string) => (db: any, p: any) => any;

  beforeAll(async () => {
    // a shop with a bit of everything
    await saveTax(s, { status: "vat", bin: "1234567890123" });
    await s.loyalty();
    const sup = (await s.ok(s.post("/suppliers", { name: "Super Star", phone: "01811000000", bin: "9876543210123", address: "Tongi, Gazipur" }))).id as string;
    const cat = (await s.ok(s.post("/categories", { nameEn: "Lighting", nameBn: "লাইট" }))).id as string, brand = (await s.ok(s.post("/brands", { name: "SSG" }))).id as string;
    const bulb = await s.product({ nameEn: "LED bulb", vatRate: 5, categoryId: cat, brandId: brand, cost: 10_000, price: 15_000, reorderLevel: 100 });
    const fan = await s.product({ nameEn: "Ceiling fan", vatRate: 15, cost: 180_000, price: 260_000, warrantyMonths: 12, tracking: "serial" });
    const glue = await s.product({ nameEn: "Glue", vatRate: 7.5, sdRate: 10, cost: 3_333, price: 4_999, tracking: "batch" });
    const wire = await s.product({ nameEn: "Wire", vatRate: 0, cost: 2_000, price: 3_100 });
    const fitting = await s.product({ nameEn: "Fitting", kind: "service", trackStock: false, vatRate: 15, cost: 0, price: 50_000 });
    const shirt = await s.ok(s.post("/products", s.input({ kind: "variant_parent", nameEn: "T-Shirt", sku: `TS${newId().slice(-5)}`, categoryId: cat, options: [{ name: "Size", values: ["M"] }, { name: "Colour", values: ["Red"] }], variants: [{ attributes: { Size: "M", Colour: "Red" }, sku: `TM${newId().slice(-5)}`, price: 50_000, cost: 30_000, opening: [{ branchId: s.branch1, qty: 6 }] }] as never })));
    const grn = (lines: object[], more: object = {}) => s.ok(s.post("/grns", { supplierId: sup, branchId: s.branch1, charges: [], lines, ...more }));
    const bought = await grn([{ productId: bulb.id, qty: 60, cost: 10_500 }, { productId: wire.id, qty: 25.5, cost: 2_000 }], { vatInvoice: { no: "SS-101", date: day(40), vat: 30_000, paidByBank: false }, charges: [{ label: "Van", amount: 70_700 }] });
    const big = await grn([{ productId: fan.id, qty: 120, cost: 180_000, serials: Array.from({ length: 120 }, (_, i) => `F${i}-${newId().slice(-6)}`) }], { vatInvoice: { no: "SS-102", date: day(3), vat: 2_817_391, paidByBank: true } });
    await grn([{ productId: glue.id, qty: 40, cost: 3_333, batchNo: "G1", expiryDate: day(-30) }, { productId: glue.id, qty: 10, cost: 3_400, batchNo: "G2", expiryDate: day(5) }]);
    await s.ok(s.post("/grns", { supplierId: s.supplier, branchId: s.branch2, charges: [], lines: [{ productId: bulb.id, qty: 20, cost: 9_900 }] }));
    const serials = (await s.stock()).serials.filter((x: any) => x.productId === fan.id).map((x: any) => x.id) as string[];

    const karim = await s.customer({ nameEn: "Karim Uddin", openingDue: 250_000, taxId: "1111111111111" }), rina = await s.customer({ nameEn: "Rina" });
    await s.ok(s.post(`/customers/${karim.id}/addresses`, { label: "Shop", line: "12 Nawabpur Road", area: "Wari", district: "Dhaka" }));
    await s.offer({ name: "Glue week", scope: { productIds: [glue.id] }, type: "percent_off", value: 10, startsAt: new Date(Date.now() - DAY).toISOString() });
    const sell = async (lines: any[], more: Record<string, unknown> = {}) => (await s.ok(s.sell(lines, more))).sale;
    const old = await sell([s.line(bulb, 7), s.line(wire, 2.5)], { customerId: karim.id, total: 112_800, payments: [pay("bkash", 112_800, { trxId: "A1" })] });
    const onCredit = await sell([s.line(fan, 2, { serialIds: serials.slice(0, 2) }), s.line(fitting, 1)], { customerId: karim.id, total: 570_000, payments: [pay("cash", 70_000), pay("khata", 500_000)] });
    const cut = await sell([s.line(bulb, 3, { discount: { kind: "fixed", value: 1_500 } }), { ...s.line({ id: shirt.variants[0].id, price: 50_000 }, 1) }], { customerId: rina.id, cartDiscount: { kind: "fixed", value: 3_500 }, total: 90_000, payments: [pay("cash", 60_000), pay("card", 30_000, { trxId: "4411" })] });
    const promo = await s.sell([s.line(glue, 3)], { total: 13_500 });
    if (promo.status >= 300) throw new Error(JSON.stringify(promo.body));
    await s.ok(s.sell([s.line(bulb, 4)], { branchId: s.branch2, registerId: s.register2, sessionId: s.session2, total: 60_000 }));
    const wrong = await sell([s.line(bulb, 1)], { total: 15_000 });
    await s.ok(s.post(`/sales/${wrong.id}/void`, { reason: "Wrong item", sessionId: s.session1 }));
    const back = (sale: any, index: number, qty: number, restock: boolean, refunds: object[]) => s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index, qty, restock }], reason: "Not needed", refunds, sessionId: s.session1 }));
    const first = await back(old, 0, 3, true, [pay("cash", 45_000)]);
    await back(old, 0, 1, false, [pay("store_credit", 15_000)]);
    await s.ok(s.post(`/sales/${onCredit.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true, serialIds: [serials[0]] }], reason: "Noise", refunds: [pay("khata", 260_000)] }));

    await s.ok(s.khata(karim.id, { kind: "got", amount: 100_000, method: "cash", sessionId: s.session1 }));
    const slip = await s.ok(s.khata(karim.id, { kind: "got", amount: 20_000, method: "bkash", trxId: "K2" }));
    await s.ok(s.post(`/khata/${slip.entry.id}/reverse`, { reason: "Wrong customer" }));
    await s.card(50_000);
    await s.ok(s.post(`/suppliers/${sup}/payments`, { amount: 400_000, method: "bank", reference: "CHQ1", branchId: s.branch1 }));
    await s.ok(s.post(`/suppliers/${sup}/returns`, { branchId: s.branch1, reason: "Broken in the box", lines: [{ productId: bulb.id, qty: 2, cost: 10_500 }] }));
    const cats = await s.ok(s.get("/expense-categories"));
    const spend = (amount: number, more: object = {}) => s.ok(s.post("/expenses", { branchId: s.branch1, categoryId: cats[0].id, amount, method: "cash", ...more }));
    await spend(20_000, { sessionId: s.session1 });
    await spend(30_000, { categoryId: cats[1].id, branchId: s.branch2 });
    const undone = await spend(99_900);
    await s.ok(s.post(`/expenses/${undone.id}/void`, { reason: "Typed twice" }));
    await s.ok(s.post("/stock/adjustments", { branchId: s.branch1, reason: "damaged", lines: [{ productId: bulb.id, qty: -3 }] }));
    const transfer = async (qty: number, got: number) => {
      const t = await s.ok(s.post("/transfers", { fromBranchId: s.branch1, toBranchId: s.branch2, lines: [{ productId: bulb.id, qty }, { productId: wire.id, qty: 1.5 }] }));
      await s.ok(s.post(`/transfers/${t.id}/send`));
      if (got) await s.ok(s.post(`/transfers/${t.id}/receive`, { lines: [{ index: 0, qty: got }], lossReason: got < qty ? "Broken on the way" : undefined }));
    };
    await s.stocked(4, { nameEn: "Old torch" });
    await transfer(10, 9);
    await transfer(5, 0);
    const o = orderTools(s);
    await s.ok(o.status((await o.shipped([s.line(bulb, 2)])).id, "delivered"));
    const lost = await o.shipped([s.line(bulb, 1), s.line(wire, 2)]);
    await s.ok(o.status(lost.id, "returning"));
    await s.ok(o.status(lost.id, "returned"));
    await o.shipped([s.line(bulb, 1)]);
    await s.ok(s.post("/vat/debit-notes", { saleId: cut.id, amount: 21_000, reason: "Delivery added later" }));

    // days apart: what was bought and sold long ago, and a sale that reached the server later than it was made
    await moveBack("grns", "at", bought.id, 40);
    await admin.query("update stock_movements set at = at - interval '40 days' where ref_id = $1", [bought.id]);
    await moveBack("sales", "sold_at", old.id, 35);
    await admin.query("update stock_movements set at = at - interval '35 days' where ref_id = $1", [old.id]);
    await moveBack("returns", "at", first.ret.id, 33);
    await admin.query("update stock_movements set at = at - interval '33 days' where ref_id = $1", [first.ret.id]);
    await moveBack("sales", "sold_at", cut.id, 2);
    await moveBack("grns", "at", big.id, 1);
    await admin.query("update stock_movements set at = at - interval '1 day' where ref_id = $1", [big.id]);
    await admin.query("update khata_entries set at = at - interval '70 days', created_at = created_at - interval '70 days' where customer_id = $1 and ref_type = 'opening'", [karim.id]);

    if (!hasDemo) return;
    const { reportByKey } = await import(/* @vite-ignore */ DEMO_REPORTS);
    build = (key) => reportByKey(key)!.build;
    demo = await asDemo(admin, s.tenantId, await s.ok(s.get("/settings")));
  });

  const RANGES: [string, number, number][] = [["120 days", 120, 0], ["60 days", 60, 0], ["the last three days", 2, 0], ["yesterday", 1, 1], ["a month ago", 38, 30]];
  it.skipIf(!hasDemo).each(REPORT_LIST.map((r) => r.key))("%s", async (key) => {
    for (const branch of ["all", s.branch1, s.branch2]) for (const [name, from, to] of RANGES) {
      if (from - to > (reportInfo(key)!.maxDays ?? 400)) continue;
      const got = await report(key, `${range(from, to)}${branch === "all" ? "" : `&branch=${branch}`}`);
      const now = new Date(), start = (ago: number) => new Date(`${day(ago)}T00:00:00+06:00`);
      const want = JSON.parse(JSON.stringify(build(key)(demo.db, { from: start(from), to: new Date(start(to).getTime() + DAY), now, branchId: branch, names: demo.names })));
      // Two rows with the same figure may come in either order.
      const tidy = (r: any) => { const order = r.rows.map((x: any, i: number) => [JSON.stringify(x), i]).sort(); return { ...r, rows: order.map(([x]: any) => JSON.parse(x)), ids: r.ids && [...r.ids].sort(), more: r.more || undefined, chart: r.chart?.kind === "bar" ? { ...r.chart, points: [...r.chart.points].sort((a: any, b: any) => b.value - a.value || a.label.localeCompare(b.label)) } : r.chart }; };
      const strict = ["mushak-6.1", "mushak-6.2", "mushak-6.2.1"].includes(key) ? (r: any) => r : tidy;
      expect(strict(got), `${name}, ${branch === "all" ? "all branches" : branch === s.branch1 ? "first branch" : "second branch"}`).toEqual(strict(want));
    }
  });
  it("and there was something to compare in each", async () => {
    const empty: string[] = [];
    // The demo has no accounts: accounts.spec.ts checks these two. Nor a service desk: service.spec.ts checks that one.
    for (const r of REPORT_LIST) if (!["other-income", "loans", "service-jobs"].includes(r.key) && !(await report(r.key, range(r.maxDays ? 60 : 120))).rows.length) empty.push(r.key);
    expect(empty).toEqual([]);
  });
});

describe("VAT worked out by hand", () => {
  let v: MoneyShop, f: any, l: any, sale: any, bank: any, note: any;
  const month = () => day().slice(0, 7);
  const rowsOf = (r: any) => Object.fromEntries(r.rows.map((x: any[]) => [x[0], x.slice(3)]));

  beforeAll(async () => {
    v = await moneyShop(url, staff, admin);
    await saveTax(v, { status: "vat", bin: "1234567890123" });
    const sup = (await v.ok(v.post("/suppliers", { name: "Registered", phone: "01811000001", bin: "9876543210123" }))).id;
    f = await v.product({ nameEn: "Fan", vatRate: 15, cost: 115_000, price: 230_000 });
    l = await v.product({ nameEn: "Lamp", vatRate: 7.5, cost: 53_750, price: 107_500 });
    const e = await v.product({ nameEn: "Seed", vatRate: 0, cost: 5_000, price: 10_000 });
    const buy = (supplierId: string, p: any, qty: number, vat: number | null, paidByBank = false, no = `I-${newId()}`) => v.ok(v.post("/grns", { supplierId, branchId: v.branch1, charges: [], lines: [{ productId: p.id, qty, cost: p.cost }], vatInvoice: vat === null ? null : { no, date: day(), vat, paidByBank } }));
    await buy(sup, f, 10, 150_000); // Tk 11,500 in cash: allowed up to 1 lakh
    bank = await buy(sup, f, 100, 1_500_000, false, "big-7"); // Tk 1,15,000 in cash: no credit
    await buy(sup, l, 4, 15_000); // sold at 7.5%: no credit
    await buy(sup, f, 1, null); // no Mushak-6.3
    await buy(v.supplier, f, 1, null); // a supplier without a BIN
    await v.ok(v.grn(e.id, 5, 5_000));
    sale = (await v.ok(v.sell([v.line(f, 4)]))).sale;
    await v.ok(v.sell([v.line(l, 2)]));
    await v.ok(v.sell([v.line(e, 1)]));
    await v.ok(v.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Broken", refunds: [pay("cash", 230_000)], sessionId: v.session1 }));
    note = await v.ok(v.post("/vat/debit-notes", { saleId: sale.id, amount: 115_000, reason: "Longer rod" }));
  });

  it("9.1: sales by rate, what may be deducted, the two notes, and what is payable", async () => {
    expect(note).toMatchObject({ vat: 15_000, number: expect.stringMatching(/^DN/) });
    const r = rowsOf(await v.ok(v.get(`/reports/vat-9.1?${range(0)}`)));
    expect(r[3]).toEqual([10_000, 0, 0]);
    expect(r[4]).toEqual([800_000, 120_000, 0]);
    expect(r[8]).toEqual([200_000, 15_000, 0]);
    expect(r[9]).toEqual([1_010_000, 135_000, 0]);
    expect(r[14]).toEqual([1_000_000, 150_000, null]);
    expect(r[21]).toEqual([115_000 + 25_000, 0, null]); // from suppliers without a BIN
    expect(r[22]).toEqual([10_000_000 + 200_000 + 115_000, 1_515_000, null]);
    expect([r[24][1], r[29][1], r[35][1], r[36][1]]).toEqual([150_000, 15_000, 30_000, 135_000 - 150_000 + 15_000 - 30_000]);
    const m = await v.ok(v.get(`/vat/month?month=${month()}`));
    expect(m).toMatchObject({ output: 135_000, creditable: 150_000, debit: 15_000, credit: 30_000, net: -30_000, salesValue: 1_010_000, counts: { sales: 3, purchases: 6, returns: 1, debits: 1 } });
    expect(m.due).toMatch(/-15$/);
  });

  it("paying the supplier through the bank makes its VAT deductible; an invoice counts once", async () => {
    const change = (id: string, vatInvoice: object | null) => v.put(`/grns/${id}/vat-invoice`, { vatInvoice });
    await v.ok(change(bank.id, { no: "BIG-7", date: day(), vat: 1_500_000, paidByBank: true }));
    expect((await v.ok(v.get(`/vat/month?month=${month()}`))).creditable).toBe(1_650_000);
    const other = await v.ok(v.post("/grns", { supplierId: bank.supplierId, branchId: v.branch1, charges: [], lines: [{ productId: f.id, qty: 1, cost: 115_000 }] }));
    expect(codeOf(await change(other.id, { no: "big-7", date: day(), vat: 15_000, paidByBank: false }))).toBe("already_exists");
    expect((await change(other.id, { no: "N1", date: day(), vat: 115_000, paidByBank: false })).status).toBe(400); // VAT as big as the bill
    await v.ok(change(bank.id, null));
    expect((await v.ok(v.get(`/vat/month?month=${month()}`))).creditable).toBe(150_000);
    const both = await Promise.all([bank, other].map((g) => change(g.id, { no: "SAME", date: day(), vat: 10_000, paidByBank: true })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const asApp = await connect("app"); // the rest of a goods receipt can't be rewritten, not even by the app itself
    await expect(asApp.query("update grns set total = 1")).rejects.toThrow(/permission denied/);
    await asApp.end();
    const cashier = await memberClient(url, admin, v.tenantId, "role_cashier", [v.branch1]);
    expect((await cashier.send("PUT", v.path(`/grns/${bank.id}/vat-invoice`), { vatInvoice: null })).status).toBe(403);
    await v.ok(change(other.id, null));
    await v.ok(change(bank.id, null));
  });

  it("6.2.1: every product's book ends on what is in stock, at cost", async () => {
    const r = await v.ok(v.get(`/reports/mushak-6.2.1?${range(0)}`)), n = r.cols.length;
    for (const p of [f, l]) {
      const lines = r.rows.filter((x: any[]) => x[13] === p.nameEn), level = await v.level(p.id);
      expect(lines[0][2]).toBe(0);
      expect(lines.at(-1)[n - 3]).toBe(level.onHand);
      expect(Math.abs(lines.at(-1)[n - 2] - level.onHand * level.avgCost)).toBeLessThanOrEqual(lines.length);
      for (let i = 1; i < lines.length; i++) expect(lines[i].slice(2, 4)).toEqual(lines[i - 1].slice(n - 3, n - 1)); // each opens where the last one closed
    }
    expect(kpi(r, "VAT on sales")).toBe(135_000);
  });

  it("the forms 6.7, 6.8 and 6.5 carry the document's own figures", async () => {
    const [back] = (await v.ok(v.get(`/reports/mushak-6.7?${range(0)}`))).ids;
    const credit = await v.ok(v.get(`/vat/forms/credit/${back}`));
    expect(credit.form.no).toBe("৬.৭");
    expect(credit.rows[0].slice(3)).toEqual([800_000, 4, 120_000, 0, 200_000, 1, 30_000, 0]);
    expect((await v.ok(v.get(`/vat/forms/debit/${note.id}`))).rows[0].slice(3)).toEqual([800_000, 4, 120_000, 0, 100_000, null, 15_000, 0]);
    const t = await v.ok(v.post("/transfers", { fromBranchId: v.branch1, toBranchId: v.branch2, lines: [{ productId: f.id, qty: 2 }] }));
    await v.ok(v.post(`/transfers/${t.id}/send`));
    const doc = await v.ok(v.get(`/vat/forms/transfer/${t.id}`));
    expect(doc.rows).toEqual([[1, "Fan", 2, 230_000, 34_500, ""]]);
    const far = await memberClient(url, admin, v.tenantId, "role_manager", [v.branch2]);
    expect((await far.get(v.path(`/vat/forms/credit/${back}`))).status).toBe(404);
    expect((await far.get(v.path(`/vat/forms/transfer/${t.id}`))).status).toBe(200); // it is on its way to them
    expect((await v.get(`/vat/forms/other/${t.id}`)).status).toBe(400);
  });

  it("a debit note and a void can't both happen; a void or unknown sale gets no debit note", async () => {
    const debit = (saleId: string, key = newId()) => v.post("/vat/debit-notes", { saleId, amount: 10_000, reason: "Later" }, key);
    expect((await v.post(`/sales/${sale.id}/void`, { reason: "Wrong item" })).status).toBe(400);
    for (let i = 0; i < 5; i++) {
      const x = (await v.ok(v.sell([v.line(l, 1)]))).sale;
      const [a, b] = await Promise.all([debit(x.id), v.post(`/sales/${x.id}/void`, { reason: "Wrong item", sessionId: v.session1 })]);
      expect([a.status, b.status].filter((c) => c < 300)).toHaveLength(1);
      await v.grn(l.id, 1, 53_750);
    }
    const x = (await v.ok(v.sell([v.line(l, 1)]))).sale, key = newId();
    const two = [await debit(x.id, key), await debit(x.id, key)];
    expect(two[0].body.id).toBe(two[1].body.id);
    const many = await Promise.all(Array.from({ length: 6 }, () => debit(x.id)));
    expect(new Set(many.map((r) => r.body.number)).size).toBe(6);
    expect((await debit(newId())).status).toBe(404);
    expect((await v.post("/vat/debit-notes", { saleId: x.id, amount: 0, reason: "Later" })).status).toBe(400);
  });

  it("turnover: what was sold before DevEngine counts, and a shop on turnover tax gets 9.2", async () => {
    const past = new Date(Date.now() - 60 * DAY).toISOString().slice(0, 7);
    const t = await v.ok(v.put("/vat/turnover", { before: { [past]: 290_000_000 } }));
    expect(t).toMatchObject({ status: "vat", before: { [past]: 290_000_000 }, turnover: { near: true, next: 300_000_000 } });
    expect((await v.ok(v.put("/vat/turnover", { before: { [past]: 310_000_000 } }))).turnover.crossed).toEqual([300_000_000]);
    expect((await v.put("/vat/turnover", { before: { "2026-13": 1 } })).status).toBe(400);
    await saveTax(v, { status: "turnover" });
    const r = await v.ok(v.get(`/reports/vat-9.2?${range(0)}`).then((x) => (x.status === 404 ? v.get(`/reports/vat-9.1?${range(0)}`) : x)));
    expect(r.form.no).toBe("৯.২");
    const net = r.rows[0][3];
    expect(r.rows[0][4]).toBe(Math.round(net * 0.04));
  });
});

describe("who sees what", () => {
  let bare: Client, accountant: Client, cashier: Client, far: Client;
  beforeAll(async () => {
    const role = newId();
    await admin.query("insert into roles (id, tenant_id, name, name_bn, permissions) values ($1, $2, 'Viewer', 'x', '{reports.view,export.data}')", [role, s.tenantId]);
    bare = await memberClient(url, admin, s.tenantId, role);
    accountant = await memberClient(url, admin, s.tenantId, "role_accountant");
    cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    far = await memberClient(url, admin, s.tenantId, "role_manager", [s.branch2]);
  });
  const at = (c: Client, p: string) => c.get(s.path(p));

  it("a cashier sees no reports; an accountant sees all of them", async () => {
    for (const p of [`/reports/sales-summary?${range(1)}`, `/finance?${range(1)}`, `/vat/month?month=2026-12`, "/vat/turnover"]) expect((await at(cashier, p)).status).toBe(403);
    for (const r of REPORT_LIST) expect((await at(accountant, `/reports/${r.key}?${range(1)}`)).status, r.key).toBe(200);
  });

  it("without the profit permission, profit and cost are not in the answer", async () => {
    const full = await report("sales-by-product"), cut = await report("sales-by-product", range(120), bare);
    expect(cut.cols.length).toBeLessThan(full.cols.length);
    expect(cut.rows[0]).toHaveLength(cut.cols.length);
    expect(JSON.stringify(cut)).not.toMatch(/profit|margin/i);
    const value = await report("stock-value", range(0), bare);
    expect(value.cols.map((c: any) => c.need).filter(Boolean)).toEqual([]);
    for (const k of ["gross-profit", "profit-by-product", "mushak-6.2.1", "mushak-6.1"]) expect((await at(bare, `/reports/${k}?${range(1)}`)).status, k).toBe(403);
    expect((await at(bare, `/finance?${range(1)}`)).status).toBe(403);
    expect((await bare.send("POST", s.path("/exports"), { report: "gross-profit", from: day(1), to: day(), format: "csv" })).status).toBe(403);
    expect((await bare.send("PUT", s.path("/vat/turnover"), { before: {} })).status).toBe(403);
  });

  it("somebody who works at one branch gets that branch only", async () => {
    const mine = await report("sales-summary", range(120), far), second = await report("sales-summary", `${range(120)}&branch=${s.branch2}`);
    expect(mine.totals).toEqual(second.totals);
    expect((await at(far, `/reports/sales-summary?${range(1)}&branch=${s.branch1}`)).status).toBe(403);
    expect((await far.send("POST", s.path("/exports"), { report: "sales-summary", from: day(1), to: day(), branchId: s.branch1, format: "csv" })).status).toBe(403);
  });

  it("a report outside the plan is locked; wrong keys and ranges are refused", async () => {
    const small = await moneyShop(url, staff, admin, "plan_starter").catch(() => null);
    const t = small ?? (await (await import("./setup/shop.js")).approvedShop(url, staff));
    const get = (p: string) => t.owner.get(`/t/${t.slug}${p}`);
    expect((await get(`/reports/sales-summary?${range(1)}`)).status).toBe(200);
    expect(codeOf(await get(`/reports/gross-profit?${range(1)}`))).toBe("feature_locked");
    expect(codeOf(await get(`/reports/vat-9.1?${range(1)}`))).toBe("feature_locked");
    expect((await at(s.owner, `/reports/nothing?${range(1)}`)).status).toBe(404);
    expect((await at(s.owner, `/reports/sales-summary?from=${day()}&to=${day(1)}`)).status).toBe(400);
    expect((await at(s.owner, `/reports/mushak-6.2.1?${range(90)}`)).body.error.details.reason).toBe("range_too_long");
    expect((await at(s.owner, `/reports/sales-summary?from=2020-01-01&to=${day()}`)).status).toBe(400);
  });

  it("finance adds up: profit is the gross profit less the expenses", async () => {
    const f = await s.ok(s.get(`/finance?${range(120)}`)), gross = await report("gross-profit"), cash = await report("cash-flow"), costs = await report("expenses-by-category");
    expect(f.revenue - f.cost).toBe(kpi(gross, "Gross profit"));
    expect(f.expenses.reduce((n: number, e: any) => n + e.amount, 0)).toBe(50_000);
    expect(costs.totals).toContain(50_000);
    expect(f.flow).toHaveLength(121);
    expect(cash.rows.length).toBeGreaterThan(0);
  });
});

describe("exports", () => {
  const ask = (body: object, c: Client = s.owner) => c.send("POST", s.path("/exports"), { report: "sales-summary", from: day(40), to: day(), format: "csv", ...body });
  const made = async (body: object) => {
    const job = await s.ok(ask(body));
    expect(job.status).toBe("queued");
    for (let i = 0; i < 100; i++) {
      const now = await s.ok(s.get(`/exports/${job.id}`));
      if (now.status === "done" || now.status === "failed") return now;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("the export didn't finish");
  };
  const file = async (id: string) => {
    const res = await fetch(`${url}${s.path(`/exports/${id}/file`)}`, { headers: { authorization: `Bearer ${s.owner.token}` } });
    return { status: res.status, type: res.headers.get("content-type"), name: res.headers.get("content-disposition"), bytes: Buffer.from(await res.arrayBuffer()) };
  };

  it("CSV: opens in Excel with Bangla, taka with two decimals, and no formula from a name runs", async () => {
    const evil = await s.customer({ nameEn: '=HYPERLINK("http://x")', openingDue: 12_345 });
    const job = await made({ report: "dues-ageing", lang: "bn" });
    expect(job).toMatchObject({ status: "done", fileName: `dues-ageing_${day()}.csv` });
    const f = await file(job.id), text = f.bytes.toString("utf8");
    expect(f.type).toContain("text/csv");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(text).toContain("123.45");
    expect(text).toMatch(/[ঀ-৿]/);
    expect(evil.id).toBeTruthy();
  });

  it("PDF: every report and form can be made", async () => {
    for (const r of REPORT_LIST) {
      const job = await made({ report: r.key, format: "pdf", lang: "bn" });
      expect(job, r.key).toMatchObject({ status: "done" });
      expect((await file(job.id)).bytes.subarray(0, 5).toString(), r.key).toBe("%PDF-");
    }
  });

  it("only the person who asked gets the file, for a day; then it is removed", async () => {
    await jobs.sweepExports(new Date(Date.now() + 23 * 3_600_000)); // what other test files left
    const job = await made({});
    const other = await memberClient(url, admin, s.tenantId, "role_manager");
    for (const p of ["", "/file"]) expect((await other.get(s.path(`/exports/${job.id}${p}`))).status).toBe(404);
    expect((await ask({ format: "docx" })).status).toBe(400);
    expect(await jobs.sweepExports(new Date(Date.now() + 23 * 3_600_000))).toBe(0);
    expect((await file(job.id)).status).toBe(200);
    expect(await jobs.sweepExports(new Date(Date.now() + 25 * 3_600_000))).toBeGreaterThan(0);
    expect((await file(job.id)).status).toBe(404);
    expect((await admin.query("select count(*)::int as n from audit_log where tenant_id = $1 and action = 'report.export'", [s.tenantId])).rows[0].n).toBeGreaterThan(30);
  });

  it("support can't take data out, and nobody can ask without end", async () => {
    const asked = await staff.post(`/platform/tenants/${s.tenantId}/support-sessions`, { reason: "Owner asked about a report" });
    await s.ok(s.post(`/support-sessions/${asked.body.id}/approve`));
    const { client } = await import("./setup/helpers.js"), helper = client(url);
    helper.token = (await staff.post(`/platform/support-sessions/${asked.body.id}/token`)).body.accessToken;
    expect((await helper.get(s.path(`/reports/sales-summary?${range(1)}`))).status).toBe(200);
    expect((await ask({}, helper as Client)).status).toBe(403);
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await ask({})).status);
    expect(statuses).toContain(429);
  });
});
