import { Inject, Injectable } from "@nestjs/common";
import type { ExportInput, ExportView } from "@devengine/contracts/reports";
import { reportInfo } from "@devengine/core/reports/catalogue";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { FileStorage } from "../../storage/storage.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { toCsv, type Lang } from "./file-csv.js";
import { PDF_ROWS, dmy, toPdf } from "./file-pdf.js";
import { toXlsx } from "./file-xlsx.js";
import { XLSX_MIME } from "../../common/xlsx.js";
import { ReportsService, rangeOf, seesOf, type Sees } from "./reports.service.js";

const KEEP_MS = 24 * 3_600_000;
const MIME: Record<string, string> = { csv: "text/csv; charset=utf-8", pdf: "application/pdf", xlsx: XLSX_MIME };
/** What the person asked for and may see, fixed when they ask: the worker has no role of its own. */
type Params = { from: string; to: string; branches: string[] | null; picked: boolean; lang: Lang; sees: Sees };
type Row = NonNullable<Awaited<ReturnType<Tx["exportJob"]["findFirst"]>>>;
const view = (r: Row): ExportView => ({ id: r.id, status: r.status as ExportView["status"], fileName: r.fileName, createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), ...(r.error ? { error: r.error } : {}) });

/** Reports as files. The worker makes them; only the person who asked can fetch theirs, for a day. */
@Injectable()
export class ExportsService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ReportsService) private readonly reports: ReportsService,
    @Inject(FileStorage) private readonly files: FileStorage,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(RateLimiter) private readonly limits: RateLimiter,
  ) {}

  async ask(who: Who, i: ExportInput): Promise<ExportView> {
    if (who.kind === "support") throw new AppError("forbidden", "Support can't take a shop's data out.", { reason: "support_not_allowed" });
    const info = this.reports.allowed(who, i.report), branches = this.reports.branches(who, i.branchId);
    await this.limits.hit(`export:${who.tenantId}:${who.userId}`, 60, 3600, "That's a lot of exports. Try again in an hour.");
    const params: Params = { from: i.from, to: i.to, branches, picked: !!i.branchId, lang: i.lang, sees: seesOf(who) }, id = newId();
    const row = await this.db.run(async (tx) => {
      await auditAs(tx, who, "report.export", `report:${info.key}`, { from: i.from, to: i.to, format: i.format });
      return tx.exportJob.create({
        data: { id, tenantId: who.tenantId, report: info.key, format: i.format, params: params as unknown as JsonInput, fileName: `${info.key}_${info.ranged ? `${i.from}_${i.to}` : new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10)}.${i.format}`, byId: who.userId, expiresAt: new Date(Date.now() + KEEP_MS) },
      });
    });
    try {
      await this.queue.add("export.build", { tenantId: who.tenantId, id });
    } catch (e) {
      await this.db.run((tx) => tx.exportJob.deleteMany({ where: { id } }));
      throw e;
    }
    return view(row);
  }

  private async mine(who: Who, id: string): Promise<Row> {
    const row = await this.db.run((tx) => tx.exportJob.findFirst({ where: { id, byId: who.userId, expiresAt: { gt: new Date() } } }));
    if (!row) throw new AppError("not_found", "This file is gone. Export it again.");
    return row;
  }
  one = async (who: Who, id: string): Promise<ExportView> => view(await this.mine(who, id));
  async file(who: Who, id: string): Promise<{ name: string; mime: string; bytes: Buffer }> {
    const row = await this.mine(who, id), bytes = row.fileKey && (await this.files.get(row.fileKey));
    if (!bytes) throw new AppError("not_found", "This file isn't ready.");
    return { name: row.fileName, mime: MIME[row.format] ?? "application/octet-stream", bytes };
  }

  // ── in the worker ──────────────────────────────────────────────────────────────────
  async run(tenantId: string, id: string): Promise<void> {
    const row = await this.db.runAs(tenantId, async (tx) => {
      const { count } = await tx.exportJob.updateMany({ where: { id, status: { in: ["queued", "running"] } }, data: { status: "running" } });
      return count ? tx.exportJob.findFirst({ where: { id } }) : null;
    });
    const info = row && reportInfo(row.report);
    if (!row || !info) return;
    const p = row.params as unknown as Params, range = rangeOf(p, row.createdAt);
    const { out, head } = await this.db.runAs(tenantId, async (tx) => {
      const { business: { value: b }, tax: { value: t } } = await readSettings(tx, tenantId);
      const names = p.picked && p.branches ? (await tx.branch.findMany({ where: { id: { in: p.branches } } })).map((x) => (p.lang === "bn" && x.nameBn) || x.nameEn).join(", ") : p.lang === "bn" ? "সব শাখা" : "All branches";
      const out = await this.reports.build(tx, info.key, { ...range, branches: p.branches, picked: p.picked, limit: null }, p.sees), bn = p.lang === "bn" || !!out.form;
      const legal = out.form ? b.business.legalName : "";
      return { out, head: {
        shop: legal || (bn && b.nameBn) || b.nameEn, address: [b.address.area, b.address.upazila, b.address.district].filter(Boolean).join(", "), bin: t.vat.status === "none" ? "" : (t.vat.bin ?? ""), title: bn ? info.bn : info.en,
        subtitle: `${info.ranged ? `${dmy(p.from)} – ${dmy(p.to)}` : bn ? "এখন পর্যন্ত" : "As of now"} · ${names}`,
      } };
    }, { timeout: 300_000 });
    if (row.format === "pdf" && out.rows.length > PDF_ROWS) return this.end(tenantId, id, { status: "failed", error: `This report has ${out.rows.length.toLocaleString("en-US")} lines. A PDF holds up to ${PDF_ROWS.toLocaleString("en-US")}: choose a shorter time, or Excel.` });
    const key = `${tenantId}/private/exports/${id}.${row.format}`;
    const lang = out.form ? "bn" : p.lang;
    await this.files.put(key, row.format === "csv" ? toCsv(out, lang) : row.format === "xlsx" ? await toXlsx(out, head, lang) : await toPdf(out, head, p.lang), MIME[row.format] ?? "application/octet-stream");
    await this.end(tenantId, id, { status: "done", fileKey: key });
  }
  fail = (tenantId: string, id: string) => this.end(tenantId, id, { status: "failed", error: "The file couldn't be made. Try again." });
  private async end(tenantId: string, id: string, data: { status: string; error?: string; fileKey?: string }): Promise<void> {
    await this.db.runAs(tenantId, (tx) => tx.exportJob.updateMany({ where: { id }, data: { ...data, doneAt: new Date() } }));
  }

  /** exports.sweep: files a day old. The file goes first, so a row always leads to what is left. */
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    const old = await this.db.runAs(tenantId, (tx) => tx.exportJob.findMany({ where: { expiresAt: { lt: now } }, select: { id: true, format: true }, take: 1000 }));
    for (const r of old) await this.files.remove(`${tenantId}/private/exports/${r.id}.${r.format}`);
    if (old.length) await this.db.runAs(tenantId, (tx) => tx.exportJob.deleteMany({ where: { id: { in: old.map((r) => r.id) } } }));
    return old.length;
  }
}
