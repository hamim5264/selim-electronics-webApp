import { Inject, Injectable } from "@nestjs/common";
import { codFee, deliveryCharge } from "@devengine/core/delivery";
import { manualEvents, nextEvents, type ShipmentStatus } from "@devengine/core/orders";
import type { CourierVars, StatusAction } from "@devengine/core/couriers/definition";
import type { BookInput, OrderDone, ShipmentStatusInput } from "@devengine/contracts/orders";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { CouriersService, areaJson } from "../couriers/couriers.service.js";
import { CourierRunner, type Booked, type Outcome, type Session } from "../couriers/runner.js";
import { readPhoto, withPhoto } from "../money/photos.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import type { StockBook } from "../stock/stock-book.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { auditAs, inScope, jobWho, type Who } from "../tenancy/who.js";
import { heldBy, openBook, takeOut } from "./holding.js";
import { writeInvoice } from "./invoice.js";
import { BOOKING_MS, parcelOf, type OrderRow, type ShipmentRow } from "./order-view.js";
import { OrdersService, TX } from "./orders.service.js";
import { Parcels, lockOrder, note, type Report } from "./parcels.js";
import { zoneOf } from "./pricing.js";

const MOVING = ["booked", "picked_up", "in_transit", "out_for_delivery", "failed_attempt", "returning"];
const refuse = (message: string, reason: string) => new AppError("validation_failed", message, { reason });
type Started = { done: OrderDone } | { session: Session; shipmentId: string; vars: Pick<CourierVars, "order" | "area"> };

/**
 * Handing parcels to couriers. The courier is asked between two transactions, never inside one: a slow courier can't
 * hold up the shop's stock. A try that got no answer stays "unsure", and nobody books again by accident: the
 * parcel may exist, and two parcels for one order cost the shop money.
 */
