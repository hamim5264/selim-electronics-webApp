import { Inject, Injectable } from "@nestjs/common";
import sharp from "sharp";
import type { FileCreateInput, FileUpload, FileView } from "@devengine/contracts/files";
import type { ImageUrls } from "@devengine/contracts/catalogue";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { FileStorage, UPLOAD_TTL_SEC } from "../../storage/storage.js";
import type { Who } from "../tenancy/who.js";

type Row = NonNullable<Awaited<ReturnType<Tx["storedFile"]["findFirst"]>>>;
type Variants = { sm: string; md: string; lg: string };
const SIZES = { sm: 160, md: 480, lg: 1200 } as const;
/** A 50-megapixel photo is far above any phone; more is a decompression bomb. */
const MAX_PIXELS = 50_000_000;
const MB = 1024 * 1024;

/** Addresses of a processed image, or null while there are none. */
export const imageUrls = (storage: FileStorage, variants: unknown): ImageUrls | null => {
  const v = variants as Variants | null;
  return v ? { sm: storage.publicUrl(v.sm), md: storage.publicUrl(v.md), lg: storage.publicUrl(v.lg) } : null;
};

/** Uploads: signed address → bytes → complete → three WebP sizes without metadata. */
@Injectable()
export class FilesService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(FileStorage) private readonly storage: FileStorage,
    @Inject(ShopQueue) private readonly queue: ShopQueue,
  ) {}

  async create(who: Who, input: FileCreateInput): Promise<FileUpload> {
    const need = input.kind === "store_image" ? (["store.edit"] as const) : (["products.edit", "products.create"] as const);
    if (!need.some((p) => who.can(p))) throw new AppError("forbidden", "Your role doesn't allow this.", { permission: need[0] });
    const id = newId();
    const key = `${who.tenantId}/originals/${id}`;
    await this.db.run(async (tx) => {
      const max = who.max("limit.storage_mb");
      const used = (await tx.storedFile.aggregate({ _sum: { bytes: true } }))._sum.bytes ?? 0n;
      if (max !== undefined && Number(used) + input.size > max * MB) {
        throw new AppError("limit_reached", "Your plan's storage is full. Upgrade or add storage for more.", { limit: "limit.storage_mb", used: Math.ceil(Number(used) / MB), max });
      }
      await tx.storedFile.create({ data: { id, tenantId: who.tenantId, kind: input.kind, key, mime: input.mime, size: input.size, createdBy: who.userId } });
    });
    const uploadUrl = await this.storage.uploadUrl({ tenantId: who.tenantId, fileId: id, key, mime: input.mime, size: input.size });
    return { id, uploadUrl, expiresAt: new Date(Date.now() + UPLOAD_TTL_SEC * 1000).toISOString() };
  }

  async complete(who: Who, id: string): Promise<FileView> {
    const row = await this.db.run((tx) => this.load(tx, id));
    // "processing" again: the first time may have failed to reach the queue.
    if (row.status !== "pending" && row.status !== "processing") return this.view(row);
    if (row.status === "pending" && !(await this.storage.get(row.key))) throw new AppError("validation_failed", "The file hasn't arrived yet. Upload it again.");
    const next = await this.db.run((tx) => tx.storedFile.update({ where: { id }, data: { status: "processing" } }));
    await this.queue.add("image.process", { tenantId: who.tenantId, id });
    return this.view(next);
  }

  async get(id: string): Promise<FileView> {
    return this.view(await this.db.run((tx) => this.load(tx, id)));
  }

  /** Job: the original becomes three WebP files. Re-encoding drops EXIF (place, camera) and anything that isn't an image. */
  async process(tenantId: string, id: string): Promise<void> {
    const row = await this.db.runAs(tenantId, (tx) => tx.storedFile.findFirst({ where: { id } }));
    if (!row || row.status !== "processing") return;
    const original = await this.storage.get(row.key);
    let made: { key: string; bytes: Buffer }[];
    try {
      if (!original) throw new Error("no bytes");
      made = await Promise.all(
        Object.entries(SIZES).map(async ([name, px]) => ({
          key: `${tenantId}/img/${id}-${name}.webp`,
          bytes: await sharp(original, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate().resize(px, px, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
        })),
      );
    } catch {
      await this.storage.remove(row.key);
      await this.db.runAs(tenantId, (tx) => tx.storedFile.update({ where: { id }, data: { status: "failed", error: "This file isn't a photo we can read. Use a JPG, PNG or WebP." } }));
      return;
    }
    for (const m of made) await this.storage.put(m.key, m.bytes, "image/webp");
    const [sm, md, lg] = made.map((m) => m.key);
    await this.db.runAs(tenantId, async (tx) => {
      await tx.storedFile.update({ where: { id }, data: { status: "ready", variants: { sm, md, lg }, bytes: BigInt(made.reduce((s, m) => s + m.bytes.length, 0)) } });
      await countStorage(tx, tenantId);
    });
    await this.storage.remove(row.key);
  }

  /** Nightly: removes uploads nobody finished, and photos no product, theme or page uses any more (a day's grace). */
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    const old = new Date(now.getTime() - 24 * 3600_000);
    const rows = await this.db.runAs(tenantId, async (tx) => {
      const loose = await tx.storedFile.findMany({ where: { createdAt: { lt: old }, status: { not: "deleted" }, products: { none: {} }, gallery: { none: {} } } });
      const used = await onWebsite(tx, loose.filter((f) => f.kind === "store_image").map((f) => f.id)), stale = loose.filter((f) => !used.has(f.id));
      if (!stale.length) return [];
      await tx.storedFile.updateMany({ where: { id: { in: stale.map((s) => s.id) } }, data: { status: "deleted", bytes: 0n } });
      await countStorage(tx, tenantId);
      return stale;
    });
    for (const r of rows) for (const key of [r.key, ...Object.values((r.variants as Variants | null) ?? {})]) await this.storage.remove(key);
    return rows.length;
  }

  private async load(tx: Tx, id: string): Promise<Row> {
    const row = await tx.storedFile.findFirst({ where: { id, status: { not: "deleted" } } });
    if (!row) throw new AppError("not_found", "File not found.");
    return row;
  }

  private view(r: Row): FileView {
    return { id: r.id, status: r.status as FileView["status"], error: r.error, urls: imageUrls(this.storage, r.variants) };
  }
}

/** Pictures of the website are known by their address inside themes (old versions too), settings and pages. */
async function onWebsite(tx: Tx, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    with texts as (
      select concat_ws(' ', settings::text, draft::text, published::text) as t from storefronts
      union all select doc::text from theme_versions
      union all select body from store_pages
    )
    select f.id::text as id from unnest(${ids}::uuid[]) as f(id) where exists (select 1 from texts where strpos(texts.t, f.id::text) > 0)`;
  return new Set(rows.map((r) => r.id));
}

async function countStorage(tx: Tx, tenantId: string): Promise<void> {
  const used = (await tx.storedFile.aggregate({ _sum: { bytes: true } }))._sum.bytes ?? 0n;
  await setUsage(tx, tenantId, "limit.storage_mb", Math.ceil(Number(used) / MB));
}
