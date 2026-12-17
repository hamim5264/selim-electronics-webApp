import { z } from "zod";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";

/** Products, their lists (categories, brands, units, price lists) and the CSV import (H2). */

const Price = Paisa.min(0).max(100_000_000_000);
const Qty = Quantity.min(0).max(10_000_000);
const Name = z.string().trim().min(1).max(160);
/** "" from a form means "not set". */
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const Rate = z.number().min(0).max(100);

// ── lists ──────────────────────────────────────────────────────────────────────────────
export const CategoryInput = z.object({
  nameEn: Name, nameBn: z.string().trim().max(160).default(""), parentId: Id.nullable().default(null),
  icon: z.string().max(40).default("tag"), sort: z.number().int().min(0).max(1_000_000).default(0),
  /** left out: as it was */ sizeChartId: Id.nullable().optional(),
});
export type CategoryInput = z.infer<typeof CategoryInput>;
export const CategoryView = z.object({ id: z.string(), nameEn: z.string(), nameBn: z.string(), parentId: z.string().nullable(), icon: z.string(), sort: z.number(), sizeChartId: z.string().nullable(), archivedAt: z.string().nullable() });
export type CategoryView = z.infer<typeof CategoryView>;

export const BrandInput = z.object({ name: Name });
export type BrandInput = z.infer<typeof BrandInput>;
export const BrandView = z.object({ id: z.string(), name: z.string(), archivedAt: z.string().nullable() });
export type BrandView = z.infer<typeof BrandView>;

const Decimals = z.union([z.literal(0), z.literal(3)]);
export const UnitInput = z.object({
  name: z.string().trim().min(1).max(40), nameBn: z.string().trim().max(40).default(""), base: z.boolean().default(false), decimals: Decimals,
  conversions: z.array(z.object({ unitId: Id, factor: z.number().positive().max(1_000_000) })).max(20).default([]),
});
export type UnitInput = z.infer<typeof UnitInput>;
export const UnitView = z.object({ id: z.string(), name: z.string(), nameBn: z.string(), base: z.boolean(), decimals: Decimals, conversions: z.array(z.object({ unitId: z.string(), factor: z.number() })) });
export type UnitView = z.infer<typeof UnitView>;

export const PRICE_LIST_KINDS = ["wholesale", "dealer", "custom", "online"] as const;
/** `prices`: product id → price in paisa. A product that isn't in it sells at its normal price. */
export const PriceListInput = z.object({
  name: Name, nameBn: z.string().trim().max(160).default(""), kind: z.enum(PRICE_LIST_KINDS), minQty: Qty.optional(),
  prices: z.record(Id, Price),
});
export type PriceListInput = z.infer<typeof PriceListInput>;
export const PriceListView = z.object({ id: z.string(), name: z.string(), nameBn: z.string(), kind: z.enum(PRICE_LIST_KINDS), minQty: z.number().optional(), prices: z.record(z.string(), z.number()) });
export type PriceListView = z.infer<typeof PriceListView>;

// ── size charts ────────────────────────────────────────────────────────────────────────
const Cell = z.string().trim().max(40);
export const SizeChartInput = z.object({
  name: Name, nameBn: z.string().trim().max(160).default(""), unit: z.enum(["cm", "inch"]),
  /** the headings, "Size" first */ columns: z.array(Cell.min(1)).min(2).max(12), rows: z.array(z.array(Cell)).min(1).max(40),
  note: optText(500), noteBn: optText(500),
}).refine((c) => c.rows.every((r) => r.length === c.columns.length), { path: ["rows"], message: "Every row needs a cell for each column" });
export type SizeChartInput = z.infer<typeof SizeChartInput>;
export const SizeChartView = z.object({ id: z.string(), name: z.string(), nameBn: z.string(), unit: z.enum(["cm", "inch"]), columns: z.array(z.string()), rows: z.array(z.array(z.string())), note: z.string().optional(), noteBn: z.string().optional() });
export type SizeChartView = z.infer<typeof SizeChartView>;

export const CatalogueSetup = z.object({ categories: z.array(CategoryView), brands: z.array(BrandView), units: z.array(UnitView), priceLists: z.array(PriceListView), sizeCharts: z.array(SizeChartView) });
export type CatalogueSetup = z.infer<typeof CatalogueSetup>;
export const ArchiveInput = z.object({ archived: z.boolean() });
export type ArchiveInput = z.infer<typeof ArchiveInput>;