@Injectable()
export class BookingService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(OrdersService) private readonly orders: OrdersService, @Inject(Parcels) private readonly parcels: Parcels, @Inject(CouriersService) private readonly couriers: CouriersService,
    @Inject(CourierRunner) private readonly runner: CourierRunner, @Inject(FileStorage) private readonly files: FileStorage, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
  ) {}

  async book(who: Who, id: string, i: BookInput): Promise<OrderDone> {
    const start = await withPhoto(this.files, who.tenantId, i.weightPhoto, (photoKey) => this.db.run((tx) => this.start(tx, who, id, i, photoKey), TX));
    if ("done" in start) {
      this.orders.tell(who.tenantId, "order.updated", start.done.order);
      return start.done;
    }
    const answer = await this.runner.book(start.session, start.vars);
    const done = await this.db.run((tx) => this.finish(tx, who, id, start.shipmentId, answer), TX);
    this.orders.tell(who.tenantId, "order.updated", done.order);
    return done;
  }

  /** Checks everything and writes down that a courier is about to be asked. By hand, the parcel exists already. */
  private async start(tx: Tx, who: Who, id: string, i: BookInput, photoKey: string | null): Promise<Started> {
    const o = await lockOrder(tx, who, id), now = new Date();
    if (o.status === "shipped" && parcelOf(o)) return { done: await this.orders.done(tx, who, id, null) }; // sent twice: the same parcel
    if (o.status !== "packed") throw refuse("Pack the order before booking a courier.", "status");
    const last = o.shipments[0];
    if (last?.status === "booking" && now.getTime() - last.bookedAt.getTime() < BOOKING_MS) throw refuse("The courier is being booked right now. Wait a moment.", "booking_running");
    const open = last && ["booking", "unsure"].includes(last.status) ? last : null;
    if (open && !i.again && !i.trackingCode) throw refuse("The last try got no answer, so the parcel may exist. Look in the courier's panel first: type its number here, or book again if it isn't there.", "booking_unsure");
    if (open) await tx.shipment.update({ where: { id: open.id }, data: { status: "failed", problem: i.trackingCode ? "Entered by hand" : "Booked again" } });

    const { def, active } = await this.couriers.definition(tx, i.courier);
    const settings = await readSettings(tx, who.tenantId);
    const zone = await zoneOf(tx, o), cod = Number(o.codAmount);
    const base = {
      id: newId(), tenantId: who.tenantId, orderId: id, courier: i.courier, weightKg: i.weightKg, weightPhotoKey: photoKey, charge: BigInt(deliveryCharge(zone, i.weightKg, Number(o.subtotal))), codFee: BigInt(codFee(zone, cod)), codAmount: o.codAmount,
      area: areaJson(i.area), areaText: Object.values(i.area).map((a) => a.name).join(", ") || [o.upazila, o.district].filter(Boolean).join(", "), byId: who.userId, byName: who.name, bookedAt: now,
    };
    // A number that was typed in: booked outside DevEngine, or found in the courier's panel after a try without an answer.
    if (!def.api || i.trackingCode) {
      if (!i.trackingCode) throw new AppError("validation_failed", "Enter the tracking number from the courier's slip.", [{ path: "trackingCode", message: "required" }]);
      const account = await tx.courierAccount.findFirst({ where: { courier: i.courier } });
      const s = await this.shipment(tx, { ...base, sandbox: account?.sandbox ?? false, status: "booked", consignmentId: i.trackingCode, trackingCode: i.trackingCode });
      const book = await this.ship(tx, who, o, s, `${zone.name}${zone.etaText ? ` · ${zone.etaText}` : ""}`);
      return { done: await this.orders.done(tx, who, id, book) };
    }
    if (!who.has("delivery.courier_api")) throw new AppError("feature_locked", "Your plan doesn't include booking couriers from here.", { feature: "delivery.courier_api" });
    if (!active) throw refuse(`${def.name} can't be booked at the moment.`, "courier_off");
    const session = await this.couriers.session(tx, who.tenantId, i.courier);
    const gap = def.areas?.find((a) => !a.optional && !i.area[a.key]);
    if (gap) throw new AppError("validation_failed", `Pick the courier's ${gap.label.toLowerCase()}.`, [{ path: `area.${gap.key}`, message: "required" }]);
    await tx.shipment.create({ data: { ...base, sandbox: session.sandbox, status: "booking" } });
    if (def.areas?.length) {
      const key = { courier: i.courier, sandbox: session.sandbox, district: o.district, upazila: o.upazila };
      await tx.courierAreaChoice.upsert({ where: { tenantId_courier_sandbox_district_upazila: { tenantId: who.tenantId, ...key } }, create: { tenantId: who.tenantId, ...key, area: areaJson(i.area) }, update: { area: areaJson(i.area) } });
    }
    const area = Object.fromEntries(Object.entries(i.area).flatMap(([k, v]) => [[k, v.id], [`${k}_name`, v.name]]));
    return { session, shipmentId: base.id, vars: { area, order: orderVars(o, i.weightKg, settings) } };
  }

  private async finish(tx: Tx, who: Who, id: string, shipmentId: string, a: Outcome<Booked>): Promise<OrderDone> {
    const o = await lockOrder(tx, who, id), s = o.shipments.find((x) => x.id === shipmentId)!;
    if (s.status !== "booking") return this.orders.done(tx, who, id, null); // answered after the 2 minutes, and somebody went on without it
    if (!a.ok) {
      await tx.shipment.update({ where: { id: s.id }, data: { status: a.kind === "unsure" ? "unsure" : "failed", problem: a.message.slice(0, 300) } });
      if (a.auth) await this.couriers.health(tx, s.courier, a.message);
      await tx.order.update({ where: { id }, data: { updatedAt: new Date() } });
      await auditAs(tx, who, "order.booking_failed", `order:${id}`, { orderNo: o.orderNo, courier: s.courier, unsure: a.kind === "unsure" });
      return this.orders.done(tx, who, id, null);
    }
    await this.couriers.health(tx, s.courier, null);
    const booked = await tx.shipment.update({ where: { id: s.id }, data: { status: "booked", consignmentId: a.value.consignmentId, trackingCode: a.value.trackingCode, courierFee: a.value.fee === undefined ? null : BigInt(a.value.fee) } });
    const book = await this.ship(tx, who, o, booked, undefined);
    return this.orders.done(tx, who, id, book);
  }

  private async shipment(tx: Tx, data: Parameters<Tx["shipment"]["create"]>[0]["data"]) {
    try {
      return await tx.shipment.create({ data });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "Another order already has this tracking number.", [{ path: "trackingCode", message: "taken" }]);
      throw e;
    }
  }

  /** The goods leave the shop. A prepaid order is revenue now. */
  private async ship(tx: Tx, who: Who, o: OrderRow, s: Pick<ShipmentRow, "id" | "courier" | "consignmentId" | "byId" | "byName">, eta: string | undefined): Promise<StockBook> {
    const book = await openBook(tx, who, o.branchId, heldBy(o.lines));
    await takeOut(tx, book, o);
    await book.close();
    await this.parcels.track(tx, who, s, "booked", { note: eta });
    await tx.order.update({ where: { id: o.id }, data: { status: "shipped" } });
    await note(tx, who, o, { from: o.status, to: "shipped", note: `${s.courier} ${s.consignmentId}` });
    await auditAs(tx, who, "order.shipped", `order:${o.id}`, { orderNo: o.orderNo, courier: s.courier, cod: Number(o.codAmount) });
    if (o.codAmount === 0n) await writeInvoice(tx, who, { ...o, lines: await tx.orderLine.findMany({ where: { orderId: o.id }, orderBy: { pos: "asc" } }) }, s, book.now);
    return book;
  }

  // ── after booking ─────────────────────────────────────────────────────────────────────
  /** A step set by a person: for parcels nobody reports on, or to put right what a courier got wrong. */
  async setStatus(who: Who, id: string, i: ShipmentStatusInput): Promise<OrderDone> {
    if (i.status === "cancelled" && !i.anyway) await this.cancelAtCourier(who, id);
    return this.orders.change(who, id, async (tx, o) => {
      const s = parcelOf(o);
      if (!s || o.status !== "shipped") throw refuse("This parcel is no longer moving.", "status");
      const from = s.status as ShipmentStatus;
      if (from === i.status) return null;
      if (![...nextEvents(from), ...manualEvents(from)].includes(i.status)) throw refuse(`A parcel that is ${from.replace(/_/g, " ")} can't become ${i.status.replace(/_/g, " ")}.`, "status");
      return this.parcels.move(tx, who, o, s, i.status, { note: i.note ?? `Set by ${who.name}` });
    });
  }

  /** Couriers that can cancel by themselves are asked first; the goods only come back once they agreed. */
  private async cancelAtCourier(who: Who, id: string): Promise<void> {
    const ask = await this.db.run(async (tx) => {
      const o = await lockOrder(tx, who, id), s = parcelOf(o);
      if (!s || s.status !== "booked") throw refuse("The courier has the parcel already: it can't be cancelled any more.", "status");
      const { def } = await this.couriers.definition(tx, s.courier);
      const account = await tx.courierAccount.findFirst({ where: { courier: s.courier } });
      return def.cancel && account ? { session: await this.couriers.session(tx, who.tenantId, s.courier), consignmentId: s.consignmentId! } : null;
    });
    const r = ask && (await this.runner.cancel(ask.session, ask.consignmentId));
    if (r && !r.ok) throw refuse(`The courier didn't cancel it: ${r.message}`, "courier_cancel");
  }

  photo(who: Who, id: string): Promise<Buffer> {
    return this.db.run((tx) => tx.shipment.findFirst({ where: { order: { id, ...inScope(who) }, weightPhotoKey: { not: null } }, orderBy: { id: "desc" }, select: { weightPhotoKey: true } })).then((s) => readPhoto(this.files, s?.weightPhotoKey));
  }

  /** Asks the courier about one parcel now. */
  async refresh(who: Who, id: string): Promise<OrderDone> {
    const ask = await this.db.run(async (tx) => {
      const s = parcelOf(await lockOrder(tx, who, id));
      if (!s || !MOVING.includes(s.status)) return null;
      const session = await this.couriers.session(tx, who.tenantId, s.courier);
      return session.def.status ? { session, s } : null;
    });
    if (!ask) return this.orders.change(who, id, async () => null);
    const r = await this.runner.track(ask.session, ask.s.consignmentId!);
    if (!r.ok) throw new AppError(r.kind === "unsure" || !r.status ? "unavailable" : "validation_failed", r.message, { reason: "courier" });
    await this.apply(ask.session, who.tenantId, ask.s.consignmentId!, { word: r.value.word, fee: r.value.fee, collected: r.value.collected }, r.value.action);
    return this.orders.change(who, id, async () => null);
  }

  /** What a courier reported, from a webhook or because it was asked. Null: no such parcel here (yet). */
  async apply(session: Pick<Session, "def" | "tenantId">, tenantId: string, consignmentId: string, r: Report & { word: string }, action: StatusAction | null) {
    const state = await this.entitlements.load(tenantId);
    const out = await this.db.runAs(tenantId, async (tx) => {
      const found = await tx.shipment.findFirst({ where: { courier: session.def.key, consignmentId, status: { notIn: ["failed", "booking", "unsure"] } }, orderBy: { id: "desc" }, select: { id: true, orderId: true, byId: true } });
      if (!found) return null;
      const who: Who = { ...jobWho(state, { userId: found.byId, name: session.def.name }), kind: "system" };
      const o = await lockOrder(tx, who, found.orderId), s = o.shipments.find((x) => x.id === found.id)!;
      return { result: await this.parcels.report(tx, who, o, s, action, r), order: { id: o.id, branchId: o.branchId } };
    }, TX);
    if (out?.result === "moved") this.orders.tell(tenantId, "order.updated", out.order);
    return out?.result ?? null;
  }

  /** Job: parcels on the road are asked for, oldest question first. A courier that doesn't answer is left alone until the next round. */
  async poll(tenantId: string, now = new Date()): Promise<number> {
    const due = await this.db.runAs(tenantId, (tx) => tx.shipment.findMany({
      where: { status: { in: MOVING }, bookedAt: { gt: new Date(now.getTime() - 60 * 86_400_000) }, OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }] },
      orderBy: { checkedAt: { sort: "asc", nulls: "first" } }, take: 100, select: { id: true, courier: true, consignmentId: true },
    }));
    const sessions = new Map<string, (Session & { hears: boolean }) | null>();
    let moved = 0;
    for (const p of due) {
      if (!sessions.has(p.courier)) {
        sessions.set(p.courier, await this.db.runAs(tenantId, async (tx) => {
          if (!(await tx.courierAccount.count({ where: { courier: p.courier } }))) return null;
          const s = await this.couriers.session(tx, tenantId, p.courier);
          // One that has reported by itself lately needs no asking, except for parcels it has been silent about.
          return s.def.status ? { ...s, hears: !!s.account.lastHookAt && now.getTime() - s.account.lastHookAt.getTime() < 86_400_000 } : null;
        }));
      }
      const s = sessions.get(p.courier);
      if (!s) continue;
      if (s.hears && (await this.db.runAs(tenantId, (tx) => tx.shipment.count({ where: { id: p.id, checkedAt: { gt: new Date(now.getTime() - 6 * 3_600_000) } } })))) continue;
      const r = await this.runner.track(s, p.consignmentId!);
      if (!r.ok) {
        if (r.auth) await this.db.runAs(tenantId, (tx) => this.couriers.health(tx, p.courier, r.message));
        if (r.auth || !r.status || r.kind === "unsure") sessions.set(p.courier, null);
        else await this.db.runAs(tenantId, (tx) => tx.shipment.update({ where: { id: p.id }, data: { checkedAt: now } }));
        continue;
      }
      if ((await this.apply(s, tenantId, p.consignmentId!, { word: r.value.word, fee: r.value.fee, collected: r.value.collected }, r.value.action)) === "moved") moved++;
    }
    return moved;
  }
}

function orderVars(o: OrderRow, weightKg: number, settings: ShopSettingsView): CourierVars["order"] {
  const b = settings.business.value, a = b.address, cancelled = o.shipments.filter((s) => s.status === "cancelled").length;
  return {
    // Couriers take an invoice number once. After a cancelled booking it needs a new one; after a try without an answer it
    // stays the same, so that the courier itself refuses a second parcel.
    number: cancelled ? `${o.orderNo}-${cancelled + 1}` : o.orderNo, name: o.name, phone: o.phone, address: [o.line, o.area, o.upazila, o.district].filter(Boolean).join(", "), district: o.district, upazila: o.upazila, division: o.division, cod: Number(o.codAmount), total: Number(o.total), weightKg,
    quantity: Math.max(1, Math.round(o.lines.reduce((s, l) => s + Number(l.qty), 0))), items: o.lines.map((l) => `${l.name} × ${Number(l.qty)}`).join(", "), note: o.notes ?? "", shop: b.nameEn, shopPhone: b.phone, shopAddress: [a.area, a.upazila, a.district].filter(Boolean).join(", "),
  };
}
