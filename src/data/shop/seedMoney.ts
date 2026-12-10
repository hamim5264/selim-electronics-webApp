// Phase D demo data: customer groups and credit limits, khata activity, reminders and a share link,
// supplier payments, promotions, gift cards, loyalty points, a week of register sessions, expenses and
// the turnover brought forward. Everything goes through the real transactions, so the ledgers reconcile.
import type { Tenant } from "../types";
import { khataEntryTx, createShareLinkTx, queueMessageTx, reverseKhataTx, setReminderTx, supplierPaymentTx, dhakaMonth } from "./ledger";
import { addExpenseTx, cashMoveTx, closeSessionTx, issueGiftCardTx, openSessionTx, pointsToEarn, postPoints, sessionSummary } from "./money";
import type { Promotion, ShopDb } from "./types";

const DAY = 86400000;
const tk = (n: number) => Math.round(n * 100);
/** A moment `daysAgo` days before `now`, at hh:mm Bangladesh time. */
export function dhakaAt(now: Date, daysAgo: number, hour: number, minute = 0): Date {
  const local = new Date(now.getTime() + 6 * 3600000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysAgo, hour, minute) - 6 * 3600000);
}
const safe = (d: ShopDb, f: (d: ShopDb) => ShopDb): ShopDb => { try { return f(d); } catch { return d; } };

function promotionsFor(d: ShopDb, t: Tenant, start: Date, now: Date): Promotion[] {
  const base = { channels: ["pos", "online"] as ("pos" | "online")[], startsAt: start.toISOString(), endsAt: new Date(now.getTime() + 25 * DAY).toISOString(), active: true, createdAt: start.toISOString(), stackable: false };
  const cat = (id: string) => (d.categories.some(c => c.id === id) ? id : d.categories[0]?.id ?? "");
  const out: Promotion[] = [];
  switch (t.vertical) {
    case "electronics":
      out.push(
        { ...base, id: "promo_fans", name: "Summer fans: 10% off", nameBn: "গরমের ফ্যান: ১০% ছাড়", type: "percent_off", scope: { categoryIds: [cat("cat_fans")] }, value: 10, priority: 10 },
        { ...base, id: "promo_bulbs", name: "LED bulbs: buy 2 get 1 free", nameBn: "এলইডি বাল্ব: ২টা কিনলে ১টা ফ্রি", type: "bxgy", scope: { categoryIds: [cat("cat_lighting")] }, value: 0, buyQty: 2, getQty: 1, getPercentOff: 100, priority: 20 },
        { ...base, id: "promo_eid500", name: "EID500: ৳500 off over ৳5,000", nameBn: "EID500: ৳৫,০০০ এর বেশিতে ৳৫০০ ছাড়", type: "amount_off", applyTo: "order", scope: { all: true }, value: tk(500), minAmount: tk(5000), couponCode: "EID500", usageLimit: 200, perCustomerLimit: 1, priority: 5, stackable: true },
        { ...base, id: "promo_boishakh", name: "Pohela Boishakh 5%", nameBn: "পহেলা বৈশাখ ৫%", type: "percent_off", scope: { all: true }, value: 5, priority: 1, startsAt: new Date(start.getTime() - 200 * DAY).toISOString(), endsAt: new Date(start.getTime() - 190 * DAY).toISOString() },
      );
      break;
    case "fashion": {
      const tee = d.products.find(p => p.sku === "TSH");
      out.push(
        { ...base, id: "promo_women15", name: "Eid collection: 15% off women's wear", nameBn: "ঈদ কালেকশন: নারীদের পোশাকে ১৫% ছাড়", type: "percent_off", scope: { categoryIds: [cat("cat_women")] }, value: 15, priority: 10 },
        ...(tee ? [{ ...base, id: "promo_tee3", name: "Any 3 T-shirts for ৳1,350", nameBn: "যেকোনো ৩টি টি-শার্ট ৳১,৩৫০", type: "bundle_price" as const, scope: { productIds: [tee.id] }, value: tk(1350), bundleQty: 3, priority: 20 }] : []),
        { ...base, id: "promo_rang10", name: "RANG10: 10% off over ৳2,000", nameBn: "RANG10: ৳২,০০০ এর বেশিতে ১০%", type: "percent_off", scope: { all: true }, value: 10, minAmount: tk(2000), couponCode: "RANG10", perCustomerLimit: 1, priority: 5, stackable: true },
      );
      break;
    }
    case "pharmacy":
      out.push(
        { ...base, id: "promo_tier", name: "Spend more, save more", nameBn: "বেশি কিনুন, বেশি বাঁচান", type: "tiered", scope: { categoryIds: [cat("cat_care"), cat("cat_dev")] }, value: 0, tiers: [{ minAmount: tk(1000), pct: 5 }, { minAmount: tk(2000), pct: 8 }], priority: 10 },
        { ...base, id: "promo_health50", name: "HEALTH50: ৳50 off over ৳500", nameBn: "HEALTH50: ৳৫০০ এর বেশিতে ৳৫০ ছাড়", type: "amount_off", applyTo: "order", scope: { all: true }, value: tk(50), minAmount: tk(500), couponCode: "HEALTH50", priority: 5, stackable: true },
      );
      break;
    default: {
      const first = d.categories[0];
      if (first) out.push({ ...base, id: "promo_weekend", name: `Weekend: 5% off ${first.nameEn}`, nameBn: `সাপ্তাহিক ছুটি: ${first.nameBn} ৫% ছাড়`, type: "percent_off", scope: { categoryIds: [first.id] }, value: 5, daysOfWeek: [5, 6], priority: 10 });
      out.push({ ...base, id: "promo_save50", name: "SAVE50: ৳50 off over ৳1,000", nameBn: "SAVE50: ৳১,০০০ এর বেশিতে ৳৫০ ছাড়", type: "amount_off", applyTo: "order", scope: { all: true }, value: tk(50), minAmount: tk(1000), couponCode: "SAVE50", priority: 5, stackable: true });
    }
  }
  return out;
}

