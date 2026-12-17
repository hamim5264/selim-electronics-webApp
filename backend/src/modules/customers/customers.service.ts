import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import type { AddressInput, AddressView, CustomerDetail, CustomerGroupInput, CustomerGroupView, CustomerInput, CustomerPage, CustomerQuery, CustomerStats, CustomerView, LevelSuggestion } from "@devengine/contracts/customers";
import { searchText } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { khataAges } from "../khata/ageing.js";
import { linkView, reminderView } from "../khata/khata.service.js";
import { messageView } from "../khata/messages.service.js";
import { byWho, postKhata } from "../money/ledgers.js";
import { cardView, pointsView } from "../rewards/views.js";
import { People } from "../tenancy/people.js";
import { cursorId } from "../stock/stock.service.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { brandShort } from "../../common/brand.js";
import { mediaUrl } from "../../storage/media-url.js";

export const WITH_BALANCE = { balance: true } as const;
const load = (tx: Tx, id: string) => tx.customer.findFirst({ where: { id }, include: WITH_BALANCE });
type Row = NonNullable<Awaited<ReturnType<typeof load>>>;

export const customerView = (c: Row): CustomerView => ({
  id: c.id, nameEn: c.nameEn, nameBn: c.nameBn ?? undefined, phone: c.phone, email: c.email ?? undefined, priceListId: c.priceListId, creditLimit: c.creditLimit === null ? null : Number(c.creditLimit),
  groupId: c.groupId, due: Number(c.balance?.due ?? 0), points: c.balance?.points ?? 0, optInSms: c.optInSms, noOffers: c.noOffers, tags: c.tags, notes: c.notes ?? undefined, taxId: c.taxId ?? undefined, createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(), archivedAt: c.archivedAt?.toISOString() ?? null,
});
type Level = NonNullable<CustomerGroupInput["level"]>;
const levelKey = (l: Level) => ({ minOrder: l.minOrder, suggest: l.suggest, rules: l.rules.map((r) => [r.productId, r.minQty, r.step ?? null]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) });
const GROUP = { rules: { orderBy: { productId: "asc" as const } } };
const groupView = (g: Awaited<ReturnType<typeof groupRows>>[number]): CustomerGroupView => ({
  id: g.id, name: g.name, nameBn: g.nameBn, priceListId: g.priceListId, discountPct: Number(g.discountPct) || undefined,
  level: g.dealer ? {
    minOrder: Number(g.minOrder ?? 0), rules: g.rules.map((r) => ({ productId: r.productId, minQty: Number(r.minQty), step: r.step === null ? undefined : Number(r.step) })),
    suggest: g.suggestMonths && g.suggestSpent ? { months: g.suggestMonths, spent: Number(g.suggestSpent) } : null,
  } : undefined,
});
const groupRows = (tx: Tx, where: object = {}) => tx.customerGroup.findMany({ where, include: GROUP, orderBy: { id: "asc" } });
export const findGroups = async (tx: Tx): Promise<CustomerGroupView[]> => (await groupRows(tx)).map(groupView);
const addressView = (a: NonNullable<Awaited<ReturnType<Tx["customerAddress"]["findFirst"]>>>): AddressView => ({ id: a.id, label: a.label, line: a.line, area: a.area ?? undefined, district: a.district ?? undefined, phone: a.phone ?? undefined });
/** Photos customers gave on the shop's website, by the phone number in the customer list. */
async function photosOf(tx: Tx, rows: { phone: string }[]): Promise<Map<string, string>> {
  const of = await tx.storeCustomer.findMany({ where: { phone: { in: rows.map((c) => c.phone.replace(/^\+88/, "")) }, avatarKey: { not: null } }, select: { phone: true, avatarKey: true } });
  return new Map(of.map((c) => [`+88${c.phone}`, mediaUrl(c.avatarKey)!]));
}
const NO_SALES: CustomerStats = { salesCount: 0, spent: 0, lastSaleAt: null };

