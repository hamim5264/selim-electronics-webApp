import { Inject, Injectable } from "@nestjs/common";
import { ProductInput } from "@devengine/contracts/catalogue";
import { CustomerInput } from "@devengine/contracts/customers";
import type { OpenCustomer, OpenCustomerInput, OpenCustomerQuery, OpenOrder, OpenOrderInput, OpenOrderQuery, OpenPage, OpenProduct, OpenProductInput, OpenProductQuery, OpenSale, OpenSaleQuery, OpenStock, OpenStockQuery } from "@devengine/contracts/open-data";
import { OrderInput } from "@devengine/contracts/orders";
import { slugify } from "@devengine/core/stock";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { isUuid, newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { ImportService, norm } from "../catalogue/import.service.js";
import { ProductsService } from "../catalogue/products.service.js";
import { CustomersService } from "../customers/customers.service.js";
import { OrdersService } from "../orders/orders.service.js";
import type { Who } from "../tenancy/who.js";
import { openCustomers, openOrders, openProducts, openSales } from "./views.js";

const DAY_MS = 86_400_000;
const day = (d: string) => new Date(`${d}T00:00:00+06:00`);
const between = (field: string, q: { from?: string; to?: string }): object[] => [...(q.from ? [{ [field]: { gte: day(q.from) } }] : []), ...(q.to ? [{ [field]: { lt: new Date(day(q.to).getTime() + DAY_MS) } }] : [])];

/** The open API: the same services as the screens, so stock, prices and limits follow the same rules. */
@Injectable()
export class OpenService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ProductsService) private readonly goods: ProductsService,
    @Inject(ImportService) private readonly imports: ImportService,
    @Inject(CustomersService) private readonly people: CustomersService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  /** Pages by when something last changed (`updatedSince`: oldest change first, to catch up) or was made (newest first). */
  private async page<T extends { id: string }>(read: (tx: Tx, where: object, page: { orderBy: object[]; take: number }) => Promise<T[]>, q: { cursor?: string; limit: number }, where: object[], field: string, oldestFirst: boolean, at: (t: T) => string): Promise<OpenPage<T>> {
    const after = q.cursor ? readTimeCursor(q.cursor) : null, dir = oldestFirst ? "asc" : "desc", past = oldestFirst ? "gt" : "lt";
    const rows = await this.db.run((tx) => read(tx, { AND: [...where, ...(after ? [{ OR: [{ [field]: { [past]: after.at } }, { [field]: after.at, id: { [past]: after.id } }] }] : [])] }, { orderBy: [{ [field]: dir }, { id: dir }], take: q.limit + 1 }));
    const last = rows[q.limit - 1];
    return { items: rows.slice(0, q.limit), nextCursor: rows.length > q.limit ? timeCursor(new Date(at(last)), last.id) : null };
  }
  private async one<T>(read: (tx: Tx, where: object) => Promise<T[]>, id: string, what: string): Promise<T> {
    const [hit] = await this.db.run((tx) => read(tx, { id }));
    if (!hit) throw new AppError("not_found", `${what} not found.`);
    return hit;
  }

  // ── products and stock ────────────────────────────────────────────────────────────────
  products(q: OpenProductQuery): Promise<OpenPage<OpenProduct>> {
    const since = q.updatedSince ? [{ updatedAt: { gte: new Date(q.updatedSince) } }] : [{ archivedAt: null }];
    return this.page(openProducts, q, [...since, ...(q.sku ? [{ sku: { equals: q.sku.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }] : []), ...(q.barcode ? [{ barcode: q.barcode }] : [])], q.updatedSince ? "updatedAt" : "createdAt", !!q.updatedSince, (p) => (q.updatedSince ? p.updatedAt : p.createdAt));
  }
  product = (id: string) => this.one(openProducts, id, "Product");
  async addProduct(who: Who, i: OpenProductInput): Promise<OpenProduct> {
    const id = await this.db.run(async (tx) => {
      const units = await tx.unit.findMany({ orderBy: [{ base: "desc" }, { createdAt: "asc" }] }), unit = i.unit ? units.find((u) => norm(u.name) === norm(i.unit!) || norm(u.nameBn) === norm(i.unit!)) : units[0];
      if (!unit) throw new AppError("validation_failed", `The shop has no unit "${i.unit ?? ""}".`, [{ path: "unit", message: "unknown" }]);
      return this.goods.createIn(tx, who, ProductInput.parse({
        kind: "standard", nameEn: i.name, nameBn: i.nameBn, sku: i.sku, barcode: i.barcode, unitId: unit.id, categoryId: await this.imports.category(tx, who, i.category), brandId: await this.imports.brand(tx, who, i.brand), trackStock: true, tracking: "none",
        vatRate: i.vatRate, sdRate: 0, priceIncludesVat: i.priceIncludesVat, price: i.price, cost: 0, mrp: i.mrp, reorderLevel: i.reorderLevel, online: { published: false, slug: slugify(i.name).slice(0, 100) }, opening: [],
      }));
    });
    return this.product(id);
  }
  async stock(q: OpenStockQuery): Promise<OpenPage<OpenStock>> {
    const [p, b] = q.cursor?.split("_") ?? [];
    if (q.cursor && !(isUuid(p) && isUuid(b))) throw new AppError("validation_failed", "Bad cursor.", [{ path: "cursor", message: "invalid" }]);
    const rows = await this.db.run((tx) => tx.stockLevel.findMany({
      where: { product: { archivedAt: null }, ...(q.productId ? { productId: q.productId } : {}), ...(q.branchId ? { branchId: q.branchId } : {}), ...(q.cursor ? { OR: [{ productId: { gt: p } }, { productId: p, branchId: { gt: b } }] } : {}) },
      include: { product: { select: { sku: true } }, branch: { select: { nameEn: true } } }, orderBy: [{ productId: "asc" }, { branchId: "asc" }], take: q.limit + 1,
    })), last = rows[q.limit - 1];
    return {
      items: rows.slice(0, q.limit).map((l) => ({ productId: l.productId, sku: l.product.sku, branchId: l.branchId, branch: l.branch.nameEn, onHand: Number(l.onHand), reserved: Number(l.reserved), available: Math.round((Number(l.onHand) - Number(l.reserved)) * 1000) / 1000, updatedAt: l.updatedAt.toISOString() })),
      nextCursor: rows.length > q.limit ? `${last.productId}_${last.branchId}` : null,
    };
  }

  // ── customers ─────────────────────────────────────────────────────────────────────────
  customers(q: OpenCustomerQuery): Promise<OpenPage<OpenCustomer>> {
    const since = q.updatedSince ? [{ updatedAt: { gte: new Date(q.updatedSince) } }] : [{ archivedAt: null }];
    return this.page(openCustomers, q, [...since, ...(q.phone ? [{ phone: q.phone }] : [])], q.updatedSince ? "updatedAt" : "createdAt", !!q.updatedSince, (c) => (q.updatedSince ? c.updatedAt : c.createdAt));
  }
  customer = (id: string) => this.one(openCustomers, id, "Customer");
  async addCustomer(who: Who, i: OpenCustomerInput): Promise<OpenCustomer> {
    return this.customer((await this.people.save(who, CustomerInput.parse({ nameEn: i.name, nameBn: i.nameBn, phone: i.phone, email: i.email, notes: i.notes }))).id);
  }

  // ── orders and sales ──────────────────────────────────────────────────────────────────
  list = (q: OpenOrderQuery): Promise<OpenPage<OpenOrder>> => this.page(openOrders, q, [...(q.status ? [{ status: q.status }] : []), ...between("createdAt", q)], "createdAt", false, (o) => o.createdAt);
  order = (id: string) => this.one(openOrders, id, "Order");
  async addOrder(who: Who, i: OpenOrderInput): Promise<OpenOrder> {
    const ids = i.items.map((l) => l.productId), known = new Map((await this.db.runPlain((tx) => tx.product.findMany({ where: { id: { in: ids } }, select: { id: true, price: true } }))).map((p) => [p.id, Number(p.price)]));
    const gone = i.items.findIndex((l) => !known.has(l.productId));
    if (gone >= 0) throw new AppError("validation_failed", "This product isn't in the shop.", [{ path: `items.${gone}.productId`, message: "unknown" }]);
    const id = newId(), input = (prices: Map<string, number>) => OrderInput.parse({
      id, source: i.source, shipTo: i.shipTo, branchId: i.branchId, discount: i.discount, deliveryCharge: i.deliveryCharge, notes: i.notes, tags: i.tags,
      // A price the caller names is one agreed with the customer; otherwise the shop's own price counts.
      items: i.items.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice ?? prices.get(l.productId)!, priceOverride: l.unitPrice !== undefined })),
    });
    try {
      await this.orders.create(who, input(known));
    } catch (e) {
      // This customer has a price list of their own: take those prices.
      const lines = e instanceof AppError && e.code === "price_changed" ? (e.details as { lines?: { productId: string; price: number }[] } | undefined)?.lines : undefined;
      if (!lines) throw e;
      // The first try was rolled back, and its Idempotency-Key with it: the second one claims it again.
      const idem = this.cls.get("idem");
      if (idem) idem.claimedId = undefined;
      await this.orders.create(who, input(new Map([...known, ...lines.map((l) => [l.productId, l.price] as const)])));
    }
    return this.order(id);
  }
  sales = (q: OpenSaleQuery): Promise<OpenPage<OpenSale>> => this.page(openSales, q, between("soldAt", q), "soldAt", false, (s) => s.soldAt);
  sale = (id: string) => this.one(openSales, id, "Sale");
}
