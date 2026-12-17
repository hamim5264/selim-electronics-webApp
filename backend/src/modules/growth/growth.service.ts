import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ORDER_MOMENTS, readGrowthDoc, type GrowthSettings, type WaTemplates } from "@devengine/core/growth";
import type { StoreSettings } from "@devengine/core/storefront";
import type { GrowthInputs, GrowthPart, GrowthView, WhatsappConnectInput, WhatsappTemplatesInput, WhatsappView } from "@devengine/contracts/growth";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { TenantVault } from "../couriers/vault.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { walletNumbers } from "./settings.js";
import { MetaError, WA_SECRET, WhatsappApi, type WaKeys } from "./whatsapp-api.js";

export const TOKEN_OF = { facebook: "tracking.facebook", tiktok: "tracking.tiktok" } as const;
const secret = () => randomBytes(24).toString("base64url");

/** Settings of the growth tools, and the shop's own WhatsApp number. Keys go into the vault and never come out again. */
@Injectable()
export class GrowthService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(TenantVault) private readonly vault: TenantVault, @Inject(WhatsappApi) private readonly whatsapp: WhatsappApi, @Inject(ENV) private readonly env: Env) {}

  view(who: Who, slug: string): Promise<GrowthView> {
    return this.db.run((tx) => this.read(tx, who, slug));
  }

  private async read(tx: Tx, who: Who, slug: string, verifyToken?: string): Promise<GrowthView> {
    const row = await tx.growthSettings.findFirst(), store = await tx.storefront.findFirst({ select: { settings: true, status: true } });
    const has = async (p: keyof typeof TOKEN_OF) => !!(await this.vault.get(tx, who.tenantId, TOKEN_OF[p]));
    const wa = await tx.whatsappAccount.findFirst(), url = store?.status === "live" ? await publicUrl(tx, this.env, who.has, slug) : null;
    return {
      version: row?.version ?? 0, settings: readGrowthDoc(row?.doc), pixelId: (store?.settings as StoreSettings | undefined)?.pixelId ?? "", tokens: { facebook: await has("facebook"), tiktok: await has("tiktok") }, wallets: walletNumbers(await readSettings(tx, who.tenantId)),
      whatsapp: wa && this.waView(wa, verifyToken), feeds: url ? { google: `${url}/feed/google.xml`, facebook: `${url}/feed/facebook.csv` } : null,
    };
  }
  private waView(a: { phoneNumberId: string; businessId: string; number: string | null; hookToken: string; templates: unknown; problem: string | null; connectedAt: Date; heardAt: Date | null }, verifyToken?: string): WhatsappView {
    return {
      phoneNumberId: a.phoneNumberId, businessId: a.businessId, number: a.number, templates: a.templates as WaTemplates, problem: a.problem, connectedAt: a.connectedAt.toISOString(), heardAt: a.heardAt?.toISOString() ?? null,
      webhookUrl: `${this.env.API_ORIGIN}/api/v1/hooks/whatsapp/${a.hookToken}`, ...(verifyToken ? { verifyToken } : {}),
    };
  }

  save<K extends GrowthPart>(who: Who, slug: string, part: K, seen: number, value: GrowthInputs[K], now = new Date()): Promise<GrowthView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`growth:${who.tenantId}`}, 0))::text`;
      const row = await tx.growthSettings.findFirst(), before = readGrowthDoc(row?.doc);
      if ((row?.version ?? 0) !== seen) throw new AppError("version_conflict", "Somebody else changed these settings. Open them again.");
      const doc = await this.merge(tx, who, before, part, value, now);
      await tx.growthSettings.upsert({ where: { tenantId: who.tenantId }, create: { tenantId: who.tenantId, doc: doc as unknown as JsonInput, version: 1 }, update: { doc: doc as unknown as JsonInput, version: seen + 1 } });
      await auditAs(tx, who, "growth.save", `growth:${part}`);
      return this.read(tx, who, slug);
    });
  }

  private async merge(tx: Tx, who: Who, g: GrowthSettings, part: GrowthPart, value: unknown, now: Date): Promise<GrowthSettings> {
    // Switched on now: only what happens from here on counts.
    const since = (on: boolean, was: { on: boolean; since: string | null }) => (on ? (was.on && was.since ? was.since : now.toISOString()) : null);
    if (part === "unfinished") {
      const v = value as GrowthInputs["unfinished"];
      return { ...g, unfinished: { ...v, sms: { ...v.sms, since: since(v.on && v.sms.on, g.unfinished.sms) } } };
    }
    if (part === "orders") {
      const v = value as GrowthInputs["orders"];
      return { ...g, orders: { lang: v.lang, moments: Object.fromEntries(ORDER_MOMENTS.map((m) => [m, { ...v.moments[m], since: since(v.moments[m].on, g.orders.moments[m]) }])) as GrowthSettings["orders"]["moments"] } };
    }
    if (part === "tracking") {
      const { facebookToken, tiktokToken, ...v } = value as GrowthInputs["tracking"];
      for (const [p, token] of [["facebook", facebookToken], ["tiktok", tiktokToken]] as const) {
        if (token) await this.vault.put(tx, who.tenantId, TOKEN_OF[p], { token });
        else if (token === null) await this.vault.remove(tx, who.tenantId, TOKEN_OF[p]);
        if (v[p].on && !(await this.vault.get(tx, who.tenantId, TOKEN_OF[p]))) throw new AppError("validation_failed", "Add the access token first.", [{ path: `${p}Token`, message: "missing" }]);
      }
      const pixel = ((await tx.storefront.findFirst({ select: { settings: true } }))?.settings as StoreSettings | undefined)?.pixelId;
      if (v.facebook.on && !pixel) throw new AppError("validation_failed", "Add the Facebook Pixel ID in the store settings first.", [{ path: "pixelId", message: "wrong" }]);
      if (v.tiktok.on && !v.tiktokPixelId) throw new AppError("validation_failed", "Add the TikTok pixel ID first.", [{ path: "tiktokPixelId", message: "wrong" }]);
      return { ...g, tracking: v };
    }
    if (part === "wallet") {
      const v = value as GrowthInputs["wallet"];
      if ((v.full || v.delivery) && !walletNumbers(await readSettings(tx, who.tenantId)).length) throw new AppError("validation_failed", "Add your bKash, Nagad or Rocket number under Payment methods first.", { reason: "no_wallet" });
      return { ...g, wallet: v };
    }
    if (part === "channels") {
      const v = value as GrowthInputs["channels"], t = ((await tx.whatsappAccount.findFirst({ select: { templates: true } }))?.templates ?? {}) as WaTemplates;
      const missing = (Object.keys(v.channels) as (keyof typeof v.channels)[]).find((u) => v.channels[u] === "whatsapp" && !t[u]);
      if (missing) throw new AppError("validation_failed", "Connect WhatsApp and set the template of this message first.", [{ path: `channels.${missing}`, message: "template" }]);
      return { ...g, channels: v.channels, smsFallback: v.smsFallback };
    }
    return { ...g, reviews: value as GrowthInputs["reviews"] };
  }

  // ── the shop's WhatsApp number ────────────────────────────────────────────────────────
  /** Asks Meta with the keys first, outside the transaction: only a number that answers is stored. */
  async connect(who: Who, slug: string, i: WhatsappConnectInput): Promise<GrowthView> {
    const old = await this.db.run((tx) => this.vault.get<WaKeys>(tx, who.tenantId, WA_SECRET));
    const accessToken = i.accessToken ?? old?.accessToken, appSecret = i.appSecret ?? old?.appSecret;
    if (!accessToken || !appSecret) throw new AppError("validation_failed", "The access token and the app secret are needed.", [{ path: accessToken ? "appSecret" : "accessToken", message: "missing" }]);
    let number: string | null;
    try {
      number = await this.whatsapp.number(i.phoneNumberId, accessToken);
    } catch (e) {
      throw e instanceof MetaError ? new AppError(e.retry ? "unavailable" : "validation_failed", e.message, { reason: "meta" }) : e;
    }
    const fresh = old?.verifyToken ? undefined : secret(), keys: WaKeys = { accessToken, appSecret, verifyToken: old?.verifyToken ?? fresh! };
    return this.db.run(async (tx) => {
      const at = { phoneNumberId: i.phoneNumberId, businessId: i.businessId, number, problem: null };
      await tx.whatsappAccount.upsert({ where: { tenantId: who.tenantId }, create: { tenantId: who.tenantId, ...at, hookToken: secret() }, update: { ...at, connectedAt: new Date() } });
      await this.vault.put(tx, who.tenantId, WA_SECRET, keys);
      await auditAs(tx, who, "whatsapp.connect", "whatsapp:number");
      return this.read(tx, who, slug, fresh);
    });
  }
  /** A new word for Meta's webhook form; the old one stops working. */
  newVerifyToken(who: Who, slug: string): Promise<GrowthView> {
    return this.db.run(async (tx) => {
      const keys = await this.vault.get<WaKeys>(tx, who.tenantId, WA_SECRET), verifyToken = secret();
      if (!keys) throw new AppError("not_found", "WhatsApp isn't connected.");
      await this.vault.put(tx, who.tenantId, WA_SECRET, { ...keys, verifyToken });
      await auditAs(tx, who, "whatsapp.verify_token", "whatsapp:number");
      return this.read(tx, who, slug, verifyToken);
    });
  }
  templates(who: Who, slug: string, i: WhatsappTemplatesInput): Promise<GrowthView> {
    return this.db.run(async (tx) => {
      const { count } = await tx.whatsappAccount.updateMany({ data: { templates: i.templates as unknown as JsonInput } });
      if (!count) throw new AppError("not_found", "WhatsApp isn't connected.");
      await this.toSms(tx, who, (u) => !i.templates[u]);
      await auditAs(tx, who, "whatsapp.templates", "whatsapp:number");
      return this.read(tx, who, slug);
    });
  }
  disconnect(who: Who, slug: string): Promise<GrowthView> {
    return this.db.run(async (tx) => {
      await tx.whatsappAccount.deleteMany();
      await this.vault.remove(tx, who.tenantId, WA_SECRET);
      await this.toSms(tx, who, () => true);
      await auditAs(tx, who, "whatsapp.disconnect", "whatsapp:number");
      return this.read(tx, who, slug);
    });
  }
  /** Messages that can't go over WhatsApp any more go by SMS again. */
  private async toSms(tx: Tx, who: Who, which: (use: keyof GrowthSettings["channels"]) => boolean): Promise<void> {
    const row = await tx.growthSettings.findFirst();
    if (!row) return;
    const g = readGrowthDoc(row.doc), channels = Object.fromEntries(Object.entries(g.channels).map(([u, c]) => [u, which(u as keyof typeof g.channels) ? "sms" : c]));
    if (JSON.stringify(channels) !== JSON.stringify(g.channels)) await tx.growthSettings.update({ where: { tenantId: who.tenantId }, data: { doc: { ...g, channels } as unknown as JsonInput, version: row.version + 1 } });
  }
}
