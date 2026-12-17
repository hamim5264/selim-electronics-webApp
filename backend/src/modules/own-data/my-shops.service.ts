import { Inject, Injectable } from "@nestjs/common";
import type { MyShop } from "@devengine/contracts/open-data";
import { dhakaDay } from "@devengine/core/reports/kit";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { mediaUrl } from "../../storage/media-url.js";
import { Notices } from "../notices/notices.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { roleOf } from "../tenancy/roles.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { permissionsOf, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs, type Who } from "../tenancy/who.js";

const DAY_MS = 86_400_000;

/** One person, several shops: today's sales, dues and what waits in each, as far as their role there shows it. */
@Injectable()
export class MyShopsService {
  constructor(
    @Inject(ShopLookup) private readonly lookup: ShopLookup,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(Notices) private readonly notices: Notices,
  ) {}

  async list(userId: string, now = new Date()): Promise<{ items: MyShop[] }> {
    const items: MyShop[] = [];
    // One after the other: somebody with twenty shops must not take twenty connections.
    for (const m of await this.lookup.ofUser(userId)) {
      const state = await this.entitlements.load(m.tenantId), perms = permissionsOf(m, state.roles), role = roleOf(state.roles, m.isOwner ? "role_owner" : m.roleId), mode = state.effective.mode;
      const who = whoIs({ member: { id: m.id, userId, name: m.user.name, roleId: m.roleId, isOwner: m.isOwner, branchIds: m.branchIds.length ? m.branchIds : null }, tenantState: state, permissions: perms === "all" ? ["*"] : perms } as unknown as TenantRequest);
      const base = { tenantId: m.tenantId, slug: m.tenant.slug, name: m.tenant.nameEn, nameBn: m.tenant.nameBn ?? m.tenant.nameEn, logo: mediaUrl(m.tenant.logoKey), role: role?.name ?? "", roleBn: role?.nameBn ?? "", isOwner: m.isOwner, mode: mode as MyShop["mode"] };
      // Figures only where this person may open the reports.
      items.push(mode === "locked" || !who.can("reports.view") ? { ...base, today: null, dues: null, alerts: null } : { ...base, ...(await this.db.runAs(m.tenantId, (tx) => this.figures(tx, who, now))) });
    }
    return { items };
  }

  private async figures(tx: Tx, who: Who, now: Date): Promise<Pick<MyShop, "today" | "dues" | "alerts">> {
    const today = new Date(`${dhakaDay(now)}T00:00:00+06:00`), before = new Date(today.getTime() - DAY_MS), at = who.branchIds;
    const [s] = await tx.$queryRaw<{ n: number; total: bigint; yesterday: bigint }[]>`
      with sold as (select sold_at as at, total as amount, 1 as n from sales where status <> 'void' and sold_at >= ${before}::timestamptz and (${at}::uuid[] is null or branch_id = any(${at}::uuid[]))
              union all select r.at, -r.total, 0 from returns r where r.at >= ${before}::timestamptz and (${at}::uuid[] is null or r.branch_id = any(${at}::uuid[])))
      select coalesce(sum(n) filter (where at >= ${today}::timestamptz), 0)::int as n, coalesce(sum(amount) filter (where at >= ${today}::timestamptz), 0)::bigint as total, coalesce(sum(amount) filter (where at < ${today}::timestamptz), 0)::bigint as yesterday from sold`;
    const khata = who.can("khata.view") && who.has("khata.core"), [d] = khata ? await tx.$queryRaw<{ get: bigint; n: number }[]>`select coalesce(sum(due), 0)::bigint as get, count(*)::int as n from customer_balances where due > 0` : [];
    const orders = who.can("orders.view") && who.has("orders.inbox") ? await tx.order.count({ where: { status: "new", ...(at ? { branchId: { in: at } } : {}) } }) : null;
    const [low] = who.can("stock.view") ? await tx.$queryRaw<{ n: number }[]>`
      select count(*)::int as n from products p where p.archived_at is null and p.kind = 'standard' and p.track_stock and p.reorder_level > 0
         and coalesce((select sum(l.on_hand) from stock_levels l where l.product_id = p.id and (${at}::uuid[] is null or l.branch_id = any(${at}::uuid[]))), 0) <= p.reorder_level` : [];
    return { today: { count: s.n, total: Number(s.total), yesterday: Number(s.yesterday) }, dues: d ? { get: Number(d.get), customers: d.n } : null, alerts: { newOrders: orders, lowStock: low?.n ?? null, unread: await this.notices.unread(tx, who) } };
  }
}
