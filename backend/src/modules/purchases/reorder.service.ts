import { Body, Controller, Get, Inject, Injectable, Post, Query, Req } from "@nestjs/common";
import { ReorderCreate, ReorderQuery, type ReorderItem, type ReorderView } from "@devengine/contracts/reorder";
import type { PurchaseView } from "@devengine/contracts/purchases";
import { reorderLine } from "@devengine/core/reorder";
import { DAY_MS, dhakaDay } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { sql } from "../../db/sql.js";
import { TenantDb } from "../../db/tenant-db.js";
import { PARENT, PNAME, rows } from "../reports/scope.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { assertBranches, whoIs, type Who } from "../tenancy/who.js";
import { PurchasesService } from "./purchases.service.js";

const MOST = 1000;
type Move = { id: string; n: number; net: number; into: number; sold: number };
type Row = { id: string; name: string; sku: string; supplierId: string | null; cost: number; decimals: number; onHand: number; reserved: number; onOrder: number; reorderLevel: number | null; day: string };

/** What to buy: how fast each product sells at a branch, from its stock movements, against what is there and on its way. */
@Injectable()
export class ReorderService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(PurchasesService) private readonly purchases: PurchasesService) {}

  view(who: Who, q: ReorderQuery): Promise<ReorderView> {
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [q.branchId]);
      const now = new Date(), since = dhakaDay(new Date(now.getTime() - (q.window - 1) * DAY_MS)), from = new Date(`${since}T00:00:00+06:00`), at = (day: string) => Math.round((Date.parse(`${day}T00:00:00+06:00`) - from.getTime()) / DAY_MS);
      const goods = await rows<Row>(tx, sql`
        select p.id, ${PNAME} as name, p.sku, g.supplier_id as "supplierId", coalesce(g.cost, p.cost) as cost, u.decimals, coalesce(l.on_hand, 0)::float8 as "onHand", coalesce(l.reserved, 0)::float8 as reserved, p.reorder_level::float8 as "reorderLevel",
               to_char(least(p.created_at, f.at) at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as day,
               coalesce((select sum(greatest(pl.qty - pl.received_qty, 0)) from po_lines pl join purchase_orders po on po.tenant_id = pl.tenant_id and po.id = pl.po_id where pl.product_id = p.id and po.branch_id = ${q.branchId}::uuid and po.status in ('draft', 'ordered', 'partially_received')), 0)::float8 as "onOrder"
          from products p ${PARENT} join units u on u.tenant_id = p.tenant_id and u.id = p.unit_id
          left join stock_levels l on l.tenant_id = p.tenant_id and l.product_id = p.id and l.branch_id = ${q.branchId}::uuid
          left join lateral (select min(m.at) as at from stock_movements m where m.product_id = p.id) f on true
          left join lateral (select g.supplier_id, gl.cost from grn_lines gl join grns g on g.tenant_id = gl.tenant_id and g.id = gl.grn_id where gl.product_id = p.id order by g.at desc, g.id desc limit 1) g on true
         where p.kind = 'standard' and p.track_stock and p.archived_at is null`);
      const moves = new Map<string, Move[]>();
      for (const m of await rows<Move & { day: string }>(tx, sql`
        select product_id as id, to_char(at at time zone 'Asia/Dhaka', 'YYYY-MM-DD') as day, sum(qty)::float8 as net, coalesce(sum(qty) filter (where qty > 0), 0)::float8 as into, coalesce(-sum(qty) filter (where reason in ('sale', 'return', 'void')), 0)::float8 as sold
          from stock_movements where branch_id = ${q.branchId}::uuid and at >= ${from} group by 1, 2`)) moves.set(m.id, [...(moves.get(m.id) ?? []), { ...m, n: at(m.day) }]);
      const all = goods.map((g): ReorderItem => {
        // A product that is newer than the window is judged by the days it was there.
        const first = Math.max(0, Math.min(q.window - 1, at(g.day)));
        const line = reorderLine({ onHand: g.onHand, reserved: g.reserved, onOrder: g.onOrder, reorderLevel: g.reorderLevel, decimals: g.decimals, days: q.window - first, moves: (moves.get(g.id) ?? []).map((m) => ({ ...m, n: m.n - first })) }, q.days);
        const { id, day: _, ...rest } = g;
        return { productId: id, ...rest, ...line };
      }).filter((x) => x.sold > 0 || x.suggested > 0);
      all.sort((a, b) => Number(b.suggested > 0) - Number(a.suggested > 0) || (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.name.localeCompare(b.name));
      return { items: all.slice(0, MOST), more: Math.max(0, all.length - MOST) };
    });
  }

  /** One draft per supplier, all or none. Nothing is ordered until somebody marks a draft as ordered. */
  create(who: Who, i: ReorderCreate): Promise<{ orders: PurchaseView[] }> {
    if (!who.has("purchases.orders")) throw new AppError("feature_locked", "Your plan doesn't include purchase orders.", { feature: "purchases.orders" });
    return this.db.run(async (tx) => {
      const orders: PurchaseView[] = [];
      for (const o of i.orders) orders.push(await this.purchases.saveOrder(who, { supplierId: o.supplierId, branchId: i.branchId, note: undefined, expectedAt: null, lines: o.lines }, undefined, tx));
      return { orders };
    }, { timeout: 30_000 });
  }
}

@Controller("t/:slug")
export class ReorderController {
  constructor(@Inject(ReorderService) private readonly svc: ReorderService) {}

  @TenantRoute({ feature: "inventory.reorder", permission: "purchases.view" })
  @Get("reorder")
  view(@Req() req: TenantRequest, @Query(new ZodPipe(ReorderQuery)) q: ReorderQuery) {
    return this.svc.view(whoIs(req), q);
  }
  @TenantRoute({ feature: "inventory.reorder", permission: "purchases.create", write: true })
  @Idempotent()
  @Post("reorder/orders")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(ReorderCreate)) body: ReorderCreate) {
    return this.svc.create(whoIs(req), body);
  }
}
