import { Inject, Injectable } from "@nestjs/common";
import { COD_LATE_DAYS, isFallbackZone, matchStatement, parsePayoutCsv, statementDifference, statementFees, type CodState, type MatchedLine } from "@devengine/core/delivery";
import type {
  BlockInput, BlockView, CodPage, CodQuery, DeliverySetup, DisputeInput, DisputeUpdate, DisputeView, PayoutInput, PayoutView, PerformanceRow, StatementInput, StatementPreview, ZoneInput, ZoneView,
} from "@devengine/contracts/delivery";
import { categoryFor } from "../money/categories.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { CouriersService, defOf } from "../couriers/couriers.service.js";
import { readZones } from "../orders/pricing.js";
import { cursorId } from "../stock/stock.service.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";

const DAY = 86_400_000;
const NOT_PARCELS = ["booking", "unsure", "failed", "cancelled"];
const disputeView = (d: NonNullable<Awaited<ReturnType<Tx["dispute"]["findFirst"]>>> & { order: { orderNo: string } }): DisputeView => ({
  id: d.id, number: d.number, orderId: d.orderId, orderNo: d.order.orderNo, courier: d.courier, kind: d.kind as DisputeView["kind"], claimed: Number(d.claimed), charged: Number(d.charged), note: d.note, evidence: d.evidence ?? undefined,
  status: d.status as DisputeView["status"], credit: d.credit === null ? null : Number(d.credit), at: d.at.toISOString(), by: d.byName, resolvedAt: d.resolvedAt?.toISOString() ?? null,
});