// ── products ───────────────────────────────────────────────────────────────────────────
export const PRODUCT_KINDS = ["standard", "variant_parent", "service", "bundle"] as const;
export const TRACKING = ["none", "serial", "batch"] as const;

const Attributes = z.record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(60)).refine((a) => Object.keys(a).length > 0 && Object.keys(a).length <= 4, "1 to 4 options");
const serials = z.array(z.string().trim().min(1).max(80)).max(1000);

export const OpeningRow = z.object({ branchId: Id, qty: Qty, serials: serials.optional(), batchNo: optText(60), expiryDate: DhakaDate.optional(), mfgDate: DhakaDate.optional() });
export type OpeningRow = z.infer<typeof OpeningRow>;
export const VariantRow = z.object({ attributes: Attributes, sku: z.string().trim().min(1).max(60), barcode: optText(60), price: Price, cost: Price, opening: z.array(OpeningRow).max(50).default([]) });
export type VariantRow = z.infer<typeof VariantRow>;

/** Another unit the product is bought or sold in: 1 carton = `factor` of its own unit. No price = factor × the product's. */
export const PackInput = z.object({ unitId: Id, factor: z.number().positive().max(1_000_000), price: Price.optional(), barcode: optText(60), buyDefault: z.boolean().default(false) });
export type PackInput = z.infer<typeof PackInput>;
export const PackView = z.object({ unitId: z.string(), factor: z.number(), price: z.number().optional(), barcode: z.string().optional(), buyDefault: z.boolean() });
/** Cover and more: 8 photos in all. */
export const MAX_PHOTOS = 8;
export const Medicine = z.object({ generic: optText(160), strength: optText(60), form: optText(60), manufacturer: optText(160), prescription: z.boolean().default(false) });
export type Medicine = z.infer<typeof Medicine>;

export const ProductInput = z.object({
  kind: z.enum(PRODUCT_KINDS),
  nameEn: Name, nameBn: optText(160),
  sku: z.string().trim().min(1).max(60), barcode: optText(60),
  categoryId: Id.nullable().default(null), brandId: Id.nullable().default(null), unitId: Id,
  imageId: Id.nullable().default(null),
  trackStock: z.boolean(), tracking: z.enum(TRACKING),
  vatRate: Rate, sdRate: Rate, priceIncludesVat: z.boolean(),
  cost: Price, price: Price, mrp: Price.optional(), minPrice: Price.optional(),
  warrantyMonths: z.number().int().min(0).max(600).optional(), reorderLevel: Qty.optional(), shelf: optText(60),
  online: z.object({ published: z.boolean(), slug: z.string().trim().max(120), description: z.string().trim().max(5000).optional() }),
  options: z.array(z.object({ name: z.string().trim().min(1).max(40), values: z.array(z.string().trim().min(1).max(60)).min(1).max(60) })).max(4).optional(),
  bundleItems: z.array(z.object({ productId: Id, qty: Qty.positive() })).max(50).optional(),
  /** new products only: stock already on the shelf */
  opening: z.array(OpeningRow).max(50).default([]),
  /** variant products: combinations to add */
  variants: z.array(VariantRow).max(300).default([]),
  /** price list id → price, or null to use the normal price */
  listPrices: z.record(Id, Price.nullable()).optional(),
  // Left out: as it was.
  packs: z.array(PackInput).max(10).optional(),
  /** photos after the cover, in order */ gallery: z.array(Id).max(MAX_PHOTOS - 1).optional(),
  sizeChartId: Id.nullable().optional(),
  medicine: Medicine.optional(),
});
export type ProductInput = z.infer<typeof ProductInput>;

