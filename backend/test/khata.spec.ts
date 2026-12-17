// Khata, reminders, the public statement, suppliers and expenses (H4).
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ageItems } from "@devengine/core/khata";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: MoneyShop, cashier: Client, accountant: Client, jobs: ShopJobs;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const day = (ago: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(Date.now() - ago * 86_400_000);

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  s = await moneyShop(url, await staffClient(url, admin, "owner"), admin);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  accountant = await memberClient(url, admin, s.tenantId, "role_accountant");
  jobs = app.get(ShopJobs, { strict: false });
});
afterAll(async () => {
  expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId); // every balance still equals its ledger
  await admin.end();
  await app.close();
});

describe("khata", () => {
  it("credit given and money received move the balance; the running balance is right; a reversal undoes one", async () => {
    const c = await s.customer({ openingDue: 50_000 });
    expect(c.due).toBe(50_000);
    await s.ok(s.khata(c.id, { kind: "gave", amount: 20_000, note: "Wire" }));
    const got = await s.ok(s.khata(c.id, { kind: "got", amount: 30_000, method: "cash", sessionId: s.session1 }));
    expect(got).toMatchObject({ entry: { refType: "collection", balance: 40_000, branchId: s.branch1 }, balance: { due: 40_000 } });
    expect((await s.ledger(c.id)).map((e) => e.balance)).toEqual([40_000, 70_000, 50_000]);
    const rev = await s.ok(s.post(`/khata/${got.entry.id}/reverse`, { reason: "Wrong customer" }));
    expect(rev).toMatchObject({ entry: { kind: "gave", reverses: got.entry.id, sessionId: s.session1 }, balance: { due: 70_000 } });
    expect((await s.ledger(c.id)).find((e) => e.id === got.entry.id).reversedBy).toBe(rev.entry.id);
    expect(codeOf(await s.post(`/khata/${got.entry.id}/reverse`, { reason: "Again please" }))).toBe("version_conflict");
    expect((await s.post(`/khata/${rev.entry.id}/reverse`, { reason: "Undo the undo" })).status).toBe(400);
  });

  it("a double tap on Reverse makes one reversal; the same key makes one entry", async () => {
    const c = await s.customer();
    const key = newId();
    const two = await Promise.all([s.post(`/customers/${c.id}/khata`, { kind: "gave", amount: 1_000 }, key), s.post(`/customers/${c.id}/khata`, { kind: "gave", amount: 1_000 }, key)]);
    expect(two.filter((r) => r.status === 201).length).toBeGreaterThan(0);
    const [e] = await s.ledger(c.id);
    expect(await s.balance(c.id)).toMatchObject({ due: 1_000 });
    const r = await Promise.all(Array.from({ length: 5 }, () => s.post(`/khata/${e.id}/reverse`, { reason: "Typed twice" })));
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(await s.balance(c.id)).toMatchObject({ due: 0 });
  });

  it("only cash goes into the drawer, and the drawer counts it", async () => {
    const c = await s.customer();
    const before = (await s.summary()).expected;
    expect((await s.khata(c.id, { kind: "got", amount: 5_000, method: "bkash", sessionId: s.session1 })).status).toBe(400);
    await s.ok(s.khata(c.id, { kind: "got", amount: 5_000, method: "cash", sessionId: s.session1 }));
    await s.ok(s.khata(c.id, { kind: "got", amount: 7_000, method: "bkash", trxId: "BK1" }));
    expect((await s.summary()).expected - before).toBe(5_000);
    expect(await s.balance(c.id)).toMatchObject({ due: -12_000 }); // paid in advance
  });

  it("works out how old a balance is like packages/core does", async () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let n = 0; n < 6; n++) {
      const c = await s.customer();
      for (let i = 0; i < 12; i++) await s.ok(s.khata(c.id, { kind: rnd(3) ? "gave" : "got", amount: 100 + rnd(90_000), date: day(rnd(130)), ...(rnd(2) ? { note: "x" } : {}) }));
      const items = (await s.ledger(c.id)).map((e) => ({ at: e.at, amount: e.kind === "gave" ? e.amount : -e.amount }));
      const want = ageItems(items, new Date());
      expect((await s.ok(s.get(`/customers/${c.id}`))).khata.ageing).toEqual(want);
      const account = (await s.ok(s.get("/khata"))).accounts.find((a: any) => a.customerId === c.id);
      if (account) expect(account.ageing).toEqual(want);
    }
  });

  it("pages keep the running balance, and a future date is refused", async () => {
    const c = await s.customer();
    for (let i = 1; i <= 7; i++) await s.ok(s.khata(c.id, { kind: "gave", amount: i * 100 }));
    const seen: number[] = [];
    for (let cursor = ""; ; ) {
      const p = await s.ok(s.get(`/customers/${c.id}/khata?limit=3${cursor && `&cursor=${cursor}`}`));
      seen.push(...p.items.map((e: any) => e.balance));
      if (!p.nextCursor) break;
      cursor = p.nextCursor;
    }
    expect(seen).toEqual([2_800, 2_100, 1_500, 1_000, 600, 300, 100]);
    expect((await s.khata(c.id, { kind: "gave", amount: 100, date: day(-2) })).status).toBe(400);
  });

  it("a photo is private: only people who may see the khata get it, and never from the public files", async () => {
    const c = await s.customer();
    const { entry } = await s.ok(s.khata(c.id, { kind: "gave", amount: 900, photo: PNG }));
    expect(entry.hasPhoto).toBe(true);
    const ask = (token?: string) => fetch(`${url}${s.path(`/khata/${entry.id}/photo`)}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    const r = await ask(s.owner.token);
    expect([r.status, r.headers.get("content-type")?.startsWith("image/")]).toEqual([200, true]);
    expect((await ask()).status).toBe(401);
    const stock = await memberClient(url, admin, s.tenantId, "role_inventory");
    expect((await ask(stock.token)).status).toBe(403);
  });

  it("cashiers write in the khata but can't reverse; a customer who owes can't be removed", async () => {
    const c = await s.customer();
    const { entry } = await s.ok(s.khata(c.id, { kind: "gave", amount: 500 }, cashier));
    expect((await s.post(`/khata/${entry.id}/reverse`, { reason: "Let me" }, newId(), cashier)).status).toBe(403);
    expect((await s.post(`/customers/${c.id}/archive`, {})).status).toBeGreaterThanOrEqual(400);
  });

  it("history can't be changed by the app", async () => {
    const c = await connect("app");
    await c.query("select set_config('app.tenant_id', $1, false)", [s.tenantId]);
    for (const t of ["khata_entries", "supplier_entries", "gift_card_txns", "loyalty_txns"]) {
      await expect(c.query(`update ${t} set by_name = 'x'`)).rejects.toMatchObject({ code: "42501" });
      await expect(c.query(`delete from ${t}`)).rejects.toMatchObject({ code: "42501" });
    }
    await c.end();
  });
});

describe("statement links", () => {
  it("show this customer's statement and nothing else, count views, and stop when revoked or expired", async () => {
    const c = await s.customer({ nameEn: "Rahima Begum", notes: "secret note", creditLimit: 777_700 });
    await s.ok(s.khata(c.id, { kind: "gave", amount: 12_300, note: "private remark" }));
    const other = await s.customer({ nameEn: "Somebody Else" });
    await s.ok(s.khata(other.id, { kind: "gave", amount: 99_900 }));
    const { token } = await s.ok(s.post(`/customers/${c.id}/statement-links`, { days: 5 }));
    const anyone = client(url);
    const r = await anyone.get(`/store/${s.slug}/statements/${token}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ customer: { nameEn: "Rahima Begum" }, due: 12_300, entries: [{ amount: 12_300, balance: 12_300 }] });
    const text = JSON.stringify(r.body);
    for (const hidden of ["secret note", "private remark", c.phone, "777700", "Somebody Else", c.id, s.owner.userId, "Shop Owner"]) expect(text, hidden).not.toContain(hidden);
    expect(r.res.headers.get("x-robots-tag")).toBe("noindex");
    expect((await s.ok(s.get(`/customers/${c.id}`))).khata.links[0]).toMatchObject({ token, views: 1 });
    expect((await anyone.get(`/store/other-shop/statements/${token}`)).status).toBe(404);
    await s.ok(s.post(`/statement-links/${token}/revoke`));
    expect((await anyone.get(`/store/${s.slug}/statements/${token}`)).status).toBe(404);
    const second = (await s.ok(s.post(`/customers/${c.id}/statement-links`, { days: 1 }))).token;
    await admin.query("update share_links set expires_at = now() - interval '1 minute' where token = $1", [second]);
    expect((await anyone.get(`/store/${s.slug}/statements/${second}`)).status).toBe(404);
  });
});

