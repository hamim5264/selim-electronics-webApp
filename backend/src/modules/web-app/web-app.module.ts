import { Controller, Get, Header, Inject, Module, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import sharp from "sharp";
import { Public } from "../../common/auth/public.decorator.js";
import { brandName, brandShort } from "../../common/brand.js";
import { AppError } from "../../common/errors/app-error.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import { FileStorage } from "../../storage/storage.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";

/** White, as the app's own background: what a phone shows while the app opens. */
const WHITE = "#ffffff";
const MIME = "application/manifest+json";
const SIZES = ["180", "192", "512", "192-full", "512-full"] as const;
type Size = (typeof SIZES)[number];

/** Where the web app lives on this address, as the page itself says: "/" or a folder such as "/shop/". */
const baseOf = (raw: unknown): string => (typeof raw === "string" && /^\/(?:[\w.-]+\/)*$/.test(raw) && !raw.includes("..") ? raw : "/");
/** What fits under an icon on a phone. */
const short = (name: string): string => ([...name].length <= 14 ? name : (name.split(/\s+/)[0] ?? name).slice(0, 14));
/** Changes when the picture does, so a phone fetches the new one. */
const stamp = (key: string | null): string => (key ? `?v=${encodeURIComponent(key.slice(key.lastIndexOf("/") + 1).slice(0, 12))}` : "");

/**
 * The picture a phone puts on its home screen, on white so a clear logo stays readable. "full" leaves the wide edge a
 * phone may cut into a circle or a drop.
 */
async function appIcon(bytes: Buffer, size: Size): Promise<Buffer> {
  const px = Number.parseInt(size, 10), inner = Math.round(px * (size.endsWith("-full") ? 0.56 : 0.86)), gap = px - inner, before = Math.floor(gap / 2);
  return sharp(bytes, { limitInputPixels: 50_000_000 })
    .resize(inner, inner, { fit: "contain", background: WHITE })
    .extend({ top: before, bottom: gap - before, left: before, right: gap - before, background: WHITE })
    .flatten({ background: WHITE })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const icons = (url: (size: Size) => string) =>
  (["192", "512"] as const).flatMap((n) => [
    { src: url(n), sizes: `${n}x${n}`, type: "image/png", purpose: "any" },
    { src: url(`${n}-full`), sizes: `${n}x${n}`, type: "image/png", purpose: "maskable" },
  ]);

/** What a phone or computer needs to install the web app, with the shop's (or the platform's) own name and picture. */
@Controller()
export class WebAppController {
  constructor(
    @Inject(ShopLookup) private readonly shops: ShopLookup,
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(FileStorage) private readonly files: FileStorage,
  ) {}

  @Public()
  @Get("app.webmanifest")
  @Header("content-type", MIME)
  @Header("cache-control", "public, max-age=300")
  async platform(@Query("base") rawBase?: string) {
    const base = baseOf(rawBase), icon = await this.platformIcon();
    return {
      id: `${base}`, name: brandName(), short_name: short(brandShort()), start_url: `${base}signin?app=1`, scope: base, display: "standalone", lang: "en",
      background_color: WHITE, theme_color: WHITE, categories: ["business", "productivity"],
      icons: icons((n) => (icon ? `/api/v1/app-icon/${n}${stamp(icon)}` : `${base}icons/app-${n}.png`)),
    };
  }

  @Public()
  @Get("app-icon/:size")
  async platformPicture(@Param("size") size: string, @Query("base") base: string | undefined, @Res() res: Response): Promise<void> {
    await this.sendIcon(res, await this.platformIcon(), size, base);
  }

  @Public()
  @Get("shops/:slug/app.webmanifest")
  @Header("content-type", MIME)
  @Header("cache-control", "public, max-age=300")
  async shop(@Param("slug") slug: string, @Query("base") rawBase?: string) {
    const base = baseOf(rawBase), s = await this.find(slug), bn = s.defaultLang === "bn", admin = `${base}${s.slug}/admin/`;
    const name = (bn && s.nameBn) || s.nameEn, key = s.faviconKey ?? s.logoKey;
    const icon = (n: Size) => (key ? `/api/v1/shops/${s.slug}/app-icon/${n}${stamp(key)}` : `${base}icons/app-${n}.png`);
    const go = (en: string, bangla: string, page: string) => ({ name: bn ? bangla : en, url: `${admin}${page}`, icons: [{ src: icon("192"), sizes: "192x192", type: "image/png" }] });
    return {
      id: `${base}${s.slug}/`, name, short_name: short(name), start_url: `${admin}dashboard`, scope: base, display: "standalone", lang: bn ? "bn" : "en",
      background_color: WHITE, theme_color: WHITE, categories: ["business", "productivity"], icons: icons(icon),
      shortcuts: [go("New sale", "নতুন বিক্রি", "pos"), go("Khata", "খাতা", "khata"), go("Orders", "অর্ডার", "orders")],
    };
  }

  @Public()
  @Get("shops/:slug/app-icon/:size")
  async shopPicture(@Param("slug") slug: string, @Param("size") size: string, @Query("base") base: string | undefined, @Res() res: Response): Promise<void> {
    const s = await this.find(slug);
    await this.sendIcon(res, s.faviconKey ?? s.logoKey, size, base);
  }

  private async find(slug: string) {
    const s = await this.shops.card(slug);
    if (!s || ["closed", "rejected", "pending_review"].includes(s.status)) throw new AppError("not_found", "There is no shop at this address.");
    return s;
  }

  private platformIcon(): Promise<string | null> {
    return this.db.run("site.read", async (tx) => (await readSettings(tx)).branding.icon ?? null);
  }

  /** Nothing of its own: the app's plain icon, which the web server has. */
  private async sendIcon(res: Response, key: string | null, raw: string, base?: string): Promise<void> {
    const size = SIZES.find((s) => s === raw);
    if (!size) throw new AppError("not_found", "There is no icon of this size.");
    const bytes = key ? await this.files.get(key).catch(() => null) : null;
    const png = bytes && (await appIcon(bytes, size).catch(() => null));
    if (!png) return void res.redirect(302, `${baseOf(base)}icons/app-${size}.png`);
    res.set({ "content-type": "image/png", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" }).send(png);
  }
}

@Module({ controllers: [WebAppController] })
export class WebAppModule {}
