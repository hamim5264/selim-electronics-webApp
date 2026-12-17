import type { Medicine, PackInput, ProductInput, ProductView } from "@devengine/contracts/catalogue";
import { packsProblem } from "@devengine/core/packs";
import { searchText } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import type { FileStorage } from "../../storage/storage.js";
import { imageUrls } from "../files/files.service.js";
import type { Who } from "../tenancy/who.js";

// What a product can have besides its own fields: other units, more photos, a size chart and medicine details.

export const EXTRAS = { packs: { orderBy: { pos: "asc" as const } }, gallery: { orderBy: { pos: "asc" as const }, include: { file: { select: { variants: true } } } } };
type Pack = NonNullable<Awaited<ReturnType<Tx["productUnit"]["findFirst"]>>>;
type MedicineRow = { genericName: string | null; strength: string | null; dosageForm: string | null; manufacturer: string | null; needsPrescription: boolean };
type Extra = MedicineRow & { sizeChartId: string | null; packs: Pack[]; gallery: { fileId: string; file: { variants: unknown } }[] };

const packView = (p: Pack) => ({ unitId: p.unitId, factor: Number(p.factor), price: p.price === null ? undefined : Number(p.price), barcode: p.barcode ?? undefined, buyDefault: p.buyDefault });
export const extrasView = (storage: FileStorage, p: Extra): Pick<ProductView, "packs" | "gallery" | "sizeChartId" | "medicine"> => ({
  packs: p.packs.length ? p.packs.map(packView) : undefined,
  gallery: p.gallery.length ? p.gallery.map((g) => ({ id: g.fileId, image: imageUrls(storage, g.file.variants as Parameters<typeof imageUrls>[1]) })) : undefined,
  sizeChartId: p.sizeChartId, medicine: medicineView(p),
});
export const medicineView = (p: MedicineRow): ProductView["medicine"] =>
  p.genericName || p.strength || p.dosageForm || p.manufacturer || p.needsPrescription
    ? { generic: p.genericName ?? undefined, strength: p.strength ?? undefined, form: p.dosageForm ?? undefined, manufacturer: p.manufacturer ?? undefined, prescription: p.needsPrescription } : undefined;
export const medicineFields = (m: Medicine): MedicineRow => ({ genericName: m.generic ?? null, strength: m.strength ?? null, dosageForm: m.form ?? null, manufacturer: m.manufacturer ?? null, needsPrescription: m.prescription });
/** A medicine is found by what is in it and who makes it, too. */
export const medicineWords = (m: Partial<MedicineRow> | null | undefined) => [m?.genericName, m?.strength, m?.manufacturer];

const locked = (feature: Parameters<Who["has"]>[0], what: string) => new AppError("feature_locked", `Your plan doesn't include ${what}.`, { feature });
const bad = (path: string, message: string) => new AppError("validation_failed", message, [{ path, message }]);
const samePacks = (a: PackInput[], b: Pack[]) =>
  a.length === b.length && a.every((x, i) => { const y = packView(b[i]); return x.unitId === y.unitId && x.factor === y.factor && x.price === y.price && x.barcode === y.barcode && x.buyDefault === y.buyDefault; });