describe("reminders", () => {
  it("the morning run texts who is due, moves the date on, and lets paid-up customers go", async () => {
    const owes = await s.customer({ nameEn: "Owes" }), paid = await s.customer({ nameEn: "Paid" }), silent = await s.customer({ nameEn: "Silent", optInSms: false });
    for (const c of [owes, paid, silent]) {
      await s.ok(s.khata(c.id, { kind: "gave", amount: 10_000 }));
      await s.ok(s.put(`/customers/${c.id}/reminder`, { channel: "sms", everyDays: 7 }));
    }
    await s.ok(s.khata(paid.id, { kind: "got", amount: 10_000, method: "cash" }));
    await admin.query("update reminders set next_at = now() - interval '1 hour' where tenant_id = $1", [s.tenantId]);
    const ten = new Date(`${day(0)}T10:00:00+06:00`);
    await jobs.remind(ten.getTime() > Date.now() ? ten : new Date(ten.getTime() + 86_400_000));
    const of = async (id: string) => (await s.ok(s.get(`/customers/${id}`))).khata;
    expect((await of(owes.id)).messages).toMatchObject([{ kind: "reminder", status: "sent", channel: "sms" }]);
    expect((await of(owes.id)).messages[0].body).toContain("৳100");
    expect(Date.parse((await of(owes.id)).reminder.nextAt)).toBeGreaterThan(Date.now() + 5 * 86_400_000);
    expect((await of(silent.id)).messages).toMatchObject([{ status: "blocked_opt_out" }]);
    expect((await of(paid.id)).messages).toEqual([]);
    expect((await of(paid.id)).reminder.active).toBe(false);
    // what the quiet hours hold back is listed on the khata page
    const { id } = (await of(owes.id)).messages[0];
    await admin.query("update messages set status = 'held_dnd', send_at = now() + interval '8 hours' where id = $1", [id]);
    expect((await s.ok(s.get("/khata"))).held).toMatchObject([{ id, status: "held_dnd", customerId: owes.id }]);
  });

  it("the same request twice adds one customer and one supplier", async () => {
    const k = newId(), k2 = newId();
    const c = () => s.post("/customers", { nameEn: "Twice", phone: "01899000001" }, k), v = () => s.post("/suppliers", { name: "Twice Ltd", phone: "01719000001" }, k2);
    const [a, b, x, y] = [await s.ok(c()), await s.ok(c()), await s.ok(v()), await s.ok(v())];
    expect([b.id, y.id]).toEqual([a.id, x.id]);
    expect((await s.owner.send("POST", s.path("/customers"), { nameEn: "No key", phone: "01899000002" })).status).toBe(400);
  });
});

