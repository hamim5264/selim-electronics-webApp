import { Inject, Injectable } from "@nestjs/common";
import type { OpeningRow, ProductInput, ProductPage, ProductQuery, ProductSaved, ProductView } from "@devengine/contracts/catalogue";
import { searchText, slugify } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { bumpUsage } from "../../db/usage.js";
import { FileStorage } from "../../storage/storage.js";
import { imageUrls } from "../files/files.service.js";
import { StockBook } from "../stock/stock-book.js";
import { happened, listeners } from "../open-api/emit.js";
import { cursorId } from "../stock/stock.service.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { EXTRAS, barcodesFree, extrasView, inheritPacks, lockBarcodes, medicineWords, saveExtras } from "./product-extras.js";

const WITH = { image: { select: { variants: true } }, bundleItems: { orderBy: { productId: "asc" as const } }, ...EXTRAS };
type Row = Awaited<ReturnType<typeof findMany>>[number];
const findMany = (tx: Tx, where: object, take?: number) => tx.product.findMany({ where, include: WITH, orderBy: { id: "desc" }, take });

const num = (v: { toString(): string } | null) => (v === null ? undefined : Number(v));
const attrKey = (a: unknown) => JSON.stringify(Object.entries((a ?? {}) as Record<string, string>).sort(([x], [y]) => x.localeCompare(y)));
const big = (n: number | undefined) => (n === undefined ? null : BigInt(n));

/** What an import may change of a product that is there already. Money in paisa. */
export type ProductPatch = { nameEn?: string; nameBn?: string | null; barcode?: string | null; categoryId?: string | null; brandId?: string | null; price?: number; cost?: number; mrp?: number | null; vatRate?: number; reorderLevel?: number | null };

