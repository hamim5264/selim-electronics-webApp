// Delivery back office (docs/phase-E §5–6): courier accounts, zones, COD reconciliation against courier payouts,
// disputes, the blocklist and order settings. Courier fees in a payout are booked as one Transport expense.
import { audit, fail, nextNo, sum, uid, type Ctx } from "./base";
import { COURIERS, maskKey, testCourierKey } from "./couriers";
import { addExpenseTx } from "./money";
import { normalizePhone } from "./smartPaste";
import { codState, matchStatement, statementDifference, statementFees, zoneProblem, type CodState, type ParsedPayout } from "@devengine/core/delivery";
import type { CourierKey, CourierPayout, DeliveryZone, Dispute, DisputeStatus, Order, OrderSettings, PayoutLine, ShopDb } from "./types";

export { parsePayoutCsv, type CodState, type ParsedPayout } from "@devengine/core/delivery";
const iso = (d: Date) => d.toISOString();

// ── COD reconciliation ───────────────────────────────────────────────────────────
export type CodRow = { order: Order; state: CodState; expected: number; paid: number | null; ageDays: number; payoutId: string | null };
/** One row per shipped COD order: what the courier owes us and whether a payout has covered it. */
export function codRows(db: Pick<ShopDb, "orders" | "payouts">, now: Date): CodRow[] {
  const paid = new Map<string, { amount: number; payoutId: string }>();
  db.payouts.forEach(p => p.lines.forEach(l => { if (l.orderId) paid.set(l.orderId, { amount: l.collected, payoutId: p.id }); }));
  return db.orders
    .filter(o => o.shipment && o.shipment.courier !== "manual" && o.shipment.codAmount > 0 && ["shipped", "delivered", "returned"].includes(o.status))
    .map(o => {
      const sh = o.shipment!;
      const p = paid.get(o.id);
      const state = codState(o.status, !!p);
      const deliveredAt = sh.events.find(e => e.status === "delivered")?.at;
      return { order: o, state, expected: o.status === "returned" ? 0 : sh.codAmount, paid: p?.amount ?? null, payoutId: p?.payoutId ?? null, ageDays: deliveredAt ? Math.floor((now.getTime() - new Date(deliveredAt).getTime()) / 86400000) : 0 };
    });
}
export function codTotals(rows: CodRow[]) {
  const awaiting = rows.filter(r => r.state === "awaiting");
  return {
    inTransit: sum(rows.filter(r => r.state === "in_transit"), r => r.order.shipment!.codAmount),
    awaiting: sum(awaiting, r => r.expected), awaitingCount: awaiting.length,
    overdue: awaiting.filter(r => r.ageDays > 7).length,
    paid: sum(rows.filter(r => r.state === "paid"), r => r.paid ?? 0),
  };
}

// ── payout CSV (the parser and the match rule are in packages/core) ──────────────
/** Match each line to its shipment: a line is matched when the collected amount equals the COD we expected. */
export function matchPayout(db: Pick<ShopDb, "orders" | "payouts">, courier: CourierKey, lines: ParsedPayout["lines"]): PayoutLine[] {
  const done = new Set(db.payouts.flatMap(p => p.lines.map(l => l.consignmentId)));
  return matchStatement(lines, cid => {
    const o = db.orders.find(x => x.shipment?.courier === courier && x.shipment.consignmentId === cid);
    return o && { orderId: o.id, returned: o.status === "returned", codAmount: o.shipment!.codAmount, paid: done.has(cid) };
  });
}

export type PayoutInput = { courier: CourierKey; ref: string; amount: number; lines: ParsedPayout["lines"]; branchId: string; method?: "bank" | "bkash" | "nagad" };
export function importPayoutTx(db: ShopDb, input: PayoutInput, ctx: Ctx): { db: ShopDb; payout: CourierPayout } {
  if (!input.lines.length) fail("empty", "The statement has no parcels");
  if (!input.ref.trim()) fail("invalid", "Enter the payout reference");
  if (db.payouts.some(p => p.courier === input.courier && p.ref.trim().toLowerCase() === input.ref.trim().toLowerCase())) fail("duplicate", "That payout was already imported");
  const lines = matchPayout(db, input.courier, input.lines);
  const fees = statementFees(lines);
  let d: ShopDb = { ...db, seq: { ...db.seq }, orders: [...db.orders] };
  const payout: CourierPayout = {
    id: uid("po"), number: nextNo(d, input.branchId, "payout", ctx.now, "PAY", 4), courier: input.courier, ref: input.ref.trim(), amount: Math.round(input.amount),
    receivedAt: iso(ctx.now), lines, difference: statementDifference(input.amount, lines), expenseId: null, by: ctx.by,
  };
  if (fees > 0) {
    const r = addExpenseTx(d, { branchId: input.branchId, categoryId: "ec_transport", amount: fees, method: input.method ?? "bank", vendor: COURIERS.find(c => c.key === input.courier)?.name, note: `Courier fees, payout ${payout.ref}` }, ctx);
    d = r.db;
    payout.expenseId = r.expense.id;
  }
  const ids = new Set(lines.map(l => l.orderId).filter(Boolean) as string[]);
  d.orders = d.orders.map(o => (ids.has(o.id) && o.shipment ? { ...o, shipment: { ...o.shipment, payoutId: payout.id } } : o));
  d = { ...d, payouts: [payout, ...d.payouts] };
  audit(d, ctx, "payout.import", payout.number, { detail: `${input.courier} ${payout.ref} · ${lines.length} parcels · ${lines.filter(l => l.status !== "matched").length} to check` });
  return { db: d, payout };
}