/** Barcodes of one shop are given out one save at a time. Taken first, before any row: two saves can't wait for each other. */
export async function lockBarcodes(tx: Tx, tenantId: string): Promise<void> {
  await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`barcodes:${tenantId}`}, 0))::text`;
}
/** Barcodes of products and of their cartons are one list. The lock makes two people who save the same one wait for each other. */
export async function barcodesFree(tx: Tx, tenantId: string, codes: (string | undefined)[], exceptId?: string): Promise<void> {
  const list = codes.filter((c): c is string => !!c);
  if (!list.length) return;
  await lockBarcodes(tx, tenantId);
  const other = exceptId ? { id: { not: exceptId } } : {};
  const taken = (await tx.product.findFirst({ where: { ...other, archivedAt: null, barcode: { in: list } }, select: { barcode: true } })) ?? (await tx.productUnit.findFirst({ where: { barcode: { in: list }, product: { ...other, archivedAt: null } }, select: { barcode: true } }));
  if (taken) throw new AppError("already_exists", `Barcode ${taken.barcode} is already used.`, [{ path: "barcode", message: "taken" }]);
}

/** Checks and saves what the input brings; what it leaves out stays. `before`: null for a new product. */
export async function saveExtras(tx: Tx, who: Who, id: string, i: ProductInput): Promise<void> {
  const tenantId = who.tenantId, canPack = i.kind === "standard" || i.kind === "variant_parent";
  const had = await tx.productUnit.findMany({ where: { productId: id }, orderBy: { pos: "asc" } });
  const packs = canPack ? i.packs : [];
  const now = packs ?? had.map(packView);
  if (now.length) {
    const unit = await tx.unit.findFirstOrThrow({ where: { id: i.unitId } });
    const wrong = packsProblem(now, { unitId: i.unitId, decimals: unit.decimals });
    if (wrong) throw bad("packs", wrong);
  }
  if (packs && !samePacks(packs, had)) {
    if (packs.length && !who.has("catalog.units")) throw locked("catalog.units", "other units");
    if ((await tx.unit.count({ where: { id: { in: packs.map((p) => p.unitId) } } })) !== packs.length) throw bad("packs", "Pick a unit");
    const codes = packs.map((p) => p.barcode);
    if (i.barcode && codes.includes(i.barcode)) throw bad("packs", "The other unit needs a barcode of its own");
    await barcodesFree(tx, tenantId, codes, id);
    await writePacks(tx, tenantId, id, packs);
    if (i.kind === "variant_parent") {
      // Every size and colour gets the same units and prices; the barcodes are each one's own.
      for (const c of await tx.product.findMany({ where: { parentId: id }, select: { id: true, packs: true } })) {
        await writePacks(tx, tenantId, c.id, packs.map((p) => ({ ...p, barcode: c.packs.find((x) => x.unitId === p.unitId)?.barcode ?? undefined })));
      }
    }
  }

  if (i.gallery) {
    const ids = [...new Set(i.gallery)].filter((x) => x !== i.imageId);
    const old = (await tx.productImage.findMany({ where: { productId: id }, orderBy: { pos: "asc" } })).map((g) => g.fileId);
    if (ids.join() !== old.join()) {
      if (ids.some((x) => !old.includes(x)) && !who.has("catalog.gallery")) throw locked("catalog.gallery", "more photos of a product");
      if (ids.length && !i.imageId) throw bad("gallery", "Pick a cover photo first");
      if ((await tx.storedFile.count({ where: { id: { in: ids }, status: "ready", kind: "product_image" } })) !== ids.length) throw bad("gallery", "A photo isn't ready yet. Try again in a moment");
      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.productImage.createMany({ data: ids.map((fileId, pos) => ({ tenantId, productId: id, fileId, pos })) });
    }
  }

  const p = await tx.product.findFirstOrThrow({ where: { id } });
  if (i.sizeChartId !== undefined && i.sizeChartId !== p.sizeChartId) {
    if (i.sizeChartId && !who.has("pack.fashion")) throw locked("pack.fashion", "size charts");
    if (i.sizeChartId && !(await tx.sizeChart.count({ where: { id: i.sizeChartId } }))) throw bad("sizeChartId", "Size chart not found");
    await tx.product.update({ where: { id }, data: { sizeChartId: i.sizeChartId, updatedAt: new Date() } });
  }
  let medicine: MedicineRow = p;
  if (i.medicine) {
    const next = medicineFields(i.medicine), same = (Object.keys(next) as (keyof MedicineRow)[]).every((k) => next[k] === p[k]);
    if (!same) {
      if (medicineView({ ...next }) && !who.has("pack.pharmacy")) throw locked("pack.pharmacy", "medicine details");
      medicine = next;
      await tx.product.update({ where: { id }, data: { ...next, updatedAt: new Date() } });
    }
  }
  // `fields()` of the product wrote the search text without the medicine's words.
  if (medicineView(medicine)) await tx.product.update({ where: { id }, data: { searchText: searchText(i.nameEn, i.nameBn, i.sku, i.barcode, ...medicineWords(medicine)) } });
  if (i.kind === "variant_parent") {
    const next = { genericName: medicine.genericName, strength: medicine.strength, dosageForm: medicine.dosageForm, manufacturer: medicine.manufacturer, needsPrescription: medicine.needsPrescription };
    const changed = medicine !== p;
    for (const c of await tx.product.findMany({ where: { parentId: id }, select: { id: true, nameEn: true, nameBn: true, attributes: true, sku: true, barcode: true } })) {
      const words = searchText(c.nameEn, c.nameBn, Object.values((c.attributes ?? {}) as Record<string, string>).join(" / "), c.sku, c.barcode, ...medicineWords(next));
      await tx.product.update({ where: { id: c.id }, data: { ...(changed ? { ...next, searchText: words } : {}), updatedAt: new Date() } });
    }
  }
}

async function writePacks(tx: Tx, tenantId: string, productId: string, packs: PackInput[]): Promise<void> {
  await tx.productUnit.deleteMany({ where: { productId } });
  await tx.productUnit.createMany({ data: packs.map((p, pos) => ({ tenantId, productId, pos, unitId: p.unitId, factor: p.factor, price: p.price === undefined ? null : BigInt(p.price), barcode: p.barcode ?? null, buyDefault: p.buyDefault })) });
}

/** New variants start with the units of the main product, without its barcodes, and its medicine details. */
export async function inheritPacks(tx: Tx, tenantId: string, parentId: string, childId: string): Promise<void> {
  const packs = await tx.productUnit.findMany({ where: { productId: parentId }, orderBy: { pos: "asc" } });
  if (packs.length) await writePacks(tx, tenantId, childId, packs.map((p) => ({ ...packView(p), barcode: undefined })));
}