/** Products with their variants, bundles, list prices and opening stock. */
@Injectable()
export class ProductsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly storage: FileStorage) {}

  list(who: Who, q: ProductQuery): Promise<ProductPage> {
    const words = searchText(q.q ?? "").split(" ").filter(Boolean);
    return this.db.run(async (tx) => {
      const rows = await findMany(tx, {
        ...(q.archived === "all" ? {} : { archivedAt: q.archived === "yes" ? { not: null } : null }),
        ...(q.topLevel ? { parentId: null } : {}),
        ...(q.brandId ? { brandId: q.brandId } : {}),
        ...(q.categoryId ? { category: { OR: [{ id: q.categoryId }, { parentId: q.categoryId }] } } : {}),
        ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}),
        AND: words.map((w) => ({ searchText: { contains: w } })),
      }, q.limit + 1);
      return { items: rows.slice(0, q.limit).map((r) => this.view(who, r)), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null };
    });
  }

  /** Every product (archived ones too), or only those changed since: what a till keeps. */
  changed(who: Who, since?: Date): Promise<ProductView[]> {
    return this.db.run(async (tx) => (await findMany(tx, since ? { updatedAt: { gte: since } } : {})).map((r) => this.view(who, r)));
  }

  get(who: Who, id: string): Promise<ProductSaved> {
    return this.db.run((tx) => this.saved(tx, who, id));
  }

  create(who: Who, input: ProductInput): Promise<ProductSaved> {
    return this.guard(() => this.db.run(async (tx) => this.saved(tx, who, await this.createIn(tx, who, input)), { timeout: 30_000 }));
  }

  /** Creates one product inside the caller's transaction (also used by the import job). */
  async createIn(tx: Tx, who: Who, input: ProductInput): Promise<string> {
    await lockBarcodes(tx, who.tenantId);
    await this.check(tx, who, input);
    const id = newId();
    await this.countOne(tx, who);
    await tx.product.create({ data: { id, tenantId: who.tenantId, kind: input.kind, ...this.fields(input), onlineSlug: await this.freeSlug(tx, input.online.slug || input.nameEn) } });
    await this.saveBundle(tx, who, id, input);
    await this.savePrices(tx, who, id, input);
    await saveExtras(tx, who, id, input);
    if (input.opening.length) {
      if (input.kind !== "standard" || !input.trackStock) throw new AppError("validation_failed", "Opening stock is only for products that keep stock.", [{ path: "opening", message: "not tracked" }]);
      await this.openingStock(tx, who, id, input.opening);
    }
    await this.addVariants(tx, who, id, input);
    await auditAs(tx, who, "product.create", `product:${id}`, { sku: input.sku, price: input.price });
    await this.told(tx, who, id);
    return id;
  }

  update(who: Who, id: string, version: number, input: ProductInput): Promise<ProductSaved> {
    return this.guard(() => this.db.run(async (tx) => {
      await lockBarcodes(tx, who.tenantId);
      const before = await tx.product.findFirst({ where: { id } });
      if (!before) throw new AppError("not_found", "Product not found.");
      if (before.kind !== input.kind) throw new AppError("validation_failed", "The product type can't be changed.", [{ path: "kind", message: "fixed" }]);
      if (input.opening.length) throw new AppError("validation_failed", "Change stock of an existing product with an adjustment.", [{ path: "opening", message: "new products only" }]);
      await this.check(tx, who, input, before);
      const slug = input.online.slug && input.online.slug !== before.onlineSlug ? await this.freeSlug(tx, input.online.slug, id) : before.onlineSlug;
      // The version in the WHERE is the lock: of two people saving the same version, one gets version_conflict.
      const { count } = await tx.product.updateMany({ where: { id, version }, data: { ...this.fields(input), onlineSlug: slug, version: { increment: 1 }, updatedAt: new Date() } });
      if (!count) throw new AppError("version_conflict", "Someone else changed this product. Reload it and try again.", { version: before.version });
      await this.saveBundle(tx, who, id, input);
      await this.savePrices(tx, who, id, input);
      await saveExtras(tx, who, id, input);
      await this.addVariants(tx, who, id, input);
      const from = { price: Number(before.price), cost: Number(before.cost) };
      const changed = from.price !== input.price || from.cost !== input.cost;
      await auditAs(tx, who, "product.update", `product:${id}`, changed ? { from, to: { price: input.price, cost: input.cost } } : {});
      await this.told(tx, who, id);
      return this.saved(tx, who, id);
    }, { timeout: 30_000 }));
  }

  /** A few fields of a product, inside the caller's transaction (an import, or taking one back). `version`: only if nobody changed it since. */
  async patchIn(tx: Tx, who: Who, id: string, patch: ProductPatch, version?: number): Promise<{ before: ProductPatch; after: ProductPatch; version: number } | null> {
    if (patch.barcode !== undefined) await lockBarcodes(tx, who.tenantId);
    await tx.$queryRaw`select id from products where id = ${id}::uuid for update`;
    const p = await tx.product.findFirst({ where: { id, archivedAt: null } });
    if (!p) throw new AppError("not_found", "Product not found.");
    if (version !== undefined && p.version !== version) throw new AppError("version_conflict", "Someone changed this product.");
    const now: Required<ProductPatch> = { nameEn: p.nameEn, nameBn: p.nameBn, barcode: p.barcode, categoryId: p.categoryId, brandId: p.brandId, price: Number(p.price), cost: Number(p.cost), mrp: p.mrp === null ? null : Number(p.mrp), vatRate: Number(p.vatRate), reorderLevel: p.reorderLevel === null ? null : Number(p.reorderLevel) };
    const keys = (Object.keys(patch) as (keyof ProductPatch)[]).filter((k) => patch[k] !== undefined && patch[k] !== now[k]);
    if (!keys.length) return null;
    const pick = (from: ProductPatch) => Object.fromEntries(keys.map((k) => [k, from[k] ?? null])) as ProductPatch, next = { ...now, ...pick(patch) };
    if (p.minPrice && next.price < Number(p.minPrice)) throw new AppError("validation_failed", "Minimum price is above the selling price", [{ path: "price", message: "minPrice" }]);
    if (keys.includes("barcode")) await this.codesFree(tx, who, p.sku, next.barcode ?? undefined, id);
    await tx.product.update({ where: { id }, data: { nameEn: next.nameEn, nameBn: next.nameBn, barcode: next.barcode, categoryId: next.categoryId, brandId: next.brandId, price: BigInt(next.price), cost: BigInt(next.cost), mrp: next.mrp ? BigInt(next.mrp) : null, vatRate: next.vatRate, reorderLevel: next.reorderLevel, searchText: searchText(next.nameEn, next.nameBn ?? undefined, p.sku, next.barcode ?? undefined), version: { increment: 1 }, updatedAt: new Date() } });
    const money = now.price !== next.price || now.cost !== next.cost;
    await auditAs(tx, who, "product.update", `product:${id}`, money ? { from: { price: now.price, cost: now.cost }, to: { price: next.price, cost: next.cost } } : {});
    await this.told(tx, who, id);
    return { before: pick(now), after: pick(next), version: p.version + 1 };
  }

  /** Archiving a product takes its variants along; bringing it back counts toward the plan again. */
  archive(who: Who, id: string, archived: boolean): Promise<ProductSaved> {
    return this.guard(() => this.db.run((tx) => this.archiveIn(tx, who, id, archived)));
  }
  async archiveIn(tx: Tx, who: Who, id: string, archived: boolean): Promise<ProductSaved> {
    await lockBarcodes(tx, who.tenantId);
    await tx.$queryRaw`select id from products where id = ${id}::uuid for update`;
    const p = await tx.product.findFirst({ where: { id } });
    if (!p) throw new AppError("not_found", "Product not found.");
    if (!!p.archivedAt === archived) return this.saved(tx, who, id);
    if (!archived && p.parentId && (await tx.product.count({ where: { id: p.parentId, archivedAt: { not: null } } }))) throw new AppError("validation_failed", "Bring back the main product first.");
    if (!archived) {
      const back = await tx.product.findMany({ where: { OR: [{ id }, { parentId: id, archivedAt: { not: null } }] }, select: { barcode: true, packs: { select: { barcode: true } } } });
      await barcodesFree(tx, who.tenantId, back.flatMap((b) => [b.barcode ?? undefined, ...b.packs.map((x) => x.barcode ?? undefined)]));
    }
    if (!p.parentId) {
      if (archived) await bumpUsage(tx, who.tenantId, "limit.products", -1);
      else await this.countOne(tx, who);
    }
    await tx.product.updateMany({ where: { OR: [{ id }, { parentId: id }] }, data: { archivedAt: archived ? new Date() : null, version: { increment: 1 }, updatedAt: new Date() } });
    await auditAs(tx, who, archived ? "product.archive" : "product.restore", `product:${id}`);
    await this.told(tx, who, id);
    return this.saved(tx, who, id);
  }

  /** The shop's own software hears of it: for a product with sizes or colours, of each of them. */
  private async told(tx: Tx, who: Who, id: string): Promise<void> {
    if (!(await listeners(tx, "product.updated")).length) return;
    await happened(tx, who.tenantId, "product.updated", await tx.product.findMany({ where: { OR: [{ id }, { parentId: id }], kind: { not: "variant_parent" } }, select: { id: true } }));
  }

  private view(who: Who, p: Row): ProductView {
    return {
      id: p.id, kind: p.kind as ProductView["kind"], nameEn: p.nameEn, nameBn: p.nameBn ?? undefined, sku: p.sku, barcode: p.barcode ?? undefined,
      categoryId: p.categoryId, brandId: p.brandId, unitId: p.unitId, imageId: p.imageId, image: imageUrls(this.storage, p.image?.variants ?? null),
      trackStock: p.trackStock, tracking: p.tracking as ProductView["tracking"], vatRate: Number(p.vatRate), sdRate: Number(p.sdRate), priceIncludesVat: p.priceIncludesVat,
      cost: who.seesCost ? Number(p.cost) : null, price: Number(p.price), mrp: num(p.mrp), minPrice: num(p.minPrice),
      warrantyMonths: p.warrantyMonths ?? undefined, reorderLevel: num(p.reorderLevel), shelf: p.shelf ?? undefined,
      online: { published: p.onlinePublished, slug: p.onlineSlug, description: p.onlineDescription ?? undefined },
      attributes: (p.attributes as Record<string, string> | null) ?? undefined, options: (p.options as ProductView["options"] | null) ?? undefined, parentId: p.parentId,
      bundleItems: p.kind === "bundle" ? p.bundleItems.map((b) => ({ productId: b.productId, qty: Number(b.qty) })) : undefined,
      ...extrasView(this.storage, p),
      version: p.version, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(), archivedAt: p.archivedAt?.toISOString() ?? null,
    };
  }

  private async saved(tx: Tx, who: Who, id: string): Promise<ProductSaved> {
    const rows = await findMany(tx, { OR: [{ id }, { parentId: id }] });
    const p = rows.find((r) => r.id === id);
    if (!p) throw new AppError("not_found", "Product not found.");
    return { product: this.view(who, p), variants: rows.filter((r) => r.id !== id).map((r) => this.view(who, r)) };
  }

  /** The columns an input sets. What a kind can't have is dropped here, whatever was sent. */
  private fields(i: ProductInput) {
    const tracks = i.kind === "standard" || i.kind === "variant_parent";
    return {
      nameEn: i.nameEn, nameBn: i.nameBn ?? null, sku: i.sku, barcode: i.barcode ?? null, categoryId: i.categoryId, brandId: i.brandId, unitId: i.unitId, imageId: i.imageId,
      trackStock: i.kind === "service" ? false : i.kind === "bundle" ? true : i.trackStock, tracking: tracks && i.trackStock ? i.tracking : "none",
      vatRate: i.vatRate, sdRate: i.sdRate, priceIncludesVat: i.priceIncludesVat, cost: BigInt(i.cost), price: BigInt(i.price), mrp: big(i.mrp || undefined), minPrice: big(i.minPrice || undefined),
      warrantyMonths: i.warrantyMonths ?? null, reorderLevel: i.reorderLevel ?? null, shelf: i.shelf ?? null,
      onlinePublished: i.online.published, onlineDescription: i.online.description ?? null,
      options: i.kind === "variant_parent" ? ((i.options ?? []) as JsonInput) : undefined,
      searchText: searchText(i.nameEn, i.nameBn, i.sku, i.barcode),
    };
  }

  private async check(tx: Tx, who: Who, i: ProductInput, before?: { id: string; tracking: string; kind: string }): Promise<void> {
    const bad = (path: string, message: string) => new AppError("validation_failed", message, [{ path, message }]);
    const needs = (feature: Parameters<Who["has"]>[0], what: string) => {
      if (!who.has(feature)) throw new AppError("feature_locked", `Your plan doesn't include ${what}.`, { feature });
    };
    if (i.minPrice && i.minPrice > i.price) throw bad("minPrice", "Minimum price is above the selling price");
    if (!before && i.kind === "variant_parent") needs("catalog.variants", "variants");
    if (!before && i.kind === "bundle") needs("catalog.bundles", "bundles");
    const tracking = this.fields(i).tracking;
    if (tracking !== before?.tracking) {
      if (tracking === "serial") needs("pack.electronics", "serial numbers");
      if (tracking === "batch") needs("pack.pharmacy", "batches and expiry");
      if (before && (await tx.stockMovement.count({ where: { productId: before.id } }))) throw bad("tracking", "This product already has stock history, so how it's tracked can't change");
    }
    if (i.kind === "bundle") {
      const parts = i.bundleItems ?? [];
      const ids = parts.map((b) => b.productId);
      if (!parts.length) throw bad("bundleItems", "Add the products in this bundle");
      if (new Set(ids).size !== ids.length) throw bad("bundleItems", "A product is in this bundle twice");
      if ((await tx.product.count({ where: { id: { in: ids }, kind: { in: ["standard", "service"] } } })) !== ids.length) throw bad("bundleItems", "A bundle is made of single products");
    }
    if (!(await tx.unit.count({ where: { id: i.unitId } }))) throw bad("unitId", "Pick a unit");
    if (i.categoryId && !(await tx.category.count({ where: { id: i.categoryId } }))) throw bad("categoryId", "Category not found");
    if (i.brandId && !(await tx.brand.count({ where: { id: i.brandId } }))) throw bad("brandId", "Brand not found");
    if (i.imageId && !(await tx.storedFile.count({ where: { id: i.imageId, status: "ready" } }))) throw bad("imageId", "The photo isn't ready yet. Try again in a moment");
    await this.codesFree(tx, who, i.sku, i.barcode, before?.id);
  }

  private async codesFree(tx: Tx, who: Who, sku: string, barcode: string | undefined, exceptId?: string): Promise<void> {
    const other = { archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) };
    if (await tx.product.count({ where: { ...other, sku: { equals: sku.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } } })) throw new AppError("already_exists", `SKU ${sku} is already used.`, [{ path: "sku", message: "taken" }]);
    await barcodesFree(tx, who.tenantId, [barcode], exceptId);
  }

  /** The counter row stays locked until commit, so parallel creates can't slip past the limit together. */
  private async countOne(tx: Tx, who: Who): Promise<void> {
    const used = await bumpUsage(tx, who.tenantId, "limit.products", 1);
    const max = who.max("limit.products");
    if (max !== undefined && used > max) throw new AppError("limit_reached", `Your plan allows ${max} products.`, { limit: "limit.products", used: used - 1, max });
  }

  private async freeSlug(tx: Tx, from: string, exceptId?: string): Promise<string> {
    const base = slugify(from).slice(0, 100);
    const taken = new Set((await tx.product.findMany({ where: { onlineSlug: { startsWith: base }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { onlineSlug: true } })).map((p) => p.onlineSlug));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  }

  private async saveBundle(tx: Tx, who: Who, bundleId: string, i: ProductInput): Promise<void> {
    if (i.kind !== "bundle") return;
    await tx.bundleItem.deleteMany({ where: { bundleId } });
    await tx.bundleItem.createMany({ data: (i.bundleItems ?? []).map((b) => ({ tenantId: who.tenantId, bundleId, productId: b.productId, qty: b.qty })) });
  }

  private async savePrices(tx: Tx, who: Who, productId: string, i: ProductInput): Promise<void> {
    const entries = Object.entries(i.listPrices ?? {});
    if (!entries.length) return;
    if (!who.has("catalog.price_lists")) throw new AppError("feature_locked", "Your plan doesn't include price lists.", { feature: "catalog.price_lists" });
    const ids = entries.map(([id]) => id);
    if ((await tx.priceList.count({ where: { id: { in: ids } } })) !== ids.length) throw new AppError("not_found", "Price list not found.");
    await tx.priceListItem.deleteMany({ where: { productId, priceListId: { in: ids } } });
    await tx.priceListItem.createMany({ data: entries.flatMap(([priceListId, price]) => (price === null ? [] : [{ tenantId: who.tenantId, priceListId, productId, price: BigInt(price) }])) });
  }

  /** Adds option combinations as products of their own. Existing combinations are refused, not changed. */
  private async addVariants(tx: Tx, who: Who, parentId: string, i: ProductInput): Promise<void> {
    if (!i.variants.length) return;
    if (i.kind !== "variant_parent") throw new AppError("validation_failed", "Only a product with variants can have them.", [{ path: "variants", message: "wrong type" }]);
    const have = new Set((await tx.product.findMany({ where: { parentId }, select: { attributes: true } })).map((c) => attrKey(c.attributes)));
    const { options: _, ...shared } = this.fields(i);
    const m = await tx.product.findFirstOrThrow({ where: { id: parentId }, select: { genericName: true, strength: true, dosageForm: true, manufacturer: true, needsPrescription: true } });
    for (const v of i.variants) {
      const label = Object.values(v.attributes).join(" / ");
      if (have.has(attrKey(v.attributes))) throw new AppError("already_exists", `${label} already exists.`);
      have.add(attrKey(v.attributes));
      await this.codesFree(tx, who, v.sku, v.barcode);
      const id = newId();
      await tx.product.create({
        data: {
          id, tenantId: who.tenantId, kind: "standard", parentId, ...shared, attributes: v.attributes, sku: v.sku, barcode: v.barcode ?? null, price: BigInt(v.price), cost: BigInt(v.cost),
          minPrice: i.minPrice && i.minPrice <= v.price ? BigInt(i.minPrice) : null, onlineSlug: await this.freeSlug(tx, `${i.online.slug || i.nameEn}-${Object.values(v.attributes).join("-")}`),
          searchText: searchText(i.nameEn, i.nameBn, label, v.sku, v.barcode, ...medicineWords(m)), ...m,
        },
      });
      await inheritPacks(tx, who.tenantId, parentId, id);
      if (v.opening.length) await this.openingStock(tx, who, id, v.opening);
    }
  }

  private async openingStock(tx: Tx, who: Who, productId: string, opening: OpeningRow[]): Promise<void> {
    const rows = opening.filter((r) => r.qty > 0 || r.serials?.length);
    if (!rows.length) return;
    await assertBranches(tx, who, rows.map((r) => r.branchId));
    const book = await StockBook.open(tx, who, [productId], rows.map((r) => r.branchId));
    const p = book.product(productId);
    for (const r of rows) {
      const base = { productId, branchId: r.branchId, qty: r.qty, unitCost: Number(p.cost), reason: "opening" as const, refType: "opening" as const, refId: productId };
      if (p.tracking === "serial") {
        const ids = await book.addSerials(productId, r.branchId, r.serials ?? []);
        book.post({ ...base, qty: ids.length, serialIds: ids });
      } else if (p.tracking === "batch") {
        if (!r.batchNo || !r.expiryDate) throw new AppError("validation_failed", "Opening stock of a batch item needs a batch number and expiry.", [{ path: "opening", message: "batch required" }]);
        book.post({ ...base, batchId: await book.ensureBatch({ productId, branchId: r.branchId, batchNo: r.batchNo, expiryDate: r.expiryDate, mfgDate: r.mfgDate }) });
      } else book.post(base);
    }
    await book.close();
  }

  /** Two people saving the same SKU at the same moment both pass the check; the index stops the second. */
  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "Another product already uses this SKU, barcode or web address.");
      throw e;
    }
  }
}
