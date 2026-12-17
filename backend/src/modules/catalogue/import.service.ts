import { Inject, Injectable } from "@nestjs/common";
import { ProductInput, type ImportInput, type ImportRow, type ImportView } from "@devengine/contracts/catalogue";
import { slugify } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { assertBranches, auditAs, jobWho, type Who } from "../tenancy/who.js";
import { ProductsService } from "./products.service.js";

type Job = NonNullable<Awaited<ReturnType<Tx["importJob"]["findFirst"]>>>;
/** The report lists this many wrong rows; `processed - created` is always the full count. */
const MAX_ERRORS = 500;
type RowError = { line: number; message: string };
export const norm = (s: string) => s.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

const view = (j: Job): ImportView => ({
  id: j.id, fileName: j.fileName, status: j.status as ImportView["status"], total: j.total, processed: j.processed, created: j.created,
  errors: j.errors as RowError[], createdAt: j.createdAt.toISOString(), finishedAt: j.finishedAt?.toISOString() ?? null,
});

/**
 * CSV import. The request stores the rows; the job creates one product per row, each in its own
 * transaction together with the progress counter. A bad row is reported and skipped, and a job
 * that was interrupted continues at the next row without creating anything twice.
 */
@Injectable()
export class ImportService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
  ) {}

  async start(who: Who, input: ImportInput): Promise<ImportView> {
    const job = await this.db.run(async (tx) => {
      await assertBranches(tx, who, [input.branchId]);
      if (await tx.importJob.count({ where: { status: { in: ["queued", "running"] }, updatedAt: { gt: new Date(Date.now() - 10 * 60_000) } } })) {
        throw new AppError("version_conflict", "Another import is still running. Wait until it's finished.");
      }
      const row = await tx.importJob.create({
        data: {
          id: newId(), tenantId: who.tenantId, fileName: input.fileName, branchId: input.branchId, priceIncludesVat: input.priceIncludesVat, rows: input.rows, total: input.rows.length,
          createdBy: who.userId, createdByName: who.name,
        },
      });
      await auditAs(tx, who, "product.import", `import:${row.id}`, { rows: input.rows.length });
      return row;
    });
    try {
      await this.queue.add("products.import", { tenantId: who.tenantId, id: job.id });
    } catch (e) {
      await this.fail(who.tenantId, job.id);
      throw e;
    }
    return view(job);
  }

  get(id: string): Promise<ImportView> {
    return this.db.run(async (tx) => {
      const j = await tx.importJob.findFirst({ where: { id } });
      if (!j) throw new AppError("not_found", "Import not found.");
      return view(j);
    });
  }

  /** Job. Plan limits are read again here: they may have changed since the request. */
  async run(tenantId: string, id: string): Promise<void> {
    const job = await this.db.runAs(tenantId, async (tx) => {
      const j = await tx.importJob.findFirst({ where: { id, status: { in: ["queued", "running"] } } });
      return j ? tx.importJob.update({ where: { id }, data: { status: "running" } }) : null;
    });
    if (!job) return;
    const who = jobWho(await this.entitlements.load(tenantId), { userId: job.createdBy, name: job.createdByName });
    const rows = job.rows as ImportRow[];
    const errors = job.errors as RowError[];
    let saved = errors.length;
    // Errors are written with the next good row or every 100 rows, not one by one.
    const progress = (i: number) => ({ processed: i + 1, ...(errors.length > saved ? { errors: errors.slice(0, MAX_ERRORS) } : {}) });
    for (let i = job.processed; i < rows.length; i++) {
      const row = rows[i];
      try {
        await this.db.runAs(tenantId, async (tx) => {
          await this.createRow(tx, who, job, row);
          await tx.importJob.update({ where: { id }, data: { ...progress(i), created: { increment: 1 } } });
        });
        saved = errors.length;
      } catch (e) {
        const message = rowMessage(e);
        if (!message) throw e; // the database or the server failed, not the row: the job is retried from here
        errors.push({ line: row.line, message });
        if (i % 100 !== 99 && i !== rows.length - 1) continue;
        await this.db.runAs(tenantId, (tx) => tx.importJob.update({ where: { id }, data: progress(i) }));
        saved = errors.length;
      }
    }
    await this.db.runAs(tenantId, (tx) => tx.importJob.update({ where: { id }, data: { status: "done", finishedAt: new Date(), rows: [] } }));
  }

  /** After the last retry: the person sees that it stopped and how far it got. */
  async fail(tenantId: string, id: string): Promise<void> {
    await this.db.runAs(tenantId, (tx) => tx.importJob.updateMany({ where: { id, status: { in: ["queued", "running"] } }, data: { status: "failed", finishedAt: new Date(), rows: [] } }));
  }

  private async createRow(tx: Tx, who: Who, job: Job, r: ImportRow): Promise<void> {
    const units = await tx.unit.findMany({ orderBy: [{ base: "desc" }, { createdAt: "asc" }] });
    const unit = r.unit?.trim() ? units.find((u) => norm(u.name) === norm(r.unit!) || norm(u.nameBn) === norm(r.unit!)) : units[0];
    if (!unit) throw new AppError("validation_failed", `Unknown unit "${r.unit}".`);
    if (!r.sku?.trim()) throw new AppError("validation_failed", "SKU is missing.");
    const packName = r.packUnit?.trim().slice(0, 40), pack = packName ? (units.find((u) => norm(u.name) === norm(packName) || norm(u.nameBn) === norm(packName)) ?? (await this.unit(tx, who, packName))) : undefined;
    if (pack && !r.packQty) throw new AppError("validation_failed", `Say how many are in one "${packName}".`);
    const medicine = r.generic || r.strength || r.form || r.manufacturer || r.prescription ? { generic: r.generic, strength: r.strength, form: r.form, manufacturer: r.manufacturer, prescription: !!r.prescription } : undefined;
    // The same schema as the product form: an import can't put in what the form wouldn't accept.
    const input = ProductInput.parse({
      kind: "standard", nameEn: r.nameEn, nameBn: r.nameBn, sku: r.sku, barcode: r.barcode, unitId: unit.id,
      categoryId: await this.category(tx, who, r.category), brandId: await this.brand(tx, who, r.brand),
      trackStock: true, tracking: "none", vatRate: r.vatRate ?? 0, sdRate: 0, priceIncludesVat: job.priceIncludesVat,
      price: r.price, cost: r.cost ?? 0, mrp: r.mrp, reorderLevel: r.reorderLevel, online: { published: false, slug: slugify(r.nameEn).slice(0, 100) },
      opening: r.qty ? [{ branchId: job.branchId, qty: r.qty }] : [],
      packs: pack ? [{ unitId: pack.id, factor: r.packQty, price: r.packPrice, barcode: r.packBarcode }] : undefined, medicine,
    });
    await this.products.createIn(tx, who, input);
  }

  /** A carton the shop doesn't have yet. Only for other units: a typo in the product's own unit is an error. */
  private async unit(tx: Tx, who: Who, name: string) {
    if (!who.has("catalog.units")) throw new AppError("feature_locked", "Your plan doesn't include other units.", { feature: "catalog.units" });
    return tx.unit.create({ data: { id: newId(), tenantId: who.tenantId, name, nameBn: name, decimals: 0 } });
  }

  async category(tx: Tx, who: Who, name?: string): Promise<string | null> {
    const n = name?.trim().slice(0, 160);
    if (!n) return null;
    const all = await tx.category.findMany({ select: { id: true, nameEn: true, nameBn: true } });
    const hit = all.find((c) => norm(c.nameEn) === norm(n) || norm(c.nameBn) === norm(n));
    return hit?.id ?? (await tx.category.create({ data: { id: newId(), tenantId: who.tenantId, nameEn: n, nameBn: n, sort: (all.length + 1) * 10 } })).id;
  }

  async brand(tx: Tx, who: Who, name?: string): Promise<string | null> {
    const n = name?.trim().slice(0, 160);
    if (!n) return null;
    const hit = (await tx.brand.findMany({ select: { id: true, name: true } })).find((b) => norm(b.name) === norm(n));
    return hit?.id ?? (await tx.brand.create({ data: { id: newId(), tenantId: who.tenantId, name: n } })).id;
  }
}

/** The message for a row that is wrong, or null when the failure isn't the row's fault. */
function rowMessage(e: unknown): string | null {
  if (e instanceof AppError) return e.message;
  if (isUniqueClash(e)) return "This SKU or barcode is already used.";
  const issues = (e as { issues?: { path: PropertyKey[]; message: string }[] }).issues;
  return Array.isArray(issues) ? issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : null;
}
