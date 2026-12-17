import { Inject, Injectable } from "@nestjs/common";
import { feedCsv, feedXml, type FeedItem } from "@devengine/core/growth";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { freeOf, itemImage, readItems, shelfOf } from "./catalogue.js";
import type { StoreVisit } from "./store-guard.js";

const MOST = 20_000;

/** Everything the website sells, for Google Merchant Center and Facebook catalogues. They fetch it themselves, about once a day. */
@Injectable()
export class FeedService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly storage: FileStorage, @Inject(ENV) private readonly env: Env) {}

  async make(v: StoreVisit, kind: "xml" | "csv"): Promise<string> {
    const { name, url, items } = await this.db.run(async (tx) => {
      const settings = await readSettings(tx, v.tenantId), url = await publicUrl(tx, this.env, v.who.has, v.slug);
      const more = { id: true, parentId: true, barcode: true, onlineDescription: true, brand: { select: { name: true } }, category: { select: { nameEn: true } } } as const;
      const rows = await tx.product.findMany({ where: { archivedAt: null, kind: { not: "variant_parent" }, OR: [{ onlinePublished: true, parentId: null }, { parent: { onlinePublished: true, archivedAt: null } }] }, select: { ...more, parent: { select: more } }, orderBy: { id: "asc" }, take: MOST });
      const about = new Map(rows.map((r) => [r.id, r])), items = await readItems(tx, await shelfOf(tx, v.who, settings), { ids: rows.map((r) => r.id) });
      return {
        name: settings.business.value.nameEn, url,
        items: items.flatMap((p): FeedItem[] => {
          const a = about.get(p.id)!, img = itemImage(this.storage, p), words = Object.values(p.attributes ?? {}), was = p.mrp !== null && p.mrp > p.price ? Number(p.mrp) : null;
          // Both networks refuse a product without a picture or a price.
          if (!img || p.price <= 0n) return [];
          return [{
            id: p.id, title: p.parent_en ? [p.parent_en, ...words].join(" ") : p.name_en, description: a.onlineDescription || a.parent?.onlineDescription || "", link: `${url}/p/${encodeURIComponent(p.slug)}`, image: new URL(img.lg, url).href, price: was ?? Number(p.price), salePrice: was ? Number(p.price) : null,
            inStock: freeOf(p) >= 1, brand: a.brand?.name ?? a.parent?.brand?.name ?? "", gtin: a.barcode ?? "", group: p.parent_id ?? "", type: a.category?.nameEn ?? a.parent?.category?.nameEn ?? "",
          }];
        }),
      };
    }, { timeout: 60_000 });
    return kind === "xml" ? feedXml({ name, url }, items) : feedCsv(items);
  }
}