describe("suppliers", () => {
  it("goods received are owed; payments can't be more than that; a reversal brings it back; goods sent back take it off", async () => {
    const p = await s.product();
    const id = (await s.ok(s.post("/suppliers", { name: "Singer", phone: "01712000000", opening: 40_000 }))).id;
    await s.ok(s.post("/grns", { supplierId: id, branchId: s.branch1, lines: [{ productId: p.id, qty: 10, cost: 10_000 }], charges: [{ label: "Van", amount: 5_000 }] }));
    const now = async () => (await s.ok(s.get("/suppliers"))).find((x: any) => x.id === id);
    expect(await now()).toMatchObject({ payable: 145_000, ageing: { b0: 145_000, total: 145_000 } });
    const pay = (b: object) => s.post(`/suppliers/${id}/payments`, { branchId: s.branch1, ...b });
    expect((await pay({ amount: 150_000, method: "cash" })).body.error.message).toMatch(/only ৳1,450/);
    expect((await pay({ amount: 10_000, method: "cheque" })).status).toBe(400);
    const done = await s.ok(pay({ amount: 45_000, method: "bank", reference: "TT-9" }));
    expect(done).toMatchObject({ entry: { kind: "payment", balance: 100_000 }, supplier: { payable: 100_000 } });
    expect(done.entry.number).toMatch(/^SP-\d{4}-0001$/);
    expect((await now()).paidThisMonth).toBe(45_000);
    const back = await s.ok(s.post(`/supplier-entries/${done.entry.id}/reverse`, { reason: "Cheque bounced" }));
    expect(back.supplier.payable).toBe(145_000);
    expect((await now()).paidThisMonth).toBe(0);
    expect(codeOf(await s.post(`/supplier-entries/${done.entry.id}/reverse`, { reason: "Once more" }))).toBe("version_conflict");
    const ret = await s.ok(s.post(`/suppliers/${id}/returns`, { branchId: s.branch1, reason: "Broken in the box", lines: [{ productId: p.id, qty: 3, cost: 10_000 }] }));
    expect(ret).toMatchObject({ ret: { total: 30_000 }, supplier: { payable: 115_000 } });
    expect((await s.level(p.id)).onHand).toBe(7);
    expect((await s.post(`/suppliers/${id}/returns`, { branchId: s.branch1, reason: "Too many", lines: [{ productId: p.id, qty: 8, cost: 10_000 }] })).status).toBe(409);
    expect((await s.ok(s.get(`/suppliers/${id}/ledger`))).items.map((e: any) => [e.kind, e.balance])).toEqual([["return", 115_000], ["bill", 145_000], ["payment", 100_000], ["bill", 145_000], ["opening", 40_000]]);
  });

  it("parallel payments can't pay more than is owed, nor take more from the drawer than it holds", async () => {
    const id = (await s.ok(s.post("/suppliers", { name: "Vision", phone: "01713000000", opening: 100_000 }))).id;
    const r = await Promise.all(Array.from({ length: 8 }, () => s.post(`/suppliers/${id}/payments`, { branchId: s.branch1, amount: 30_000, method: "bank", reference: "X" })));
    expect(r.filter((x) => x.status === 201)).toHaveLength(3);
    const big = (await s.ok(s.post("/suppliers", { name: "Big", phone: "01714000000", opening: 90_000_000 }))).id;
    const drawer = (await s.summary(s.session2)).expected;
    const cash = await Promise.all(Array.from({ length: 4 }, () => s.post(`/suppliers/${big}/payments`, { branchId: s.branch2, amount: Math.ceil(drawer * 0.4), method: "cash", sessionId: s.session2 })));
    expect(cash.filter((x) => x.status === 201)).toHaveLength(2);
    expect((await s.summary(s.session2)).expected).toBeGreaterThanOrEqual(0);
  });

  it("cashiers see neither suppliers nor expenses; accountants pay them", async () => {
    expect((await cashier.get(s.path("/suppliers"))).status).toBe(403);
    expect((await cashier.get(s.path("/expenses"))).status).toBe(403);
    const id = (await s.ok(s.post("/suppliers", { name: "Minister", phone: "01715000000", opening: 1_000 }))).id;
    expect((await s.post(`/suppliers/${id}/payments`, { branchId: s.branch1, amount: 1_000, method: "cash" }, newId(), accountant)).status).toBe(201);
  });
});