// ── disputes ─────────────────────────────────────────────────────────────────────
export type DisputeInput = { orderId: string; kind: Dispute["kind"]; claimed: number; charged: number; note: string; evidence?: string; branchId: string };
export function openDisputeTx(db: ShopDb, i: DisputeInput, ctx: Ctx): { db: ShopDb; dispute: Dispute } {
  const o = db.orders.find(x => x.id === i.orderId) ?? fail("not_found", "Order not found");
  const sh = o.shipment ?? fail("state", "This order was never shipped");
  if (db.disputes.some(x => x.orderId === i.orderId && x.kind === i.kind && (x.status === "open" || x.status === "sent"))) fail("duplicate", "There is already an open dispute for this");
  if (i.note.trim().length < 3) fail("invalid", "Explain what's wrong");
  const d: ShopDb = { ...db, seq: { ...db.seq } };
  const dispute: Dispute = {
    id: uid("dsp"), number: nextNo(d, i.branchId, "dispute", ctx.now, "DSP", 4), orderId: o.id, courier: sh.courier, kind: i.kind,
    claimed: Math.round(i.claimed), charged: Math.round(i.charged), note: i.note.trim(), evidence: i.evidence, status: "open", credit: null, at: iso(ctx.now), by: ctx.by,
  };
  d.disputes = [dispute, ...db.disputes];
  audit(d, ctx, "dispute.open", dispute.number, { detail: `${o.orderNo} · ${i.kind}` });
  return { db: d, dispute };
}
export function setDisputeTx(db: ShopDb, id: string, status: DisputeStatus, ctx: Ctx, credit?: number): ShopDb {
  const x = db.disputes.find(y => y.id === id) ?? fail("not_found", "Dispute not found");
  if (x.status === "resolved" || x.status === "rejected") fail("state", "This dispute is closed");
  const closed = status === "resolved" || status === "rejected";
  const d = { ...db, disputes: db.disputes.map(y => (y.id === id ? { ...y, status, credit: status === "resolved" ? Math.round(credit ?? y.charged - y.claimed) : y.credit, resolvedAt: closed ? iso(ctx.now) : null } : y)) };
  audit(d, ctx, `dispute.${status}`, x.number);
  return d;
}

// ── couriers ─────────────────────────────────────────────────────────────────────
/** Connect a courier: the key is tested and only its masked form is kept (the real one goes to the vault in phase H). */
export function connectCourierTx(db: ShopDb, c: { courier: CourierKey; apiKey: string; pickupStore: string }, ctx: Ctx): ShopDb {
  if (!testCourierKey(c.courier, c.apiKey)) fail("auth", "The courier rejected that key: check it and try again");
  if (!c.pickupStore.trim()) fail("invalid", "Enter the pickup store");
  const others = db.courierAccounts.filter(a => a.courier !== c.courier);
  const account = { id: uid("ca"), courier: c.courier, pickupStore: c.pickupStore.trim(), isDefault: !others.some(a => a.isDefault), status: "connected" as const, maskedKey: c.courier === "manual" ? "—" : maskKey(c.apiKey.trim()), connectedAt: iso(ctx.now) };
  const d: ShopDb = {
    ...db, courierAccounts: [...others, account], onboarding: { ...db.onboarding, courierConnected: true },
    settings: account.isDefault ? { ...db.settings, orders: { ...db.settings.orders, defaultCourier: c.courier } } : db.settings,
  };
  audit(d, ctx, "courier.connect", c.courier, { detail: c.pickupStore });
  return d;
}
export function disconnectCourierTx(db: ShopDb, courier: CourierKey, ctx: Ctx): ShopDb {
  const left = db.courierAccounts.filter(a => a.courier !== courier);
  if (left.length && !left.some(a => a.isDefault)) left[0] = { ...left[0], isDefault: true };
  const def = left.find(a => a.isDefault)?.courier ?? null;
  const d: ShopDb = { ...db, courierAccounts: left, onboarding: { ...db.onboarding, courierConnected: left.length > 0 }, settings: { ...db.settings, orders: { ...db.settings.orders, defaultCourier: def } } };
  audit(d, ctx, "courier.disconnect", courier);
  return d;
}
export function setDefaultCourierTx(db: ShopDb, courier: CourierKey, ctx: Ctx): ShopDb {
  if (!db.courierAccounts.some(a => a.courier === courier)) fail("state", "Connect that courier first");
  const d: ShopDb = { ...db, courierAccounts: db.courierAccounts.map(a => ({ ...a, isDefault: a.courier === courier })), settings: { ...db.settings, orders: { ...db.settings.orders, defaultCourier: courier } } };
  audit(d, ctx, "courier.default", courier);
  return d;
}

