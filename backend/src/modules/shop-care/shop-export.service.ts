import { Inject, Injectable } from "@nestjs/common";
import { dhakaDay } from "@devengine/core/time";
import { csvLine as line } from "../../common/csv.js";
import { newId } from "../../common/ids.js";
import { Zip } from "../../common/zip.js";
import { PlatformDb } from "../../db/platform-db.js";
import { shopRows, shopTables } from "../../db/shop-data.js";
import { TenantDb } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { People } from "../tenancy/people.js";
import { brandName } from "../../common/brand.js";
import { shopBooks } from "./shop-books.js";

/** Long enough to hand it to the owner, short enough that a whole shop doesn't lie around. */
export const EXPORT_KEEP_MS = 7 * 24 * 3600_000;
/** Outside the shop's own folder: the copy must survive the deletion it is made for. */
export const exportsFolder = (shopId: string) => `shop-exports/${shopId}`;

const README = (shop: string, day: string) => `${shop}: all data from ${brandName()}, ${day}.

Every file is one table. They open in Excel, Google Sheets or any other program that reads CSV (UTF-8).

- Amounts of money are whole numbers in paisa: 12500 is 125.00 taka.
- Times are in UTC (world time). Dhaka is 6 hours ahead.
- The "id" of one file is what columns like "customer_id" or "product_id" in other files point to.
- Photos, passwords, and the keys of couriers and payment services are not in here.
`;
const OWN_README = (shop: string, day: string) => `${shop}: a copy of all data, ${day}.

Open the Excel files to read: products, stock, customers with their dues, the khata, sales, purchases, suppliers,
expenses and orders. They also open in Google Sheets and LibreOffice.

The folder "all-tables" holds every detail as plain tables (CSV, UTF-8), for another program:
- Amounts of money are whole numbers in paisa: 12500 is 125.00 taka.
- Times are in UTC (world time). Dhaka is 6 hours ahead.
- The "id" of one file is what columns like "customer_id" or "product_id" in other files point to.
- Photos, passwords, and the keys of couriers and payment services are not in here.

এক্সেল ফাইলগুলো খুলে পড়ুন: পণ্য, স্টক, কাস্টমার ও বাকি, খাতা, বিক্রি, কেনা, সরবরাহকারী, খরচ ও অর্ডার।
"all-tables" ফোল্ডারে সব তথ্য আছে অন্য সফটওয়্যারের জন্য।
`;
export type MadeExport = { kind: "team" | "owner"; byId: string | null };
/** A copy of everything a shop stored, as a ZIP of CSV files; the owner's own copy starts with Excel files. Made by the worker. */
@Injectable()
export class ShopExportService {
  constructor(@Inject(PlatformDb) private readonly platform: PlatformDb, @Inject(TenantDb) private readonly shops: TenantDb, @Inject(FileStorage) private readonly files: FileStorage, @Inject(People) private readonly people: People) {}

  async run(tenantId: string, id: string): Promise<MadeExport | null> {
    const job = await this.platform.run("shop_export.start", async (tx) => {
      const e = await tx.shopExport.findFirst({ where: { id, shopId: tenantId, status: "queued" } }), t = e && (await tx.tenant.findUnique({ where: { id: tenantId }, select: { nameEn: true, defaultLang: true } }));
      return e && t ? { ...t, kind: e.kind as MadeExport["kind"], byId: e.byId } : null;
    });
    if (!job) return null;
    const zip = new Zip(), own = job.kind === "owner", folder = own ? "all-tables/" : "";
    let rows = 0;
    const staff = await this.shops.runAs(tenantId, async (tx) => {
      if (own) for await (const b of shopBooks(tx, job.defaultLang === "bn" ? "bn" : "en")) await zip.add(b.file, [b.bytes]);
      for (const t of await shopTables(tx)) {
        let n = 0;
        // Only tables with something in them: an owner shouldn't open sixty empty files.
        const data = shopRows(tx, tenantId, t), first = await data.next();
        if (first.done) continue;
        const parts = async function* () {
          yield `﻿${line(t.columns)}`;
          for (let part: IteratorResult<(string | null)[][]> = first; !part.done; part = await data.next()) {
            n += part.value.length;
            yield part.value.map(line).join("");
          }
        };
        await zip.add(`${folder}${t.name}.csv`, parts());
        rows += n;
      }
      return tx.tenantMember.findMany({ select: { id: true, userId: true } });
    }, { isolation: "RepeatableRead", timeout: 600_000 });
    const people = await this.people.find(staff.map((s) => s.userId));
    await zip.add(`${folder}people.csv`, [`﻿${line(["member_id", "name", "phone", "email"])}`, staff.map((s) => { const p = people.get(s.userId); return line([s.id, p?.name ?? "", p?.phone ?? "", p?.email ?? ""]); }).join("")]);
    await zip.add("README.txt", [(own ? OWN_README : README)(job.nameEn, dhakaDay(new Date()))]);
    const bytes = zip.end(), key = `${exportsFolder(tenantId)}/${newId()}.zip`;
    await this.files.put(key, bytes, "application/zip");
    await this.platform.run("shop_export.done", (tx) => tx.shopExport.update({ where: { id }, data: { status: "done", fileKey: key, size: bytes.length, rows, doneAt: new Date() } }));
    return { kind: job.kind, byId: job.byId };
  }

  fail = (id: string): Promise<unknown> => this.platform.run("shop_export.fail", (tx) => tx.shopExport.updateMany({ where: { id, status: "queued" }, data: { status: "failed", doneAt: new Date() } }));

  /** Daily: copies nobody needs any more. The line stays: it shows that there was one. */
  async sweep(now = new Date()): Promise<number> {
    const old = await this.platform.run("shop_export.sweep", (tx) => tx.shopExport.findMany({ where: { fileKey: { not: null }, expiresAt: { lt: now } }, select: { id: true, fileKey: true }, take: 500 }));
    for (const o of old) await this.files.remove(o.fileKey!);
    if (old.length) await this.platform.run("shop_export.swept", (tx) => tx.shopExport.updateMany({ where: { id: { in: old.map((o) => o.id) } }, data: { fileKey: null } }));
    return old.length;
  }
}
