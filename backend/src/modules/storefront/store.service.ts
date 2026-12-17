import { Inject, Injectable } from "@nestjs/common";
import { deliveryCharge } from "@devengine/core/delivery";
import { MAX_QTY, cartWeight, defaultMenus, defaultStoreSettings, type SectionInstance, type StoreSettings, type ThemeDoc } from "@devengine/core/storefront";
import { defaultThemeDoc, themeForVertical } from "@devengine/core/themes";
import { dhakaDay } from "@devengine/core/time";
import { STORE_PAGE_SIZE, type DeliveryQuery, type DeliveryQuote, type ProductDetail, type PublicProduct, type StoreInfo, type StorePageView, type StoreProducts, type StoreQuery, type StoreSitemap } from "@devengine/contracts/storefront";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { RedisService } from "../../redis/redis.module.js";
import { FileStorage } from "../../storage/storage.js";
import { zoneOf } from "../orders/pricing.js";
import { ordersThisMonth } from "../orders/orders.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { publicUrl } from "../tenancy/store-reader.js";
import type { Who } from "../tenancy/who.js";
import { medicineView } from "../catalogue/product-extras.js";
import { freeOf, itemImage, listShown, picture, publicProduct, readItems, shelfOf, stockView, type Shelf } from "./catalogue.js";
import { reviewsOf } from "./reviews.js";
import type { StoreVisit } from "./store-guard.js";
import { readGrowth, storeGrowth } from "../growth/settings.js";
import { brandName } from "../../common/brand.js";

type S = Record<string, unknown>;
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 48) : []);
const countOf = (s: S, d: number, most = 24) => Math.min(most, Math.max(1, Math.floor(Number(s.count) || d)));