/** Customer profiles, groups and addresses. What they bought comes from the sales, what they owe from the khata. */
@Injectable()
export class CustomersService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People) {}

  list(q: CustomerQuery): Promise<CustomerPage> {
    const words = searchText(q.q ?? "").split(" ").filter(Boolean);
    return this.db.run(async (tx) => {
      const rows = await tx.customer.findMany({
        where: {
          ...(q.archived === "all" ? {} : { archivedAt: q.archived === "yes" ? { not: null } : null }),
          ...(q.groupId ? { groupId: q.groupId } : {}), ...(q.balance === "all" ? {} : { balance: { due: q.balance === "owing" ? { gt: 0 } : { lt: 0 } } }),
          AND: [...words.map((w) => ({ searchText: { contains: w } })), ...(q.cursor ? [await this.after(tx, q)] : [])],
        },
        include: WITH_BALANCE, orderBy: q.sort === "due" ? [{ balance: { due: q.balance === "advance" ? "asc" : "desc" } }, { id: "desc" }] : { id: "desc" }, take: q.limit + 1,
      });
      const page = rows.slice(0, q.limit);
      const stats = await this.stats(tx, page.map((c) => c.id)), photos = await photosOf(tx, page);
      return { items: page.map((c) => ({ ...customerView(c), avatar: photos.get(c.phone) ?? null, stats: stats.get(c.id) ?? NO_SALES })), nextCursor: rows.length > q.limit ? page[q.limit - 1].id : null };
    });
  }

  /** Rows after the cursor row. Sorted by balance, the rows without one can't be placed, so that sort only goes with a balance filter. */
  private async after(tx: Tx, q: CustomerQuery): Promise<object> {
    const id = cursorId(q.cursor!);
    if (q.sort !== "due") return { id: { lt: id } };
    const due = (await tx.customerBalance.findFirst({ where: { customerId: id } }))?.due ?? 0n;
    return { OR: [{ balance: { due: q.balance === "advance" ? { gt: due } : { lt: due } } }, { balance: { due }, id: { lt: id } }] };
  }

  async get(who: Who, id: string): Promise<CustomerDetail> {
    const sees = who.can("khata.view");
    const d = await this.db.run(async (tx) => {
      const c = await load(tx, id);
      if (!c) throw new AppError("not_found", "Customer not found.");
      const where = { customerId: id }, newest = { id: "desc" as const };
      const age = sees ? (await khataAges(tx, [id])).get(id) : undefined;
      const reminder = sees ? await tx.reminder.findFirst({ where }) : null;
      return {
        ...customerView(c), avatar: (await photosOf(tx, [c])).get(c.phone) ?? null, stats: (await this.stats(tx, [id])).get(id) ?? NO_SALES,
        addresses: (await tx.customerAddress.findMany({ where, orderBy: { id: "asc" } })).map(addressView),
        cards: (await tx.giftCard.findMany({ where, orderBy: newest, take: 50 })).map(cardView), loyalty: (await tx.loyaltyTxn.findMany({ where, orderBy: newest, take: 100 })).map(pointsView),
        khata: sees ? {
          ageing: age?.ageing ?? { b0: 0, b30: 0, b60: 0, b90: 0, total: 0, oldestDays: 0 }, lastAt: age?.lastAt ?? null, reminder: reminder && reminderView(reminder),
          messages: (await tx.message.findMany({ where, orderBy: newest, take: 50 })).map(messageView), links: (await tx.shareLink.findMany({ where, orderBy: { createdAt: "desc" }, take: 20 })).map(linkView),
        } : null,
        audit: sees ? await tx.auditLog.findMany({ where: { target: `customer:${id}` }, orderBy: { at: "desc" }, take: 60 }) : [],
      };
    });
    const { audit, ...rest } = d;
    const names = await this.people.names([...new Set(audit.flatMap((a) => (a.actorId && a.actorKind === "member" ? [a.actorId] : [])))]);
    return { ...rest, activity: audit.map((a) => ({ id: a.id, at: a.at.toISOString(), by: (a.actorId && names.get(a.actorId)) || brandShort(), action: a.action, details: a.details as Record<string, unknown> })) };
  }

  async save(who: Who, i: CustomerInput, id?: string): Promise<CustomerView> {
    const data = {
      nameEn: i.nameEn, nameBn: i.nameBn ?? null, phone: i.phone, email: i.email ?? null, priceListId: i.priceListId, creditLimit: i.creditLimit === null ? null : BigInt(i.creditLimit),
      optInSms: i.optInSms, ...(i.noOffers === undefined ? {} : { noOffers: i.noOffers }), groupId: i.groupId, tags: [...new Set(i.tags)], notes: i.notes ?? null, taxId: i.taxId ?? null, searchText: searchText(i.nameEn, i.nameBn, i.phone),
    };
    try {
      return await this.db.run(async (tx) => {
        if (i.priceListId && !(await tx.priceList.count({ where: { id: i.priceListId } }))) throw new AppError("not_found", "Price list not found.");
        if (i.groupId && !(await tx.customerGroup.count({ where: { id: i.groupId } }))) throw new AppError("not_found", "Customer group not found.");
        if (id) {
          const before = await tx.customer.findFirst({ where: { id } });
          if (!before) throw new AppError("not_found", "Customer not found.");
          const row = await tx.customer.update({ where: { id }, data, include: WITH_BALANCE });
          // No names or phones in the audit log: the id says who, the limit is what matters.
          await auditAs(tx, who, "customer.update", `customer:${id}`, before.creditLimit === row.creditLimit ? {} : { limitFrom: num(before.creditLimit), limitTo: num(row.creditLimit) });
          return customerView(row);
        }
        // Somebody who was removed and comes back keeps their history.
        const gone = await tx.customer.findFirst({ where: { phone: i.phone, archivedAt: { not: null } } });
        const row = gone ? await tx.customer.update({ where: { id: gone.id }, data: { ...data, archivedAt: null } }) : await tx.customer.create({ data: { id: newId(), tenantId: who.tenantId, ...data } });
        await auditAs(tx, who, gone ? "customer.restore" : "customer.create", `customer:${row.id}`);
        if (i.openingDue) {
          if (!who.can("khata.write") || !who.has("khata.core")) throw new AppError("forbidden", "Your role can't write in the khata.", { permission: "khata.write" });
          await postKhata(tx, byWho(who), { customerId: row.id, kind: i.openingDue > 0 ? "gave" : "got", amount: Math.abs(i.openingDue), refType: "opening", at: new Date() });
        }
        return customerView((await load(tx, row.id))!);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "A customer with this phone exists.", [{ path: "phone", message: "taken" }]);
      throw e;
    }
  }

  archive(who: Who, id: string, archived: boolean): Promise<CustomerView> {
    return this.db.run(async (tx) => {
      const c = await load(tx, id);
      if (!c) throw new AppError("not_found", "Customer not found.");
      if (!!c.archivedAt === archived) return customerView(c);
      if (archived && c.balance?.due) throw new AppError("validation_failed", c.balance.due > 0n ? "This customer still owes money. Settle the khata first." : "The shop still owes this customer money. Settle the khata first.", { reason: "balance" });
      const row = await tx.customer.update({ where: { id }, data: { archivedAt: archived ? new Date() : null }, include: WITH_BALANCE });
      await auditAs(tx, who, archived ? "customer.archive" : "customer.restore", `customer:${id}`);
      return customerView(row);
    });
  }

  // ── addresses and groups ──────────────────────────────────────────────────────────────
  saveAddress(customerId: string, who: Who, i: AddressInput, id?: string): Promise<AddressView[]> {
    const data = { label: i.label, line: i.line, area: i.area ?? null, district: i.district ?? null, phone: i.phone ?? null };
    return this.db.run(async (tx) => {
      if (!(await tx.customer.count({ where: { id: customerId } }))) throw new AppError("not_found", "Customer not found.");
      if (!id && (await tx.customerAddress.count({ where: { customerId } })) >= 20) throw new AppError("validation_failed", "A customer can have up to 20 addresses.");
      const { count } = id ? await tx.customerAddress.updateMany({ where: { id, customerId }, data }) : await tx.customerAddress.createMany({ data: [{ id: newId(), tenantId: who.tenantId, customerId, ...data }] });
      if (!count) throw new AppError("not_found", "Address not found.");
      return (await tx.customerAddress.findMany({ where: { customerId }, orderBy: { id: "asc" } })).map(addressView);
    });
  }

  removeAddress(customerId: string, id: string): Promise<AddressView[]> {
    return this.db.run(async (tx) => {
      await tx.customerAddress.deleteMany({ where: { id, customerId } });
      return (await tx.customerAddress.findMany({ where: { customerId }, orderBy: { id: "asc" } })).map(addressView);
    });
  }

  groups(): Promise<CustomerGroupView[]> {
    return this.db.run(findGroups);
  }

  async saveGroup(who: Who, i: CustomerGroupInput, id?: string): Promise<CustomerGroupView> {
    const data = { name: i.name, nameBn: i.nameBn || i.name, priceListId: i.priceListId, discountPct: i.discountPct };
    try {
      return await this.db.run(async (tx) => {
        if (i.priceListId && !(await tx.priceList.count({ where: { id: i.priceListId } }))) throw new AppError("not_found", "Price list not found.");
        if (id && !(await tx.customerGroup.count({ where: { id } }))) throw new AppError("not_found", "Group not found.");
        const l = i.level;
        if (l && !who.has("pack.wholesale")) {
          // Without the feature a level stays as it is; a new one or a change needs it.
          const had = id ? (await findGroups(tx)).find((g) => g.id === id)?.level : undefined;
          if (!isDeepStrictEqual(levelKey(l), had && levelKey(had))) throw new AppError("feature_locked", "Your plan doesn't include dealer levels.", { feature: "pack.wholesale" });
        }
        const level = l === undefined ? {} : { dealer: !!l, minOrder: l?.minOrder ? BigInt(l.minOrder) : null, suggestMonths: l?.suggest?.months ?? null, suggestSpent: l?.suggest ? BigInt(l.suggest.spent) : null };
        const row = id ? await tx.customerGroup.update({ where: { id }, data: { ...data, ...level } }) : await tx.customerGroup.create({ data: { id: newId(), tenantId: who.tenantId, ...data, ...level } });
        if (l !== undefined) {
          const rules = l?.rules ?? [];
          if ((await tx.product.count({ where: { id: { in: rules.map((r) => r.productId) } } })) !== rules.length) throw new AppError("not_found", "Product not found.");
          await tx.dealerRule.deleteMany({ where: { groupId: row.id } });
          await tx.dealerRule.createMany({ data: rules.map((r) => ({ tenantId: who.tenantId, groupId: row.id, productId: r.productId, minQty: r.minQty, step: r.step ?? null })) });
        }
        await auditAs(tx, who, id ? "customer_group.update" : "customer_group.create", `customer_group:${row.id}`, { discountPct: i.discountPct });
        return groupView((await groupRows(tx, { id: row.id }))[0]);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "That group exists.", [{ path: "name", message: "taken" }]);
      throw e;
    }
  }

  /** Its customers stay; they just aren't in a group any more. */
  removeGroup(who: Who, id: string): Promise<CustomerGroupView[]> {
    return this.db.run(async (tx) => {
      await tx.customer.updateMany({ where: { groupId: id }, data: { groupId: null, updatedAt: new Date() } });
      if (!(await tx.customerGroup.deleteMany({ where: { id } })).count) throw new AppError("not_found", "Group not found.");
      await auditAs(tx, who, "customer_group.remove", `customer_group:${id}`);
      return findGroups(tx);
    });
  }

  /** Puts one customer in a group, or in none, and leaves the rest of the profile alone. */
  moveTo(who: Who, customerId: string, groupId: string | null): Promise<CustomerView> {
    return this.db.run(async (tx) => {
      if (groupId && !(await tx.customerGroup.count({ where: { id: groupId } }))) throw new AppError("not_found", "Customer group not found.");
      const { count } = await tx.customer.updateMany({ where: { id: customerId, archivedAt: null }, data: { groupId, updatedAt: new Date() } });
      if (!count) throw new AppError("not_found", "Customer not found.");
      await auditAs(tx, who, "customer.group", `customer:${customerId}`, { groupId });
      return customerView((await load(tx, customerId))!);
    });
  }

  /** Customers whose purchases earn a higher dealer level than they have. It only suggests: a person decides. */
  suggestions(who: Who, now = new Date()): Promise<LevelSuggestion[]> {
    return this.db.run(async (tx) => {
      const levels = (await findGroups(tx)).filter((g) => g.level?.suggest), out = new Map<string, LevelSuggestion>();
      const need = (id: string | null) => levels.find((g) => g.id === id)?.level?.suggest?.spent ?? 0;
      for (const g of levels.sort((a, b) => b.level!.suggest!.spent - a.level!.suggest!.spent)) {
        const { months, spent } = g.level!.suggest!, since = new Date(now);
        since.setUTCMonth(since.getUTCMonth() - months);
        const rows = await tx.$queryRaw<{ id: string; name: string; phone: string; group_id: string | null; spent: bigint }[]>`
          select * from (
            select c.id, c.name_en as name, c.phone, c.group_id, (sum(s.total) - coalesce(sum((select sum(r.total) from returns r where r.sale_id = s.id)), 0))::bigint as spent
              from customers c join sales s on s.customer_id = c.id and s.status <> 'void' and s.sold_at >= ${since}
             where c.archived_at is null and c.group_id is distinct from ${g.id}::uuid group by c.id) t
           where t.spent >= ${spent} order by t.spent desc limit 200`;
        for (const r of rows) if (!out.has(r.id) && need(r.group_id) < spent) out.set(r.id, { customerId: r.id, name: r.name, phone: r.phone, groupId: r.group_id, toGroupId: g.id, months, spent: Number(r.spent) });
      }
      return [...out.values()];
    });
  }

  private async stats(tx: Tx, ids: string[]): Promise<Map<string, CustomerStats>> {
    if (!ids.length) return new Map();
    const rows = await tx.$queryRaw<{ id: string; n: number; spent: bigint; last: Date }[]>`
      select s.customer_id as id, count(*)::int as n, max(s.sold_at) as last,
             (sum(s.total) - coalesce(sum((select sum(r.total) from returns r where r.sale_id = s.id)), 0))::bigint as spent
        from sales s where s.customer_id = any(${ids}::uuid[]) and s.status <> 'void' group by 1`;
    return new Map(rows.map((r) => [r.id, { salesCount: r.n, spent: Number(r.spent), lastSaleAt: r.last.toISOString() }]));
  }
}
const num = (v: bigint | null) => (v === null ? null : Number(v));
