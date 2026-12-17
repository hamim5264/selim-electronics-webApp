// Cash, bank and wallet accounts: balances read live from the shop's own ledgers, and the moves only they know.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

const day = (back = 0) => new Date(Date.now() + 6 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client;
beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

/** A shop with a cash account and a bank account. */
async function shop() {
  const s = await moneyShop(url, staff, admin);
  const account = (more: object = {}, c: Client = s.owner) => s.post("/accounts", { kind: "bank", name: "City Bank", startDay: day(), methods: [], ...more }, newId(), c);
  const cash = (await s.ok(account({ kind: "cash", name: "Cash", opening: 50_000, methods: ["cash"] }))).id as string;
  const bank = (await s.ok(account({ digits: "4321", opening: 1_000_000, methods: ["bkash", "card"] }))).id as string;
  const all = () => s.ok(s.get("/accounts"));
  const of = async (id: string) => (await all()).accounts.find((a: any) => a.id === id).balance as number;
  const entry = (body: object, c: Client = s.owner, key = newId()) => s.post("/account-entries", body, key, c);
  return { ...s, account, cash, bank, all, of, entry };
}
type S = Awaited<ReturnType<typeof shop>>;
const statement = async (s: S, id: string, q = "") => s.ok(s.get(`/accounts/${id}/statement${q}`));

describe("balances", () => {
  it("money the shop already writes down shows up by itself: sales, refunds, voids, khata, expenses, suppliers, gift cards", async () => {
    const s = await shop(), p = await s.stocked(50, { price: 10_000, vatRate: 0 });
    const opening = await s.of(s.cash);
    await s.ok(s.sell([s.line(p, 3)], { payments: [{ method: "cash", amount: 50_000 }], total: 30_000 })); // 200 back as change
    const back = (await s.ok(s.sell([s.line(p, 2)], { payments: [{ method: "cash", amount: 5_000 }, { method: "bkash", amount: 15_000, trxId: "T1" }] }))).sale;
    expect([await s.of(s.cash) - opening, await s.of(s.bank)]).toEqual([35_000, 1_015_000]);
    await s.ok(s.post(`/sales/${back.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "bkash", amount: 10_000 }], reason: "Returned", sessionId: s.session1 }));
    const gone = (await s.ok(s.sell([s.line(p)], {}))).sale;
    await s.ok(s.post(`/sales/${gone.id}/void`, { reason: "Entered twice", sessionId: s.session1 }));
    expect([await s.of(s.cash) - opening, await s.of(s.bank)]).toEqual([35_000, 1_005_000]);

    const c = await s.customer({ creditLimit: 1_000_000 });
    await s.ok(s.sell([s.line(p, 2)], { customerId: c.id, payments: [{ method: "khata", amount: 20_000 }], total: 20_000 }));
    await s.ok(s.khata(c.id, { kind: "got", amount: 12_000, method: "bkash", branchId: s.branch1 }));
    await s.card(30_000);
    const cat = await s.ok(s.get("/expense-categories"));
    await s.ok(s.post("/expenses", { categoryId: cat[0].id, amount: 7_000, method: "cash", branchId: s.branch1 }));
    await s.ok(s.post(`/suppliers/${s.supplier}/payments`, { amount: 100_000, method: "bkash", reference: "TX9", branchId: s.branch1 }));
    expect([await s.of(s.cash) - opening, await s.of(s.bank)]).toEqual([35_000 + 30_000 - 7_000, 1_005_000 + 12_000 - 100_000]);
    // the accounts and the cash flow report tell the same story
    const [f] = (await s.ok(s.get(`/finance?from=${day()}&to=${day()}`))).flow;
    expect(f.salesIn + f.collected + f.cards + f.cod - f.refunds - f.expenses - f.suppliers).toBe((await s.of(s.cash)) - opening + (await s.of(s.bank)) - 1_000_000);
  });

  it("the statement runs: every line has the balance after it, filters don't change the balances", async () => {
    const s = await shop(), p = await s.stocked(10, { price: 10_000, vatRate: 0 });
    for (const n of [1, 2, 3]) await s.ok(s.sell([s.line(p, n)], { payments: [{ method: "bkash", amount: n * 10_000, trxId: `R${n}` }] }));
    await s.ok(s.entry({ type: "drawing", accountId: s.bank, amount: 5_000, note: "Family" }));
    const all = await statement(s, s.bank);
    expect(all.items.map((r: any) => [r.amount, r.balance])).toEqual([[-5_000, 1_055_000], [30_000, 1_060_000], [20_000, 1_030_000], [10_000, 1_010_000]]);
    expect(all.summary).toEqual({ opening: 1_000_000, into: 60_000, out: 5_000, closing: 1_055_000 });
    const out = await statement(s, s.bank, "?way=out");
    expect(out.items.map((r: any) => r.balance)).toEqual([1_055_000]);
    const first = await statement(s, s.bank, "?limit=2"), next = await statement(s, s.bank, `?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect([...first.items, ...next.items]).toEqual(all.items);
  });

  it("cash in the drawer isn't counted twice: float and cash in and out are moves inside, the bank deposit is written once", async () => {
    const s = await shop(), before = await s.of(s.cash), p = await s.stocked(5, { price: 100_000, vatRate: 0 });
    await s.ok(s.sell([s.line(p, 2)]));
    await s.ok(s.post(`/register-sessions/${s.session1}/cash`, { kind: "cash_in", reason: "change_float", amount: 5_000 }));
    await s.ok(s.post(`/register-sessions/${s.session1}/cash`, { kind: "cash_out", reason: "bank_deposit", amount: 150_000 }));
    expect(await s.of(s.cash)).toBe(before + 200_000);
    const { drawerOuts } = await s.all();
    expect(drawerOuts).toHaveLength(1);
    const move = { type: "transfer", accountId: s.cash, toId: s.bank, amount: 150_000, cashMoveId: drawerOuts[0].id };
    expect((await s.entry({ ...move, amount: 140_000 })).status).toBe(400);
    const both = await Promise.all([s.entry(move), s.entry(move)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect([await s.of(s.cash), await s.of(s.bank), (await s.all()).drawerOuts.length]).toEqual([before + 50_000, 1_150_000, 0]);
    // cash is only corrected when the drawers are closed; their difference is added by itself
    expect((await s.entry({ type: "correction", accountId: s.cash, counted: 1, reason: "Counted the safe" })).body.error.details.reason).toBe("drawer_open");
  });

  it("a method that moves to another account takes nothing with it, and unlinked money is shown", async () => {
    const s = await shop(), p = await s.stocked(10, { price: 10_000, vatRate: 0 }), pay = (method: string) => s.ok(s.sell([s.line(p)], { payments: [{ method, amount: 10_000, trxId: newId() }] }));
    await pay("bkash");
    await s.ok(s.entry({ type: "capital", accountId: s.bank, amount: 1_000 }));
    const wallet = (await s.ok(s.account({ kind: "wallet", name: "bKash", methods: ["bkash"] }))).id;
    await pay("bkash");
    await pay("nagad");
    expect([await s.of(s.bank), await s.of(wallet)]).toEqual([1_011_000, 10_000]);
    expect((await s.all()).unlinked).toEqual([{ method: "nagad", branchId: s.branch1, amount: 10_000, count: 1 }]);
  });
});

describe("the accounts' own entries", () => {
  it("transfer with a fee: two legs, the charge is one expense, and undoing takes all of it back", async () => {
    const s = await shop(), before = await s.of(s.cash);
    const t = await s.ok(s.entry({ type: "transfer", accountId: s.bank, toId: s.cash, amount: 200_000, fee: 1_500 }));
    expect([await s.of(s.bank), await s.of(s.cash) - before]).toEqual([798_500, 200_000]);
    const ex = () => admin.query("select id, amount, voided_at from expenses where tenant_id = $1", [s.tenantId]).then((r) => r.rows);
    const [charge] = await ex();
    expect(charge).toMatchObject({ amount: "1500", voided_at: null });
    expect((await s.post(`/expenses/${charge.id}/void`, { reason: "Wrong" })).body.error.details.reason).toBe("account_entry");
    const undo = await Promise.all([1, 2].map(() => s.post(`/account-entries/${t.groupId}/reverse`, { reason: "Wrong account" })));
    expect(undo.map((r) => r.status).sort()).toEqual([200, 409]);
    expect([await s.of(s.bank), await s.of(s.cash) - before, (await ex())[0].voided_at !== null]).toEqual([1_000_000, 0, true]);
    expect((await admin.query("select count(*)::int as n from account_entries where tenant_id = $1", [s.tenantId])).rows[0].n).toBe(6);
  });

  it("the same request twice writes once", async () => {
    const s = await shop(), key = newId(), body = { type: "income", accountId: s.bank, amount: 25_000, category: "rent" };
    const [a, b] = [await s.entry(body, s.owner, key), await s.entry(body, s.owner, key)];
    expect(b.body).toEqual(a.body);
    expect(await s.of(s.bank)).toBe(1_025_000);
    const fin = await s.ok(s.get(`/finance?from=${day()}&to=${day()}`));
    expect([fin.otherIncome, fin.flow[0].otherIn]).toEqual([[{ category: "rent", amount: 25_000 }], 25_000]);
  });

  it("loans: what is left, never more back than was lent, also when two pay at once", async () => {
    const s = await shop();
    await s.ok(s.entry({ type: "loan", direction: "taken", accountId: s.bank, amount: 500_000, party: "BRAC Bank" }));
    const { loans } = await s.all(), id = loans[0].id;
    expect(loans[0]).toMatchObject({ direction: "taken", party: "BRAC Bank", amount: 500_000, back: 0, left: 500_000 });
    const pay = (amount: number) => s.entry({ type: "loan_back", accountId: s.bank, loanId: id, amount, fee: 2_000 });
    const r = await Promise.all([pay(300_000), pay(300_000)]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 400]);
    expect((await s.all()).loans[0]).toMatchObject({ back: 300_000, left: 200_000 });
    expect(await s.of(s.bank)).toBe(1_000_000 + 500_000 - 302_000);
    await s.ok(s.entry({ type: "loan", direction: "given", accountId: s.bank, amount: 40_000, party: "Rahim" }));
    const o = await s.ok(s.get("/finance/balance"));
    const line = (side: "have" | "owe", key: string) => o[side].find((l: any) => l.key === key).amount;
    expect([line("owe", "loansTaken"), line("have", "loansGiven"), line("have", "accounts")]).toEqual([200_000, 40_000, (await s.all()).total]);
    expect(o.net).toBe(o.haveTotal - o.oweTotal);
    await s.ok(s.entry({ type: "income", accountId: s.bank, amount: 9_000, category: "scrap" }));
    const report = async (key: string) => JSON.stringify(await s.ok(s.get(`/reports/${key}?from=${day()}&to=${day()}`)));
    expect(await report("loans")).toContain("BRAC Bank");
    expect(await report("other-income")).toContain("City Bank");
  });

  it("correction: the difference to what was counted, with a reason", async () => {
    const s = await shop();
    expect((await s.entry({ type: "correction", accountId: s.bank, counted: 990_000, reason: "" })).status).toBe(400);
    expect((await s.ok(s.entry({ type: "correction", accountId: s.bank, counted: 990_000, reason: "Yearly charge" }))).amount).toBe(-10_000);
    expect(await s.of(s.bank)).toBe(990_000);
    expect((await s.post(`/accounts/${s.bank}/close`)).body.error.details.reason).toBe("not_empty");
  });
});

describe("who may", () => {
  it("permission, plan, branch and other shops", async () => {
    const s = await shop(), cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    expect((await cashier.get(s.path("/accounts"))).status).toBe(403);
    expect(codeOf(await s.entry({ type: "capital", accountId: s.bank, amount: 1_000 }, cashier))).toBe("forbidden");
    const other = await approvedShop(url, staff, "plan_enterprise");
    expect((await other.owner.get(`/t/${other.slug}/accounts`)).body.accounts).toEqual([]);
    expect((await other.owner.get(`/t/${other.slug}/accounts/${s.bank}/statement`)).status).toBe(404);
    expect((await other.owner.get(s.path("/accounts"))).status).toBeGreaterThanOrEqual(403);
    const small = await approvedShop(url, staff, "plan_lite");
    expect(codeOf(await small.owner.send("POST", `/t/${small.slug}/accounts`, { kind: "bank", name: "B", startDay: day() }, { "idempotency-key": newId() }))).toBe("feature_locked");
  });
});