// ── zones ────────────────────────────────────────────────────────────────────────
export function saveZoneTx(db: ShopDb, z: Omit<DeliveryZone, "id"> & { id?: string }, ctx: Ctx): ShopDb {
  const wrong = zoneProblem(z);
  if (wrong) fail("invalid", wrong);
  const taken = new Set(db.zones.filter(x => x.id !== z.id).flatMap(x => x.districts));
  const clash = z.districts.find(x => taken.has(x));
  if (clash) fail("duplicate", `${clash} is already in another zone`);
  const zone: DeliveryZone = { ...z, id: z.id ?? uid("zn"), name: z.name.trim(), nameBn: z.nameBn.trim() || z.name.trim() };
  const d = { ...db, zones: z.id ? db.zones.map(x => (x.id === z.id ? zone : x)) : [...db.zones, zone] };
  audit(d, ctx, z.id ? "zone.edit" : "zone.add", zone.name);
  return d;
}
export function deleteZoneTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const z = db.zones.find(x => x.id === id) ?? fail("not_found", "Zone not found");
  if (!z.districts.length && !z.upazilas?.length) fail("state", "The fallback zone (for every other district) can't be deleted");
  const d = { ...db, zones: db.zones.filter(x => x.id !== id) };
  audit(d, ctx, "zone.delete", z.name);
  return d;
}

// ── blocklist and settings ───────────────────────────────────────────────────────
export function blockPhoneTx(db: ShopDb, phone: string, reason: string, ctx: Ctx): ShopDb {
  const p = normalizePhone(phone) ?? fail("invalid", "Enter a valid mobile number");
  if (db.blocklist.some(b => b.phone === p)) fail("duplicate", "That number is already blocked");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  const d = { ...db, blocklist: [{ phone: p, reason: reason.trim(), at: iso(ctx.now), by: ctx.by }, ...db.blocklist] };
  audit(d, ctx, "blocklist.add", p, { detail: reason.trim() });
  return d;
}
export function unblockPhoneTx(db: ShopDb, phone: string, ctx: Ctx): ShopDb {
  const p = normalizePhone(phone) ?? phone;
  const d = { ...db, blocklist: db.blocklist.filter(b => b.phone !== p) };
  audit(d, ctx, "blocklist.remove", p);
  return d;
}
export function saveOrderSettingsTx(db: ShopDb, s: Partial<OrderSettings>, ctx: Ctx): ShopDb {
  const next = { ...db.settings.orders, ...s };
  if (next.branchId && !db.branchIds.includes(next.branchId)) fail("invalid", "Pick a branch");
  if (next.autoCancelDays < 0 || next.autoCancelDays > 60) fail("invalid", "Auto-cancel must be 0–60 days");
  const d = { ...db, settings: { ...db.settings, orders: next } };
  audit(d, ctx, "settings.orders", "orders");
  return d;
}

// ── courier performance (report) ─────────────────────────────────────────────────
export type CourierPerf = { courier: CourierKey; shipped: number; delivered: number; returned: number; inTransit: number; successPct: number; avgDays: number | null; charges: number; codCollected: number };
export function courierPerformance(db: Pick<ShopDb, "orders">, from: Date, to: Date): CourierPerf[] {
  const out = new Map<CourierKey, CourierPerf & { days: number[] }>();
  for (const o of db.orders) {
    const sh = o.shipment;
    if (!sh) continue;
    const at = new Date(sh.bookedAt);
    if (at < from || at > to) continue;
    const r = out.get(sh.courier) ?? { courier: sh.courier, shipped: 0, delivered: 0, returned: 0, inTransit: 0, successPct: 0, avgDays: null, charges: 0, codCollected: 0, days: [] };
    r.shipped++;
    r.charges += sh.charge + sh.codFee;
    if (o.status === "delivered") {
      r.delivered++;
      r.codCollected += sh.collected ?? 0;
      const del = sh.events.find(e => e.status === "delivered");
      if (del) r.days.push((new Date(del.at).getTime() - at.getTime()) / 86400000);
    } else if (o.status === "returned") r.returned++;
    else r.inTransit++;
    out.set(sh.courier, r);
  }
  return [...out.values()].map(({ days, ...r }) => ({
    ...r, successPct: r.delivered + r.returned ? Math.round((r.delivered / (r.delivered + r.returned)) * 1000) / 10 : 0,
    avgDays: days.length ? Math.round((sum(days, x => x) / days.length) * 10) / 10 : null,
  })).sort((a, b) => b.shipped - a.shipped);
}