/** Reading a shop's website: how it looks and what it sells. */
@Injectable()
export class StoreService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(FileStorage) private readonly storage: FileStorage, @Inject(ENV) private readonly env: Env, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(RedisService) private readonly redis: RedisService,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
  ) {}

  /** The shop behind a host name: <shop>.<our domain>, or its own domain. */
  async resolve(host: string): Promise<{ slug: string }> {
    const h = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, ""), ours = `.${this.env.STORE_DOMAIN}`;
    if (h.endsWith(ours)) {
      const slug = h.slice(0, -ours.length);
      if (/^[a-z0-9-]+$/.test(slug) && (await this.shops.idOf(slug))) return { slug };
    } else {
      const d = await this.shops.byDomain(h);
      if (d && (await this.entitlements.load(d.tenantId)).effective.features.has("storefront.custom_domain")) return { slug: d.slug };
    }
    throw new AppError("not_found", "No shop uses this address.");
  }

  info(v: StoreVisit): Promise<StoreInfo> {
    const { who, state } = v;
    return this.db.run(async (tx) => {
      const row = await tx.storefront.findFirst(), all = await readSettings(tx, v.tenantId), b = all.business.value;
      const settings = (row?.settings as StoreSettings | undefined) ?? defaultStoreSettings(b);
      const live = v.status === "live";
      const used = live ? await tx.$queryRaw<{ c: string | null; b: string | null }[]>`select distinct category_id as c, brand_id as b from products where online_published and archived_at is null and parent_id is null` : [];
      const cats = new Set(used.map((u) => u.c)), brands = new Set(used.map((u) => u.b));
      const gateway = who.has("storefront.online_payment") && (await tx.paymentGateway.count()) > 0;
      const max = who.max("limit.orders_month");
      const { logoText, tagline, whatsapp, messengerUrl, phone, social, seo, pixelId, ga4Id, closed, policies, checkout: c } = settings;
      return {
        slug: v.slug, name: b.nameEn, nameBn: b.nameBn, logo: state.tenant.logo, favicon: state.tenant.favicon, platform: brandName(), status: v.status, theme: (live ? (row?.published as ThemeDoc | null) : null) ?? defaultThemeDoc(themeForVertical(state.tenant.vertical), b.nameEn), menus: (row?.menus as StoreInfo["menus"] | undefined) ?? defaultMenus(),
        settings: { logoText, tagline, whatsapp, messengerUrl, phone, social, seo, pixelId, ga4Id, closed, policies, accounts: settings.accounts && who.has("storefront.customer_accounts"), checkout: { cod: c.cod, online: c.online && gateway, minOrder: c.minOrder } },
        categories: live ? (await tx.category.findMany({ where: { archivedAt: null }, orderBy: [{ sort: "asc" }, { nameEn: "asc" }] })).map((x) => ({ id: x.id, nameEn: x.nameEn, nameBn: x.nameBn, icon: x.icon, parentId: x.parentId, used: cats.has(x.id) })) : [],
        brands: live ? (await tx.brand.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" } })).map((x) => ({ id: x.id, name: x.name, used: brands.has(x.id) })) : [],
        pages: live ? await tx.storePage.findMany({ where: { published: true }, select: { slug: true, title: true, titleBn: true }, orderBy: { slug: "asc" } }) : [],
        canPay: gateway, branded: !who.has("branding.remove_devengine"), paused: state.effective.mode !== "full" || (max !== undefined && !who.overage && (await ordersThisMonth(tx, new Date())) >= max), captchaKey: this.env.TURNSTILE_SITE_KEY ?? null, url: await publicUrl(tx, this.env, who.has, v.slug), growth: storeGrowth(await readGrowth(tx), who, all),
      };
    });
  }

  /** Where this shop's website is. */
  url(v: StoreVisit): Promise<string> {
    return this.db.run((tx) => publicUrl(tx, this.env, v.who.has, v.slug));
  }

  home(v: StoreVisit): Promise<{ sections: Record<string, PublicProduct[]> }> {
    return this.db.run(async (tx) => {
      const doc = (await tx.storefront.findFirst({ select: { published: true } }))?.published as ThemeDoc | null;
      return { sections: await this.sections(tx, await this.shelf(tx, v.who), doc?.home ?? []) };
    });
  }

  /** The products each section of a home page shows: of the live theme, or of a draft in the editor. */
  async sections(tx: Tx, shelf: Shelf, home: SectionInstance[]): Promise<Record<string, PublicProduct[]>> {
    const out: Record<string, PublicProduct[]> = {};
    for (const s of home) {
      if (s.hidden || !["products", "flash_sale", "menu"].includes(s.type)) continue;
      const set = s.settings as S, limit = s.type === "menu" ? countOf(set, 80, 80) : countOf(set, s.type === "products" ? 8 : 4);
      const rows = s.type === "flash_sale" ? await listShown(tx, shelf, { onSale: true, limit })
        : set.source === "manual" ? (ids(set.ids).length ? await listShown(tx, shelf, { ids: ids(set.ids), limit }) : [])
        : set.source === "category" ? (ids([set.categoryId]).length ? await listShown(tx, shelf, { cats: await this.withChildren(tx, String(set.categoryId)), limit }) : [])
        : await listShown(tx, shelf, { sort: set.source === "new" ? "new" : set.source === "best" ? "popular" : "featured", limit });
      out[s.id] = rows.map((r) => publicProduct(this.storage, r));
    }
    return out;
  }
  private withChildren = async (tx: Tx, id: string) => [id, ...(await tx.category.findMany({ where: { parentId: id }, select: { id: true } })).map((c) => c.id)];
  private shelf = async (tx: Tx, who: Who) => shelfOf(tx, who, await readSettings(tx, who.tenantId));

  products(v: StoreVisit, q: StoreQuery): Promise<StoreProducts> {
    return this.db.run(async (tx) => {
      const f = { q: q.q, cats: q.cat ? await this.withChildren(tx, q.cat) : undefined, brand: q.brand, min: q.min, max: q.max, sort: q.sort, inStock: q.stock === "1" }, shelf = await this.shelf(tx, v.who);
      const rows = await listShown(tx, shelf, { ...f, limit: STORE_PAGE_SIZE, offset: (q.page - 1) * STORE_PAGE_SIZE });
      // A page past the end still says how many there are.
      const total = rows[0]?.total ?? (q.page > 1 ? ((await listShown(tx, shelf, { ...f, limit: 1 }))[0]?.total ?? 0) : 0);
      return { items: rows.map((r) => publicProduct(this.storage, r)), total, page: q.page, pages: Math.max(1, Math.ceil(total / STORE_PAGE_SIZE)) };
    });
  }

  product(v: StoreVisit, slug: string): Promise<ProductDetail> {
    return this.db.run((tx) => this.detail(tx, v.who, { slug }));
  }
  /** One product as the website shows it: by its address, or by its id (a sales page). */
  async detail(tx: Tx, who: Who, which: { slug: string } | { ids: string[] }): Promise<ProductDetail> {
    const shelf = await this.shelf(tx, who), [r] = await listShown(tx, shelf, { ...which, limit: 1 });
    if (!r) throw new AppError("not_found", "Product not found.");
    const p = await tx.product.findFirstOrThrow({ where: { id: r.id }, select: {
      onlineDescription: true, options: true, categoryId: true, sizeChart: true, gallery: { orderBy: { pos: "asc" }, select: { file: { select: { variants: true } } } },
      category: { select: { sizeChart: true, parent: { select: { sizeChart: true } } } }, genericName: true, strength: true, dosageForm: true, manufacturer: true, needsPrescription: true,
    } });
    const chart = who.has("pack.fashion") ? (p.sizeChart ?? p.category?.sizeChart ?? p.category?.parent?.sizeChart ?? null) : null;
    const cover = publicProduct(this.storage, r).img, more = who.has("catalog.gallery") ? p.gallery.flatMap((g) => picture(this.storage, g.file.variants) ?? []) : [];
    const variants = r.kind === "variant_parent" ? await readItems(tx, shelf, { parentId: r.id }) : [];
    const related = r.category_id ? await listShown(tx, shelf, { cats: [r.category_id], not: r.id, limit: 4 }) : [];
    const most = (free: number) => Math.max(0, Math.min(MAX_QTY, Math.floor(free)));
    return {
      ...publicProduct(this.storage, r), description: p.onlineDescription ?? "", options: (p.options as ProductDetail["options"] | null) ?? [], maxQty: r.kind === "variant_parent" ? 0 : most(Number(r.free)), updatedAt: r.updated_at.toISOString(), related: related.map((x) => publicProduct(this.storage, x)),
      photos: cover ? [cover, ...more] : more,
      sizeChart: chart && { name: chart.name, nameBn: chart.nameBn, unit: chart.unit as "cm" | "inch", columns: chart.columns as string[], rows: chart.rows as string[][], note: chart.note ?? undefined, noteBn: chart.noteBn ?? undefined },
      medicine: who.has("pack.pharmacy") ? (medicineView(p) ?? null) : null,
      variants: variants.map((x) => ({ id: x.id, attributes: x.attributes ?? {}, img: itemImage(this.storage, x), price: Number(x.price), mrp: x.mrp !== null && x.mrp > x.price ? Number(x.mrp) : null, stock: stockView(x.free, x.reorder_level), max: most(freeOf(x)) })), reviews: await reviewsOf(tx, r.id),
    };
  }

  page(slug: string): Promise<StorePageView> {
    return this.db.run(async (tx) => {
      const p = await tx.storePage.findFirst({ where: { slug, published: true } });
      if (!p) throw new AppError("not_found", "Page not found.");
      return { slug: p.slug, title: p.title, titleBn: p.titleBn, body: p.body, updatedAt: p.updatedAt.toISOString() };
    });
  }

  delivery(q: DeliveryQuery): Promise<DeliveryQuote> {
    return this.db.run(async (tx) => {
      const z = await zoneOf(tx, q);
      return { charge: deliveryCharge(z, cartWeight(1), q.amount), eta: z.etaText, zone: z.name, zoneBn: z.nameBn };
    });
  }

  sitemap(v: StoreVisit): Promise<StoreSitemap> {
    return this.db.run(async (tx) => {
      const rows = await listShown(tx, await this.shelf(tx, v.who), { sort: "new", limit: 20_000 });
      const pages = await tx.storePage.findMany({ where: { published: true }, select: { slug: true, updatedAt: true } });
      const policies = (((await tx.storefront.findFirst({ select: { settings: true } }))?.settings as StoreSettings | undefined)?.policies ?? {}) as StoreSettings["policies"];
      return { products: rows.map((r) => ({ slug: r.online_slug, at: r.updated_at.toISOString() })), categories: [...new Set(rows.flatMap((r) => (r.category_id ? [r.category_id] : [])))], pages: pages.map((p) => ({ slug: p.slug, at: p.updatedAt.toISOString() })), policies: (Object.keys(policies) as (keyof typeof policies)[]).filter((k) => policies[k].trim()) };
    });
  }

  /** Counts a person once a day. Only a hash that changes every day is kept, and only until tomorrow. */
  async visit(tenantId: string, ip: string | undefined, agent: string | undefined, now = new Date()): Promise<void> {
    if (!agent || /bot|crawl|spider|preview|lighthouse|facebookexternalhit/i.test(agent)) return;
    const day = dhakaDay(now), key = `visit:${tenantId}:${day}`;
    const isNew = await this.redis.client.sadd(key, sha256(`${this.env.JWT_SECRET}|${day}|${ip ?? ""}|${agent}`).slice(0, 24));
    if (!isNew) return;
    await this.redis.client.expire(key, 2 * 86_400);
    await this.db.run((tx) => tx.$executeRaw`insert into store_visits (tenant_id, day, visits) values (${tenantId}::uuid, ${day}::date, 1) on conflict (tenant_id, day) do update set visits = store_visits.visits + 1`);
  }
}
