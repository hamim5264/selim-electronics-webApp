import { Inject, Injectable } from "@nestjs/common";
import type { DataCopyInput, DataCopyView, KhataFileQuery } from "@devengine/contracts/open-data";
import { dhakaDay, type ReportOut } from "@devengine/core/reports/kit";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { XLSX_MIME } from "../../common/xlsx.js";
import { isUniqueClash } from "../../db/errors.js";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { FileStorage } from "../../storage/storage.js";
import { AccessService } from "../access/access.service.js";
import { PDF_ROWS, dmy, toPdf } from "../reports/file-pdf.js";
import { DUES_COLS, khataBook } from "../shop-care/shop-books.js";
import { EXPORT_KEEP_MS } from "../shop-care/shop-export.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { People } from "../tenancy/people.js";
import { auditAs, type Who } from "../tenancy/who.js";

/** The job gave up without saying so (a server that went down): a new copy may be asked for. */
const STUCK_MS = 3600_000;
type Row = { id: string; status: string; fileKey: string | null; size: number | null; rows: number | null; byName: string; createdAt: Date; expiresAt: Date };
const view = (r: Row): DataCopyView => ({ id: r.id, status: r.status as DataCopyView["status"], size: r.size, rows: r.rows, by: r.byName, createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), ready: r.status === "done" && !!r.fileKey && r.expiresAt > new Date() });

/**
 * The shop's data belongs to its owner: they take a copy of everything whenever they like, on every plan, also when the
 * shop is read-only or suspended. Nobody else can: not a manager, and not support.
 */
@Injectable()
export class DataCopyService {
  constructor(
    @Inject(PlatformDb) private readonly platform: PlatformDb,
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
    @Inject(FileStorage) private readonly files: FileStorage,
    @Inject(RateLimiter) private readonly limits: RateLimiter,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(People) private readonly people: People,
  ) {}

  private owner(who: Who): void {
    if (who.kind !== "member" || !who.isOwner) throw new AppError("forbidden", "Only the shop's owner can take a copy of its data.", { reason: "owner_only" });
  }

  async list(who: Who): Promise<{ items: DataCopyView[] }> {
    this.owner(who);
    return { items: (await this.platform.run("data_copy.list", (tx) => tx.shopExport.findMany({ where: { shopId: who.tenantId, kind: "owner" }, orderBy: { createdAt: "desc" }, take: 10 }))).map(view) };
  }