describe("expenses", () => {
  it("a new shop has the usual categories; cash comes out of the drawer; a cancelled expense puts it back", async () => {
    const cats = await s.ok(s.get("/expense-categories"));
    expect(cats).toHaveLength(10);
    const before = (await s.summary()).expected;
    const e = await s.ok(s.post("/expenses", { branchId: s.branch1, categoryId: cats[6].id, amount: 4_000, method: "cash", sessionId: s.session1, vendor: "Tea stall", receipt: PNG }));
    expect(e).toMatchObject({ fromDrawer: true, hasReceipt: true, number: expect.stringMatching(/^EXP-\d{4}-0001$/) });
    expect((await s.summary()).expected).toBe(before - 4_000);
    expect((await s.post("/expenses", { branchId: s.branch1, categoryId: cats[0].id, amount: 900_000_000, method: "cash", sessionId: s.session1 })).body.error.message).toMatch(/drawer/);
    await s.ok(s.post("/expenses", { branchId: s.branch1, categoryId: cats[0].id, amount: 100_000, method: "bank", date: day(40) }));
    const month = await s.ok(s.get(`/expenses?from=${day(1)}`));
    expect([month.total, month.items.length]).toEqual([4_000, 1]);
    await s.ok(s.post(`/expenses/${e.id}/void`, { reason: "Not ours" }));
    expect((await s.summary()).expected).toBe(before);
    expect(codeOf(await s.post(`/expenses/${e.id}/void`, { reason: "Not ours" }))).toBe("version_conflict");
    expect((await s.ok(s.get(`/expenses?from=${day(1)}`))).total).toBe(0);
    expect((await s.post("/expense-categories", { nameEn: "rent" })).status).toBe(409);
  });
});