export const ImageUrls = z.object({ sm: z.string(), md: z.string(), lg: z.string() });
export type ImageUrls = z.infer<typeof ImageUrls>;
export const ProductView = z.object({
  id: z.string(), kind: z.enum(PRODUCT_KINDS), nameEn: z.string(), nameBn: z.string().optional(), sku: z.string(), barcode: z.string().optional(),
  categoryId: z.string().nullable(), brandId: z.string().nullable(), unitId: z.string(),
  imageId: z.string().nullable(), image: ImageUrls.nullable(),
  trackStock: z.boolean(), tracking: z.enum(TRACKING),
  vatRate: z.number(), sdRate: z.number(), priceIncludesVat: z.boolean(),
  /** null for people whose role doesn't show costs */
  cost: z.number().nullable(), price: z.number(), mrp: z.number().optional(), minPrice: z.number().optional(),
  warrantyMonths: z.number().optional(), reorderLevel: z.number().optional(), shelf: z.string().optional(),
  online: z.object({ published: z.boolean(), slug: z.string(), description: z.string().optional() }),
  attributes: z.record(z.string(), z.string()).optional(),
  options: z.array(z.object({ name: z.string(), values: z.array(z.string()) })).optional(),
  parentId: z.string().nullable(),
  bundleItems: z.array(z.object({ productId: z.string(), qty: z.number() })).optional(),
  packs: z.array(PackView).optional(), gallery: z.array(z.object({ id: z.string(), image: ImageUrls.nullable() })).optional(), sizeChartId: z.string().nullable(),
  medicine: z.object({ generic: z.string().optional(), strength: z.string().optional(), form: z.string().optional(), manufacturer: z.string().optional(), prescription: z.boolean() }).optional(),
  version: z.number(), createdAt: z.string(), updatedAt: z.string(), archivedAt: z.string().nullable(),
});
export type ProductView = z.infer<typeof ProductView>;

export const ProductQuery = CursorQuery.extend({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  q: z.string().trim().max(100).optional(),
  categoryId: Id.optional(), brandId: Id.optional(),
  archived: z.enum(["no", "yes", "all"]).default("no"),
  /** leave out variant children, as the products screen lists them */
  topLevel: z.stringbool().default(false),
});
export type ProductQuery = z.infer<typeof ProductQuery>;
export const ProductPage = cursorPage(ProductView);
export type ProductPage = z.infer<typeof ProductPage>;

/** A save returns everything it changed: the product, its variants and the lists its prices are in. */
export const ProductSaved = z.object({ product: ProductView, variants: z.array(ProductView) });
export type ProductSaved = z.infer<typeof ProductSaved>;

// ── CSV import ─────────────────────────────────────────────────────────────────────────
/** Money in paisa, like everywhere else. Values are loose here: a bad row is reported by line instead of refusing the file. */
export const ImportRow = z.object({
  /** line in the file, for the error report */
  line: z.number().int().min(1),
  nameEn: z.string().max(400), nameBn: z.string().max(400).optional(), sku: z.string().max(200).optional(), barcode: z.string().max(200).optional(),
  category: z.string().max(400).optional(), brand: z.string().max(400).optional(), unit: z.string().max(100).optional(),
  price: z.number(), cost: z.number().optional(), mrp: z.number().optional(), vatRate: z.number().optional(), reorderLevel: z.number().optional(), qty: z.number().optional(),
  /** another unit: its name, how many it holds, its price and barcode */ packUnit: z.string().max(100).optional(), packQty: z.number().optional(), packPrice: z.number().optional(), packBarcode: z.string().max(200).optional(),
  generic: z.string().max(400).optional(), strength: z.string().max(200).optional(), form: z.string().max(200).optional(), manufacturer: z.string().max(400).optional(), prescription: z.boolean().optional(),
});
export type ImportRow = z.infer<typeof ImportRow>;
export const MAX_IMPORT_ROWS = 5000;
export const ImportInput = z.object({ fileName: z.string().max(200).default(""), branchId: Id, priceIncludesVat: z.boolean(), rows: z.array(ImportRow).min(1).max(MAX_IMPORT_ROWS) });
export type ImportInput = z.infer<typeof ImportInput>;
export const ImportView = z.object({
  id: z.string(), fileName: z.string(), status: z.enum(["queued", "running", "done", "failed"]),
  total: z.number(), processed: z.number(), created: z.number(),
  /** the first 500; `processed - created` is how many rows failed */
  errors: z.array(z.object({ line: z.number(), message: z.string() })),
  createdAt: z.string(), finishedAt: z.string().nullable(),
});
export type ImportView = z.infer<typeof ImportView>;