  async start(who: Who, i: DataCopyInput, from: string): Promise<DataCopyView> {
    this.owner(who);
    if (i.password) {
      await this.limits.hit(`data-copy-password:${who.userId}`, 10, 900, "Too many tries. Wait 15 minutes.");
      if (!(await this.people.passwordIs(who.userId, i.password))) throw new AppError("validation_failed", "Wrong password.", [{ path: "password", message: "wrong" }]);
    } else await this.access.checkPin(who.tenantId, who.memberId, i.pin!, from);
    await this.limits.hit(`data-copy:${who.tenantId}`, 6, 24 * 3600, "You can make six copies a day. Try again tomorrow.");
    const id = newId(), now = new Date();
    let row: Row;
    try {
      row = await this.platform.run("data_copy.start", async (tx) => {
        await tx.shopExport.updateMany({ where: { shopId: who.tenantId, kind: "owner", status: "queued", createdAt: { lt: new Date(now.getTime() - STUCK_MS) } }, data: { status: "failed", doneAt: now } });
        return tx.shopExport.create({ data: { id, shopId: who.tenantId, kind: "owner", byId: who.userId, byName: who.name, expiresAt: new Date(now.getTime() + EXPORT_KEEP_MS) } });
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "A copy is being made already.");
      throw e;
    }
    try {
      await this.queue.add("shop.export", { tenantId: who.tenantId, id });
    } catch (e) {
      await this.platform.run("data_copy.undo", (tx) => tx.shopExport.deleteMany({ where: { id } }));
      throw e;
    }
    await this.db.run((tx) => auditAs(tx, who, "data.copy", `copy:${id}`));
    return view(row);
  }

  async file(who: Who, id: string): Promise<{ name: string; bytes: Buffer }> {
    this.owner(who);
    await this.limits.hit(`data-copy-file:${who.tenantId}`, 60, 3600);
    const found = await this.platform.run("data_copy.file", async (tx) => {
      const e = await tx.shopExport.findFirst({ where: { id, shopId: who.tenantId, kind: "owner", status: "done", expiresAt: { gt: new Date() } } });
      return e?.fileKey ? { key: e.fileKey, slug: (await tx.tenant.findUniqueOrThrow({ where: { id: who.tenantId }, select: { slug: true } })).slug, day: dhakaDay(e.createdAt) } : null;
    });
    const bytes = found && (await this.files.get(found.key));
    if (!found || !bytes) throw new AppError("not_found", "This file is gone. Make a new copy.");
    await this.db.run((tx) => auditAs(tx, who, "data.copy_download", `copy:${id}`));
    return { name: `${found.slug}-${found.day}.zip`, bytes };
  }

  /** The khata alone, made while the owner waits: who owes what (PDF), and with every entry (Excel). */
  async khata(who: Who, q: KhataFileQuery): Promise<{ name: string; mime: string; bytes: Buffer }> {
    this.owner(who);
    await this.limits.hit(`khata-file:${who.tenantId}`, 20, 3600, "That's a lot of files. Try again in an hour.");
    const day = dhakaDay(new Date()), bn = q.lang === "bn";
    const made = await this.db.run(async (tx) => {
      const { business: { value: b } } = await readSettings(tx, who.tenantId);
      const owing = await tx.customer.findMany({ where: { balance: { due: { not: 0n } } }, include: { balance: true }, orderBy: [{ balance: { due: "desc" } }, { id: "asc" }], take: 100_000 });
      const last = new Map((await tx.khataEntry.groupBy({ by: ["customerId"], _max: { at: true }, where: { customer: { balance: { due: { not: 0n } } } } })).map((e) => [e.customerId, e._max.at?.toISOString() ?? null]));
      const rows = owing.map((c) => [(bn && c.nameBn) || c.nameEn, c.phone, Number(c.balance!.due), last.get(c.id) ?? null]), total = owing.reduce((n, c) => n + Number(c.balance!.due), 0);
      const shop = (bn && b.nameBn) || b.nameEn, title = bn ? "খাতা" : "Khata", on = `${bn ? "তারিখ" : "As of"} ${dmy(day)}`;
      await auditAs(tx, who, "data.khata_download", "khata", { format: q.format });
      if (q.format === "xlsx") return { bytes: await khataBook(tx, q.lang, [[shop], [title], [on]], rows, total) };
      if (rows.length > PDF_ROWS) throw new AppError("validation_failed", "This list is too long for a PDF. Take the Excel file.");
      const out: ReportOut = { kpis: [{ en: "To collect", bn: "মোট বাকি", value: total, kind: "money" }, { en: "Customers", bn: "কাস্টমার", value: rows.length, kind: "num" }], cols: DUES_COLS.map(([en, b2, kind]) => ({ en, bn: b2, kind: kind === "money" || kind === "date" ? kind : "text" })), rows, totals: [bn ? "মোট" : "Total", null, total, null] };
      return { out, head: { shop, address: [b.address.area, b.address.upazila, b.address.district].filter(Boolean).join(", "), bin: "", title, subtitle: on } };
    }, { timeout: 120_000 });
    const bytes = "bytes" in made ? made.bytes! : await toPdf(made.out, made.head, q.lang);
    return { name: `khata-${day}.${q.format}`, mime: q.format === "xlsx" ? XLSX_MIME : "application/pdf", bytes };
  }
}