const TURNOVER_TARGET: Record<string, number> = { electronics: tk(7200000), fashion: tk(4650000), pharmacy: tk(3800000), grocery: tk(1400000), wholesale: tk(6000000) };

export function seedPhaseD(db: ShopDb, t: Tenant, now: Date, start: Date): ShopDb {
  let d: ShopDb = db;
  const owner = t.ownerName;
  const cx = (when: Date, by = owner) => ({ now: when, by });
  const branches = t.branches.map(b => b.id);
  const main = branches[0];
  const isEl = t.vertical === "electronics";

  // ── customer groups and credit limits ──
  const trade = d.priceLists.find(p => p.kind === "dealer");
  d = {
    ...d,
    customerGroups: [
      { id: "cg_regular", name: "Regular", nameBn: "নিয়মিত" },
      { id: "cg_vip", name: "VIP", nameBn: "ভিআইপি", discountPct: 3 },
      { id: "cg_trade", name: isEl ? "Contractors" : t.vertical === "pharmacy" ? "Clinics" : "Trade buyers", nameBn: isEl ? "ঠিকাদার" : t.vertical === "pharmacy" ? "ক্লিনিক" : "পাইকারি ক্রেতা", priceListId: trade?.id ?? null },
    ],
  };
  const setup: Record<string, { groupId: string; creditLimit?: number }> = {
    c1: { groupId: "cg_regular", creditLimit: tk(15000) }, c2: { groupId: "cg_vip" }, c3: { groupId: "cg_trade", creditLimit: tk(50000) },
    c4: { groupId: "cg_regular" }, c5: { groupId: "cg_regular", creditLimit: tk(5000) },
  };
  d = { ...d, customers: d.customers.map(c => (setup[c.id] ? { ...c, ...setup[c.id] } : c)) };
  const has = (id: string) => d.customers.some(c => c.id === id);

  // ── khata activity ──
  if (has("c1")) {
    d = safe(d, x => khataEntryTx(x, { customerId: "c1", kind: "gave", amount: tk(2500), note: isEl ? "Wiring materials on credit" : "Goods on credit" }, cx(dhakaAt(now, 15, 17, 20))).db);
    d = safe(d, x => khataEntryTx(x, { customerId: "c1", kind: "got", amount: tk(3000), method: "cash", branchId: main }, cx(dhakaAt(now, 8, 12, 5))).db);
    d = safe(d, x => {
      const r = khataEntryTx(x, { customerId: "c1", kind: "gave", amount: tk(500), note: "Bulbs" }, cx(dhakaAt(now, 6, 11, 0)));
      return reverseKhataTx(r.db, r.entry.id, "Entered twice by mistake", cx(dhakaAt(now, 6, 11, 4)));
    });
  }
  if (has("c3")) {
    d = safe(d, x => khataEntryTx(x, { customerId: "c3", kind: "got", amount: tk(10000), method: "bkash", trxId: "BKX7Q2M9LP", branchId: main }, cx(dhakaAt(now, 20, 16, 40))).db);
    d = safe(d, x => khataEntryTx(x, { customerId: "c3", kind: "gave", amount: tk(6200), note: isEl ? "Site: Mirpur 10 flat" : "Bulk order on credit" }, cx(dhakaAt(now, 5, 14, 15))).db);
    d = safe(d, x => setReminderTx(x, { customerId: "c3", channel: "sms", everyDays: 7 }, cx(dhakaAt(now, 2, 11, 0))));
    d = safe(d, x => createShareLinkTx(x, "c3", cx(dhakaAt(now, 2, 11, 2))).db);
  }
  const shopName = d.settings.nameEn;
  for (const [id, days, channel] of [["c3", 2, "sms"], ["c5", 6, "whatsapp"]] as const) {
    const c = d.customers.find(x => x.id === id);
    if (!c || c.due <= 0) continue;
    d = safe(d, x => queueMessageTx(x, { channel, to: c.phone, customerId: c.id, kind: "reminder", body: `Dear ${c.nameEn}, ৳${(c.due / 100).toLocaleString("en-IN")} is due at ${shopName}. Thank you.` }, cx(dhakaAt(now, days, 11, 10)), { smsLimit: -1 }).db);
  }

  // ── suppliers: part-pay the first receipt, an older balance with the second ──
  const bill = d.supplierEntries.find(e => e.kind === "bill");
  if (bill) d = safe(d, x => supplierPaymentTx(x, { supplierId: bill.supplierId, amount: Math.round(bill.amount * 0.6 / 100) * 100, method: "bank", reference: "DBBL-TRF-448120", branchId: main }, cx(dhakaAt(now, 10, 15, 0))).db);
  const second = d.suppliers[1];
  if (second) d = safe(d, x => ({ ...x, supplierEntries: [...x.supplierEntries, { id: `se_open_${second.id}`, supplierId: second.id, kind: "opening" as const, amount: tk(15000), note: "Balance brought forward", at: start.toISOString(), by: "seed" }], suppliers: x.suppliers.map(s => (s.id === second.id ? { ...s, payable: s.payable + tk(15000) } : s)) }));

  // ── promotions ──
  d = { ...d, promotions: promotionsFor(d, t, start, now) };

  // ── gift cards ──
  if (has("c2")) d = safe(d, x => issueGiftCardTx(x, { amount: tk(2000), customerId: "c2", method: "cash", branchId: main, note: "Birthday gift" }, cx(dhakaAt(now, 12, 13, 0))).db);
  d = safe(d, x => issueGiftCardTx(x, { amount: tk(5000), method: "bkash", trxId: "BKG55H2TQ1", branchId: main, expiresAt: new Date(now.getTime() + 180 * DAY).toISOString() }, cx(dhakaAt(now, 4, 18, 30))).db);

  // ── loyalty: points earned on past sales ──
  d = { ...d, loyaltyTxns: [...d.loyaltyTxns], customers: [...d.customers] };
  d.sales = d.sales.map(s => {
    if (!s.customerId || s.status !== "completed") return s;
    const earned = pointsToEarn(d, s);
    if (!earned) return s;
    postPoints(d, { customerId: s.customerId, kind: "earn", points: earned, saleId: s.id, at: s.createdAt, by: "seed" });
    return { ...s, loyalty: { earned, redeemed: 0 } };
  });

  // ── register sessions: the last seven days closed, today open on each shop's first counter ──
  const stores = t.branches.filter(b => b.kind === "store").map(b => b.id);
  const regs = t.registers.filter(r => stores.includes(r.branchId));
  const float = { "1000": 2, "500": 4, "100": 8, "50": 4, "20": 5, "10": 10 };
  for (let day = 7; day >= 1; day--) {
    for (const rg of regs) {
      const dayStart = dhakaAt(now, day, 0, 0).toISOString(), dayEnd = dhakaAt(now, day - 1, 0, 0).toISOString();
      const mine = d.sales.filter(s => s.registerId === rg.id && !s.sessionId && s.createdAt >= dayStart && s.createdAt < dayEnd);
      if (!mine.length) continue;
      const first = mine.reduce((a, s) => (s.createdAt < a ? s.createdAt : a), mine[0].createdAt);
      const last = mine.reduce((a, s) => (s.createdAt > a ? s.createdAt : a), mine[0].createdAt);
      const openAt = new Date(Math.min(dhakaAt(now, day, 9, 30).getTime(), new Date(first).getTime() - 15 * 60000));
      const closeAt = new Date(Math.max(dhakaAt(now, day, 21, 15).getTime(), new Date(last).getTime() + 15 * 60000));
      const by = rg.branchId === main ? "Arif Hasan" : "Shirin Sultana";
      try {
        const o = openSessionTx(d, { registerId: rg.id, branchId: rg.branchId, denoms: float }, cx(openAt, by));
        d = o.db;
        const sid = o.session.id;
        const ids = new Set(mine.map(s => s.id));
        d = { ...d, sales: d.sales.map(s => (ids.has(s.id) ? { ...s, sessionId: sid } : s)), returns: d.returns.map(r => (r.branchId === rg.branchId && !r.sessionId && r.at >= openAt.toISOString() && r.at <= closeAt.toISOString() ? { ...r, sessionId: sid } : r)) };
        if (rg.branchId === main) d = safe(d, x => addExpenseTx(x, { branchId: main, categoryId: "ec_tea", amount: tk(80 + (day % 3) * 40), method: "cash", fromDrawer: true, sessionId: sid, note: "Tea for staff" }, cx(new Date(openAt.getTime() + 3 * 3600000), by)).db);
        if (day === 3 && rg.branchId === main) d = safe(d, x => cashMoveTx(x, { sessionId: sid, kind: "cash_out", reason: "bank_deposit", amount: tk(5000), note: "DBBL deposit slip 2211" }, cx(new Date(openAt.getTime() + 5 * 3600000), by)).db);
        const expected = sessionSummary(d, d.sessions.find(s => s.id === sid)!).expected;
        const short = day === 4 && rg.branchId === main;
        // the demo's held sale is parked "50 minutes ago": it didn't exist when these past sessions closed
        const held = d.held;
        d = { ...closeSessionTx({ ...d, held: [] }, { sessionId: sid, counted: expected - (short ? tk(150) : day % 2 ? tk(20) : 0), note: short ? "Gave ৳150 too much change on a cash sale" : undefined }, cx(closeAt, by)).db, held };
      } catch { /* a busy demo day: leave it */ }
    }
  }
  for (const b of stores) {
    const rg = t.registers.find(r => r.branchId === b);
    if (!rg) continue;
    const unassigned = d.sales.filter(s => s.registerId === rg.id && !s.sessionId && now.getTime() - new Date(s.createdAt).getTime() < DAY);
    const first = unassigned.reduce((a, s) => Math.min(a, new Date(s.createdAt).getTime()), dhakaAt(now, 0, 9, 30).getTime());
    const openAt = new Date(Math.min(first - 10 * 60000, now.getTime() - 5 * 60000));
    try {
      const o = openSessionTx(d, { registerId: rg.id, branchId: b, denoms: float }, cx(openAt, b === main ? "Arif Hasan" : "Shirin Sultana"));
      d = o.db;
      const ids = new Set(unassigned.filter(s => new Date(s.createdAt) >= openAt).map(s => s.id));
      d = { ...d, sales: d.sales.map(s => (ids.has(s.id) ? { ...s, sessionId: o.session.id } : s)) };
      if (b === main) d = safe(d, x => addExpenseTx(x, { branchId: main, categoryId: "ec_tea", amount: tk(60), method: "cash", fromDrawer: true, sessionId: o.session.id, note: "Tea" }, cx(new Date(Math.min(now.getTime() - 60000, openAt.getTime() + 60 * 60000)), "Arif Hasan")).db);
    } catch { /* ignore */ }
  }

  // ── monthly expenses (not from the drawer) ──
  const rent = isEl ? 45000 : t.vertical === "pharmacy" ? 30000 : t.vertical === "fashion" ? 35000 : 18000;
  const monthly: [number, string, number, "bank" | "cash" | "bkash", string][] = [
    [40, "ec_rent", rent, "bank", "Shop rent"], [10, "ec_rent", rent, "bank", "Shop rent"],
    [11, "ec_salary", isEl ? 52000 : 30000, "cash", "Staff salaries"], [41, "ec_salary", isEl ? 52000 : 30000, "cash", "Staff salaries"],
    [5, "ec_power", isEl ? 6800 : 4200, "bkash", "DESCO bill"], [35, "ec_power", isEl ? 7400 : 4600, "bkash", "DESCO bill"],
    [7, "ec_net", 1500, "bkash", "Internet"], [18, "ec_transport", 1200, "cash", "Van to bring stock"], [25, "ec_marketing", 3000, "bkash", "Facebook boost"],
  ];
  for (const [ago, cat, amount, method, note] of monthly) {
    const when = dhakaAt(now, ago, 13, 0);
    if (when < start) continue;
    d = safe(d, x => addExpenseTx(x, { branchId: main, categoryId: cat, amount: tk(amount), method, note, vendor: cat === "ec_power" ? "DESCO" : undefined }, cx(when)).db);
  }

  // ── turnover before the shop moved to DevEngine (feeds the rolling 12-month monitor) ──
  const target = TURNOVER_TARGET[t.vertical] ?? tk(1800000);
  const live = d.sales.filter(s => s.status !== "void");
  const firstMonth = live.reduce((m, s) => { const k = dhakaMonth(new Date(s.createdAt)); return k < m ? k : m; }, dhakaMonth(now));
  const thisMonth = dhakaMonth(now);
  const months: string[] = [];
  for (let k = 11; k >= 0; k--) {
    const x = new Date(Date.UTC(Number(thisMonth.slice(0, 4)), Number(thisMonth.slice(5, 7)) - 1 - k, 15));
    const key = x.toISOString().slice(0, 7);
    if (key < firstMonth) months.push(key);
  }
  const rest = target - live.reduce((s, x) => s + x.total, 0);
  if (rest > 0 && months.length) {
    const weights = months.map((_, i) => [1, 0.9, 1.05, 1.35, 1.1, 0.95, 1, 0.85, 1.2, 1, 0.9, 1][i % 12]);
    const wsum = weights.reduce((a, b) => a + b, 0);
    const turnoverBefore: Record<string, number> = {};
    months.forEach((m, i) => { turnoverBefore[m] = Math.round((rest * weights[i]) / wsum / 10000) * 10000; });
    d = { ...d, turnoverBefore };
  }
  return d;
}
