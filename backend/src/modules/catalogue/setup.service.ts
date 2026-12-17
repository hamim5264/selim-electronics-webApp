import { Inject, Injectable } from "@nestjs/common";
import type { BrandInput, BrandView, CatalogueSetup, CategoryInput, CategoryView, PriceListInput, PriceListView, SizeChartInput, SizeChartView, UnitInput, UnitView } from "@devengine/contracts/catalogue";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { auditAs, type Who } from "../tenancy/who.js";

type Row<K extends "category" | "brand"> = NonNullable<Awaited<ReturnType<Tx[K]["findFirst"]>>>;
const iso = (d: Date | null) => d?.toISOString() ?? null;
const categoryView = (c: Row<"category">): CategoryView => ({ id: c.id, nameEn: c.nameEn, nameBn: c.nameBn, parentId: c.parentId, icon: c.icon, sort: c.sort, sizeChartId: c.sizeChartId, archivedAt: iso(c.archivedAt) });
const brandView = (b: Row<"brand">): BrandView => ({ id: b.id, name: b.name, archivedAt: iso(b.archivedAt) });

const findUnits = (tx: Tx, where: object = {}) => tx.unit.findMany({ where, include: { conversions: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
const unitView = (u: Awaited<ReturnType<typeof findUnits>>[number]): UnitView => ({
  id: u.id, name: u.name, nameBn: u.nameBn, base: u.base, decimals: u.decimals === 3 ? 3 : 0, conversions: u.conversions.map((c) => ({ unitId: c.toUnitId, factor: Number(c.factor) })),
});
const chartView = (c: NonNullable<Awaited<ReturnType<Tx["sizeChart"]["findFirst"]>>>): SizeChartView => ({
  id: c.id, name: c.name, nameBn: c.nameBn, unit: c.unit as SizeChartView["unit"], columns: c.columns as string[], rows: c.rows as string[][], note: c.note ?? undefined, noteBn: c.noteBn ?? undefined,
});
const findLists = (tx: Tx, where: object = {}) => tx.priceList.findMany({ where, include: { items: true }, orderBy: { id: "asc" } });
const listView = (p: Awaited<ReturnType<typeof findLists>>[number]): PriceListView => ({
  id: p.id, name: p.name, nameBn: p.nameBn, kind: p.kind as PriceListView["kind"], minQty: p.minQty === null ? undefined : Number(p.minQty), prices: Object.fromEntries(p.items.map((i) => [i.productId, Number(i.price)])),
});

/** Categories, brands, units and price lists. */
@Injectable()
export class SetupService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  all(): Promise<CatalogueSetup> {
    return this.db.run(async (tx) => ({
      categories: (await tx.category.findMany({ orderBy: [{ sort: "asc" }, { id: "asc" }] })).map(categoryView),
      brands: (await tx.brand.findMany({ orderBy: { name: "asc" } })).map(brandView),
      units: (await findUnits(tx)).map(unitView),
      priceLists: (await findLists(tx)).map(listView),
      sizeCharts: (await tx.sizeChart.findMany({ orderBy: [{ name: "asc" }, { id: "asc" }] })).map(chartView),
    }));
  }

  saveCategory(who: Who, input: CategoryInput, id?: string): Promise<CategoryView> {
    return this.named(input.nameEn, async (tx) => {
      if (input.parentId) {
        const parent = await tx.category.findFirst({ where: { id: input.parentId } });
        if (!parent) throw new AppError("not_found", "Parent category not found.");
        // Two levels, as the screens show them. This also rules out loops.
        if (parent.parentId || parent.id === id) throw new AppError("validation_failed", "Pick a top-level category as the parent.", [{ path: "parentId", message: "not top level" }]);
        if (id && (await tx.category.count({ where: { parentId: id } }))) throw new AppError("validation_failed", "This category has subcategories, so it can't go under another one.", [{ path: "parentId", message: "has children" }]);
      }
      const data = { ...input, nameBn: input.nameBn || input.nameEn };
      if (input.sizeChartId) {
        if (!who.has("pack.fashion")) throw new AppError("feature_locked", "Your plan doesn't include size charts.", { feature: "pack.fashion" });
        await this.exists(tx.sizeChart.count({ where: { id: input.sizeChartId } }), "Size chart");
      }
      if (!id) return categoryView(await tx.category.create({ data: { id: newId(), tenantId: who.tenantId, ...data } }));
      await this.exists(tx.category.count({ where: { id } }), "Category");
      return categoryView(await tx.category.update({ where: { id }, data }));
    });
  }

  archiveCategory(id: string, archived: boolean): Promise<CategoryView> {
    return this.db.run(async (tx) => {
      await this.exists(tx.category.count({ where: { id } }), "Category");
      return categoryView(await tx.category.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } }));
    });
  }

  saveBrand(who: Who, input: BrandInput, id?: string): Promise<BrandView> {
    return this.named(input.name, async (tx) => {
      if (!id) return brandView(await tx.brand.create({ data: { id: newId(), tenantId: who.tenantId, name: input.name } }));
      await this.exists(tx.brand.count({ where: { id } }), "Brand");
      return brandView(await tx.brand.update({ where: { id }, data: { name: input.name } }));
    });
  }

  archiveBrand(id: string, archived: boolean): Promise<BrandView> {
    return this.db.run(async (tx) => {
      await this.exists(tx.brand.count({ where: { id } }), "Brand");
      return brandView(await tx.brand.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } }));
    });
  }

  /** Returns every unit: making one the default changes the others. */
  saveUnit(who: Who, input: UnitInput, id?: string): Promise<UnitView[]> {
    return this.named(input.name, async (tx) => {
      const unitId = id ?? newId();
      const to = input.conversions.map((c) => c.unitId);
      if (new Set(to).size !== to.length || to.includes(unitId)) throw new AppError("validation_failed", "Use each other unit once.", [{ path: "conversions", message: "repeated" }]);
      if ((await tx.unit.count({ where: { id: { in: to } } })) !== to.length) throw new AppError("not_found", "Unit not found.");
      const data = { name: input.name, nameBn: input.nameBn || input.name, base: input.base, decimals: input.decimals };
      if (input.base) await tx.unit.updateMany({ where: { id: { not: unitId } }, data: { base: false } });
      if (id) {
        await this.exists(tx.unit.count({ where: { id } }), "Unit");
        await tx.unit.update({ where: { id }, data });
        await tx.unitConversion.deleteMany({ where: { unitId } });
      } else await tx.unit.create({ data: { id: unitId, tenantId: who.tenantId, ...data } });
      await tx.unitConversion.createMany({ data: input.conversions.map((c) => ({ tenantId: who.tenantId, unitId, toUnitId: c.unitId, factor: c.factor })) });
      return (await findUnits(tx)).map(unitView);
    });
  }

  removeUnit(id: string): Promise<UnitView[]> {
    return this.db.run(async (tx) => {
      if (await tx.product.count({ where: { unitId: id } })) throw new AppError("validation_failed", "Products use this unit, so it can't be removed.");
      if (await tx.productUnit.count({ where: { unitId: id } })) throw new AppError("validation_failed", "Products are bought or sold in this unit, so it can't be removed.");
      if ((await tx.unit.count()) <= 1) throw new AppError("validation_failed", "Keep at least one unit.");
      await this.exists(tx.unit.deleteMany({ where: { id } }).then((r) => r.count), "Unit");
      return (await findUnits(tx)).map(unitView);
    });
  }

  savePriceList(who: Who, input: PriceListInput, id?: string): Promise<PriceListView> {
    return this.db.run(async (tx) => {
      const listId = id ?? newId();
      const products = Object.keys(input.prices);
      if ((await tx.product.count({ where: { id: { in: products } } })) !== products.length) throw new AppError("not_found", "Product not found.");
      const data = { name: input.name, nameBn: input.nameBn || input.name, kind: input.kind, minQty: input.minQty || null };
      if (id) {
        await this.exists(tx.priceList.count({ where: { id } }), "Price list");
        await tx.priceList.update({ where: { id }, data });
        await tx.priceListItem.deleteMany({ where: { priceListId: id } });
      } else await tx.priceList.create({ data: { id: listId, tenantId: who.tenantId, ...data } });
      await tx.priceListItem.createMany({ data: products.map((productId) => ({ tenantId: who.tenantId, priceListId: listId, productId, price: BigInt(input.prices[productId]) })) });
      await auditAs(tx, who, id ? "price_list.update" : "price_list.create", `price_list:${listId}`, { products: products.length });
      return listView((await findLists(tx, { id: listId }))[0]);
    });
  }

  removePriceList(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      // Customers and groups that had it go back to the normal prices.
      const gone = { where: { priceListId: id }, data: { priceListId: null, updatedAt: new Date() } };
      await tx.customer.updateMany(gone);
      await tx.customerGroup.updateMany(gone);
      await this.exists(tx.priceList.deleteMany({ where: { id } }).then((r) => r.count), "Price list");
      await auditAs(tx, who, "price_list.remove", `price_list:${id}`);
    });
  }

  saveSizeChart(who: Who, input: SizeChartInput, id?: string): Promise<SizeChartView> {
    return this.db.run(async (tx) => {
      const data = { name: input.name, nameBn: input.nameBn || input.name, unit: input.unit, columns: input.columns, rows: input.rows, note: input.note ?? null, noteBn: input.noteBn ?? null };
      if (!id) return chartView(await tx.sizeChart.create({ data: { id: newId(), tenantId: who.tenantId, ...data } }));
      await this.exists(tx.sizeChart.count({ where: { id } }), "Size chart");
      return chartView(await tx.sizeChart.update({ where: { id }, data }));
    });
  }

  /** Products and categories that had it show none. */
  removeSizeChart(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const gone = { where: { sizeChartId: id }, data: { sizeChartId: null, updatedAt: new Date() } };
      await tx.product.updateMany(gone);
      await tx.category.updateMany(gone);
      await this.exists(tx.sizeChart.deleteMany({ where: { id } }).then((r) => r.count), "Size chart");
      await auditAs(tx, who, "size_chart.remove", `size_chart:${id}`);
    });
  }

  private async named<T>(name: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.run(fn);
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", `"${name}" already exists.`, [{ path: "name", message: "taken" }]);
      throw e;
    }
  }

  private async exists(count: Promise<number>, what: string): Promise<void> {
    if (!(await count)) throw new AppError("not_found", `${what} not found.`);
  }
}