describe("random entries", () => {
  it("balances always equal their ledgers, also under parallel writes", async () => {
    const t = await moneyShop(url, await staffClient(url, admin, "owner"), admin);
    const people = [await t.customer(), await t.customer()], supplier = (await t.ok(t.post("/suppliers", { name: "R", phone: "01716000000", opening: 5_000_000 }))).id;
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let round = 0; round < 8; round++) {
      await Promise.all(Array.from({ length: 10 }, () => {
        const c = people[rnd(2)], amount = 1 + rnd(50_000);
        switch (rnd(4)) {
          case 0: return t.khata(c.id, { kind: "gave", amount });
          case 1: return t.khata(c.id, { kind: "got", amount, method: "cash", ...(rnd(2) ? { sessionId: t.session1 } : {}) });
          case 2: return t.post(`/suppliers/${supplier}/payments`, { branchId: t.branch1, amount, method: "bank", reference: "R" });
          default: return t.ledger(c.id).then((l) => { const e = l.find((x) => !x.reversedBy && !x.reverses); return e ? t.post(`/khata/${e.id}/reverse`, { reason: "random" }) : { status: 200 }; });
        }
      })).then((all) => all.forEach((r: any) => expect([200, 201, 409], JSON.stringify(r.body)).toContain(r.status)));
    }
    for (const c of people) expect((await t.balance(c.id)).due).toBe((await t.ledger(c.id)).reduce((n, e) => n + (e.kind === "gave" ? e.amount : -e.amount), 0));
    expect((await jobs.verifyLedgers()).wrong).not.toContain(t.tenantId);
    await admin.query("update customer_balances set due = due + 1 where customer_id = $1", [people[0].id]);
    expect((await jobs.verifyLedgers()).wrong).toContain(t.tenantId);
    await admin.query("update customer_balances set due = due - 1 where customer_id = $1", [people[0].id]);
  }, 60_000);
});