/** What happens around the parcels: zones and charges, the money couriers owe, disputes, and numbers the shop blocked. */
@Injectable()
export class DeliveryService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(CouriersService) private readonly couriers: CouriersService) {}

  setup(who: Who): Promise<DeliverySetup> {
    return this.db.run(async (tx) => ({ zones: await readZones(tx), couriers: await this.couriers.views(tx, who), blocklist: await this.blocked(tx) }));
  }

  // ── zones ─────────────────────────────────────────────────────────────────────────────
  async saveZone(who: Who, i: ZoneInput, id?: string): Promise<ZoneView[]> {
    try {
      return await this.db.run(async (tx) => {
        await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`zones:${who.tenantId}`}, 0))::text`;
        const zones = await readZones(tx), old = zones.find((z) => z.id === id);
        if (id && !old) throw new AppError("not_found", "Zone not found.");
        const places = { districts: [...new Set(i.districts)], upazilas: [...new Set(i.upazilas)] };
        if (old && isFallbackZone(old) && !isFallbackZone(places)) throw new AppError("validation_failed", "This zone is for every other district, so it has no list of its own.", [{ path: "districts", message: "fallback" }]);
        const twice = zones.filter((z) => z.id !== id).flatMap((z) => [...z.districts.filter((d) => places.districts.includes(d)), ...z.upazilas.filter((u) => places.upazilas.includes(u))])[0];
        if (twice) throw new AppError("already_exists", `${twice} is already in another zone.`, [{ path: "districts", message: "taken" }]);
        const data = { name: i.name, nameBn: i.nameBn || i.name, ...places, baseCharge: BigInt(i.baseCharge), baseKg: i.baseKg, perExtraKg: BigInt(i.perExtraKg), codFeePct: i.codFeePct, freeAbove: i.freeAbove === null ? null : BigInt(i.freeAbove), etaText: i.etaText };
        const row = id ? await tx.deliveryZone.update({ where: { id }, data }) : await tx.deliveryZone.create({ data: { id: newId(), tenantId: who.tenantId, ...data } });
        await auditAs(tx, who, id ? "zone.edit" : "zone.add", `zone:${row.id}`, { name: i.name, baseCharge: i.baseCharge });
        return readZones(tx);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "There is already a zone for every other district. Pick districts for this one.", [{ path: "districts", message: "fallback" }]);
      throw e;
    }
  }
  removeZone(who: Who, id: string): Promise<ZoneView[]> {
    return this.db.run(async (tx) => {
      const z = (await readZones(tx)).find((x) => x.id === id);
      if (!z) throw new AppError("not_found", "Zone not found.");
      if (isFallbackZone(z)) throw new AppError("validation_failed", "The zone for every other district can't be deleted.");
      await tx.deliveryZone.delete({ where: { id } });
      await auditAs(tx, who, "zone.delete", `zone:${id}`, { name: z.name });
      return readZones(tx);
    });
  }

  // ── COD ───────────────────────────────────────────────────────────────────────────────
  /** Every COD parcel a courier took, and whether its money has arrived. Parcels by hand are the shop's own business. */
  cod(who: Who, q: CodQuery): Promise<CodPage> {
    const branches = who.branchIds, courier = q.courier ?? null, state = q.state ?? null, after = q.cursor ? cursorId(q.cursor) : null;
    return this.db.run(async (tx) => {
      type Row = { order_id: string; order_no: string; name: string; courier: string; consignment_id: string; state: CodState; cod: bigint; paid: bigint | null; delivered_at: Date | null; payout_id: string | null; booked_at: Date; shipment_id: string };
      const rows = await tx.$queryRaw<Row[]>`
        with p as (
          select o.id as order_id, o.order_no, o.name, s.id as shipment_id, s.courier, s.consignment_id, s.cod_amount as cod, l.collected as paid, l.payout_id, s.delivered_at, s.booked_at,
                 case when o.status = 'returned' then 'returned' when l.payout_id is not null then 'paid' when o.status = 'delivered' then 'awaiting' else 'in_transit' end as state
            from shipments s join orders o on o.id = s.order_id and o.tenant_id = s.tenant_id
            left join courier_payout_lines l on l.order_id = o.id and l.tenant_id = o.tenant_id and l.status <> 'unknown'
           where s.courier <> 'manual' and s.cod_amount > 0 and s.status <> all(${NOT_PARCELS}) and o.status in ('shipped', 'delivered', 'returned')
             and (${branches}::uuid[] is null or o.branch_id = any(${branches}::uuid[])) and (${courier}::text is null or s.courier = ${courier}))
        select * from p where (${state}::text is null or state = ${state}) and (${after}::uuid is null or shipment_id < ${after}::uuid) order by shipment_id desc limit ${q.limit + 1}`;
      const now = Date.now();
      let totals: CodPage["totals"] = null;
      if (!after) {
        const [t] = await tx.$queryRaw<{ road: bigint; awaiting: bigint; awaiting_n: number; overdue: number; paid: bigint; returned_n: number }[]>`
          select coalesce(sum(s.cod_amount) filter (where o.status = 'shipped' and l.payout_id is null), 0)::bigint as road,
                 coalesce(sum(s.cod_amount) filter (where o.status = 'delivered' and l.payout_id is null), 0)::bigint as awaiting, count(*) filter (where o.status = 'delivered' and l.payout_id is null)::int as awaiting_n,
                 count(*) filter (where o.status = 'delivered' and l.payout_id is null and s.delivered_at < ${new Date(now - (COD_LATE_DAYS + 1) * DAY)})::int as overdue,
                 coalesce(sum(l.collected) filter (where o.status <> 'returned'), 0)::bigint as paid, count(*) filter (where o.status = 'returned')::int as returned_n
            from shipments s join orders o on o.id = s.order_id and o.tenant_id = s.tenant_id
            left join courier_payout_lines l on l.order_id = o.id and l.tenant_id = o.tenant_id and l.status <> 'unknown'
           where s.courier <> 'manual' and s.cod_amount > 0 and s.status <> all(${NOT_PARCELS}) and o.status in ('shipped', 'delivered', 'returned')
             and (${branches}::uuid[] is null or o.branch_id = any(${branches}::uuid[])) and (${courier}::text is null or s.courier = ${courier})`;
        totals = { inTransit: Number(t.road), awaiting: Number(t.awaiting), awaitingCount: t.awaiting_n, overdue: t.overdue, paid: Number(t.paid), returnedCount: t.returned_n };
      }
      return {
        items: rows.slice(0, q.limit).map((r) => ({
          orderId: r.order_id, orderNo: r.order_no, name: r.name, courier: r.courier, consignmentId: r.consignment_id, state: r.state, expected: r.state === "returned" ? 0 : Number(r.cod), paid: r.paid === null ? null : Number(r.paid), codAmount: Number(r.cod),
          ageDays: r.delivered_at ? Math.floor((now - r.delivered_at.getTime()) / DAY) : 0, payoutId: r.payout_id, bookedAt: r.booked_at.toISOString(),
        })),
        nextCursor: rows.length > q.limit ? rows[q.limit - 1].shipment_id : null, totals,
      };
    });
  }

  payouts(who: Who): Promise<PayoutView[]> {
    return this.db.run((tx) => this.payoutViews(tx, inScope(who)));
  }

  /** What an import would do, without doing it. */
  preview(i: StatementInput): Promise<StatementPreview> {
    return this.db.run(async (tx) => {
      const { lines, errors } = await this.read(tx, i);
      return { lines, errors, fees: statementFees(lines), due: lines.reduce((s, l) => s + l.collected, 0) - statementFees(lines) };
    });
  }

  /** Books a statement: which parcels it paid, what doesn't add up, and the courier's fees as one expense. */
  async importPayout(who: Who, i: PayoutInput): Promise<PayoutView> {
    try {
      return await this.db.run(async (tx) => {
        // Two statements of one courier can't pay the same parcel at the same moment.
        await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`payout:${who.tenantId}:${i.courier}`}, 0))::text`;
        await assertBranches(tx, who, [i.branchId]);
        if (await tx.courierPayout.count({ where: { courier: i.courier, ref: { equals: i.ref, mode: "insensitive" } } })) throw new AppError("already_exists", "That payout was already imported.", [{ path: "ref", message: "taken" }]);
        const { lines, errors, name } = await this.read(tx, i);
        if (!lines.length) throw new AppError("validation_failed", errors[0] ? `${errors[0]}.` : "The statement has no parcels.", [{ path: "text", message: "empty" }]);
        const now = new Date(), id = newId(), fees = statementFees(lines);
        const number = await nextDocNumber(tx, who.tenantId, "payout", now);
        let expenseId: string | null = null;
        if (fees > 0) {
          expenseId = newId();
          const expenseNo = await nextDocNumber(tx, who.tenantId, "expense", now);
          await tx.expense.create({
            data: {
              id: expenseId, tenantId: who.tenantId, number: expenseNo, branchId: i.branchId, categoryId: await categoryFor(tx, who.tenantId, { icon: "truck", nameEn: "Transport & delivery", nameBn: "পরিবহন" }), amount: BigInt(fees), method: i.method, vendor: name, note: `Courier fees, payout ${i.ref}`, at: now, byId: who.userId, byName: who.name,
            },
          });
        }
        await tx.courierPayout.create({ data: { id, tenantId: who.tenantId, number, courier: i.courier, ref: i.ref, amount: BigInt(i.amount), difference: BigInt(statementDifference(i.amount, lines)), branchId: i.branchId, method: i.method, expenseId, byId: who.userId, byName: who.name, at: now } });
        await tx.courierPayoutLine.createMany({
          data: lines.map((l, pos) => ({ tenantId: who.tenantId, payoutId: id, pos, consignmentId: l.consignmentId, orderId: l.orderId, collected: BigInt(l.collected), deliveryFee: BigInt(l.deliveryFee), codFee: BigInt(l.codFee), returnFee: BigInt(l.returnFee), expected: l.expected === null ? null : BigInt(l.expected), status: l.status })),
        });
        const paid = lines.filter((l) => l.status !== "unknown").map((l) => l.consignmentId);
        await tx.shipment.updateMany({ where: { courier: i.courier, consignmentId: { in: paid }, status: { notIn: NOT_PARCELS } }, data: { payoutId: id } });
        await auditAs(tx, who, "payout.import", `payout:${id}`, { number, courier: i.courier, amount: i.amount, fees, parcels: lines.length, toCheck: lines.filter((l) => l.status !== "matched").length });
        return (await this.payoutViews(tx, { id }))[0];
      }, { timeout: 60_000 });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "That payout was already imported.", [{ path: "ref", message: "taken" }]);
      throw e;
    }
  }

  private async read(tx: Tx, i: StatementInput): Promise<{ lines: MatchedLine[]; errors: string[]; name: string }> {
    const row = await tx.courier.findFirst({ where: { key: i.courier } });
    if (!row) throw new AppError("not_found", "Courier not found.");
    const { lines, errors } = parsePayoutCsv(i.text, defOf(row).payout);
    if (lines.length > 5000) throw new AppError("validation_failed", "A statement can have up to 5,000 parcels. Split the file.", [{ path: "text", message: "too long" }]);
    const found = await tx.shipment.findMany({ where: { courier: i.courier, consignmentId: { in: lines.map((l) => l.consignmentId) }, status: { notIn: NOT_PARCELS } }, select: { consignmentId: true, orderId: true, codAmount: true, order: { select: { status: true } } } });
    const paid = new Set((await tx.courierPayoutLine.findMany({ where: { orderId: { in: found.map((s) => s.orderId) }, status: { not: "unknown" } }, select: { orderId: true } })).map((l) => l.orderId));
    const by = new Map(found.map((s) => [s.consignmentId!, s]));
    const matched = matchStatement(lines, (cid) => {
      const s = by.get(cid);
      return s && { orderId: s.orderId, returned: s.order.status === "returned", codAmount: Number(s.codAmount), paid: paid.has(s.orderId) };
    });
    return { lines: matched, errors, name: row.name };
  }
  private async payoutViews(tx: Tx, where: object): Promise<PayoutView[]> {
    const rows = await tx.courierPayout.findMany({ where, include: { lines: { orderBy: { pos: "asc" } } }, orderBy: { id: "desc" }, take: 100 });
    const ids = rows.flatMap((p) => p.lines.flatMap((l) => (l.orderId ? [l.orderId] : [])));
    const nos = new Map((await tx.order.findMany({ where: { id: { in: ids } }, select: { id: true, orderNo: true } })).map((o) => [o.id, o.orderNo]));
    return rows.map((p) => ({
      id: p.id, number: p.number, courier: p.courier, ref: p.ref, amount: Number(p.amount), receivedAt: p.at.toISOString(), difference: Number(p.difference), expenseId: p.expenseId, by: p.byName,
      lines: p.lines.map((l) => ({
        consignmentId: l.consignmentId, orderId: l.orderId, orderNo: l.orderId ? (nos.get(l.orderId) ?? null) : null, collected: Number(l.collected), deliveryFee: Number(l.deliveryFee), codFee: Number(l.codFee), returnFee: Number(l.returnFee),
        expected: l.expected === null ? null : Number(l.expected), status: l.status as MatchedLine["status"],
      })),
    }));
  }

  // ── performance ───────────────────────────────────────────────────────────────────────
  performance(who: Who, days: number): Promise<PerformanceRow[]> {
    const since = new Date(Date.now() - days * DAY), branches = who.branchIds;
    return this.db.run(async (tx) => {
      const rows = await tx.$queryRaw<{ courier: string; shipped: number; delivered: number; returned: number; days: number | null; charges: bigint; collected: bigint }[]>`
        select s.courier, count(*)::int as shipped, count(*) filter (where o.status = 'delivered')::int as delivered, count(*) filter (where o.status = 'returned')::int as returned,
               avg(extract(epoch from s.delivered_at - s.booked_at) / 86400) filter (where o.status = 'delivered')::float8 as days, coalesce(sum(coalesce(s.courier_fee, s.charge) + s.cod_fee), 0)::bigint as charges,
               coalesce(sum(s.collected) filter (where o.status = 'delivered'), 0)::bigint as collected
          from shipments s join orders o on o.id = s.order_id and o.tenant_id = s.tenant_id
         where s.status <> all(${NOT_PARCELS}) and s.booked_at >= ${since} and (${branches}::uuid[] is null or o.branch_id = any(${branches}::uuid[])) group by 1 order by 2 desc, 1`;
      return rows.map((r) => ({
        courier: r.courier, shipped: r.shipped, delivered: r.delivered, returned: r.returned, inTransit: r.shipped - r.delivered - r.returned, successPct: r.delivered + r.returned ? Math.round((r.delivered / (r.delivered + r.returned)) * 1000) / 10 : 0,
        avgDays: r.days === null ? null : Math.round(r.days * 10) / 10, charges: Number(r.charges), codCollected: Number(r.collected),
      }));
    });
  }

  // ── disputes ──────────────────────────────────────────────────────────────────────────
  disputes(who: Who): Promise<DisputeView[]> {
    return this.db.run(async (tx) => (await tx.dispute.findMany({ where: { order: inScope(who) }, include: { order: { select: { orderNo: true } } }, orderBy: { id: "desc" }, take: 300 })).map(disputeView));
  }
  async openDispute(who: Who, i: DisputeInput): Promise<DisputeView> {
    try {
      return await this.db.run(async (tx) => {
        const s = await tx.shipment.findFirst({ where: { orderId: i.orderId, order: inScope(who), status: { notIn: NOT_PARCELS } }, select: { courier: true } });
        if (!s) throw new AppError("validation_failed", "This order was never shipped.");
        const id = newId(), number = await nextDocNumber(tx, who.tenantId, "dispute");
        await tx.dispute.create({ data: { id, tenantId: who.tenantId, number, orderId: i.orderId, courier: s.courier, kind: i.kind, claimed: BigInt(i.claimed), charged: BigInt(i.charged), note: i.note, evidence: i.evidence ?? null, byName: who.name } });
        await auditAs(tx, who, "dispute.open", `dispute:${id}`, { number, kind: i.kind, claimed: i.claimed, charged: i.charged });
        return this.dispute(tx, id);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "There is already an open dispute for this.");
      throw e;
    }
  }
  updateDispute(who: Who, id: string, i: DisputeUpdate): Promise<DisputeView> {
    return this.db.run(async (tx) => {
      const d = await tx.dispute.findFirst({ where: { id, order: inScope(who) } });
      if (!d) throw new AppError("not_found", "Dispute not found.");
      const closed = i.status !== "sent";
      const credit = i.status === "resolved" ? BigInt(i.credit ?? Math.max(0, Math.abs(Number(d.charged - d.claimed)))) : null;
      const { count } = await tx.dispute.updateMany({ where: { id, status: { in: ["open", "sent"] } }, data: { status: i.status, credit, resolvedAt: closed ? new Date() : null } });
      if (!count) throw new AppError("version_conflict", "This dispute is closed.");
      await auditAs(tx, who, `dispute.${i.status}`, `dispute:${id}`, { number: d.number, ...(credit === null ? {} : { credit: Number(credit) }) });
      return this.dispute(tx, id);
    });
  }
  private async dispute(tx: Tx, id: string): Promise<DisputeView> {
    return disputeView(await tx.dispute.findFirstOrThrow({ where: { id }, include: { order: { select: { orderNo: true } } } }));
  }

  // ── blocklist ─────────────────────────────────────────────────────────────────────────
  block(who: Who, i: BlockInput): Promise<BlockView[]> {
    return this.db.run(async (tx) => {
      const { count } = await tx.blockedPhone.createMany({ data: [{ tenantId: who.tenantId, phone: i.phone, reason: i.reason, byName: who.name }], skipDuplicates: true });
      if (!count) throw new AppError("already_exists", "That number is already blocked.", [{ path: "phone", message: "taken" }]);
      await auditAs(tx, who, "blocklist.add", "blocklist"); // no phone numbers in the audit log
      return this.blocked(tx);
    });
  }
  unblock(who: Who, phone: string): Promise<BlockView[]> {
    return this.db.run(async (tx) => {
      if ((await tx.blockedPhone.deleteMany({ where: { phone } })).count) await auditAs(tx, who, "blocklist.remove", "blocklist");
      return this.blocked(tx);
    });
  }
  private async blocked(tx: Tx): Promise<BlockView[]> {
    return (await tx.blockedPhone.findMany({ orderBy: { at: "desc" }, take: 1000 })).map((b) => ({ phone: b.phone, reason: b.reason, at: b.at.toISOString(), by: b.byName }));
  }
}
