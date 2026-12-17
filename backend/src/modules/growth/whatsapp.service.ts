import { createHash, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { WhatsappTestInput } from "@devengine/contracts/growth";

import { fillText, type WaTemplates } from "@devengine/core/growth";
import { AppError } from "../../common/errors/app-error.js";
import { TenantDb } from "../../db/tenant-db.js";
import { TenantVault } from "../couriers/vault.js";
import { Messages } from "../khata/messages.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import type { Who } from "../tenancy/who.js";
import { MetaError, WA_SECRET, WhatsappApi, signedByMeta, type WaKeys } from "./whatsapp-api.js";

const digest = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
type Status = { id?: unknown; status?: unknown; errors?: { title?: unknown; message?: unknown; error_data?: { details?: unknown } }[] };
/** The delivery reports in one call from Meta, for this number only. */
export function statusesOf(body: unknown, phoneNumberId: string): { id: string; status: string; error: string | null }[] {
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []), out: { id: string; status: string; error: string | null }[] = [];
  for (const e of list((body as { entry?: unknown })?.entry)) for (const c of list(e?.changes)) {
    const v = c?.value as { metadata?: { phone_number_id?: unknown }; statuses?: unknown } | undefined;
    if (v?.metadata?.phone_number_id !== phoneNumberId) continue;
    for (const s of list(v.statuses) as Status[]) {
      const x = s.errors?.[0], why = x?.error_data?.details ?? x?.message ?? x?.title;
      if (typeof s.id === "string" && typeof s.status === "string") out.push({ id: s.id, status: s.status, error: typeof why === "string" ? why.slice(0, 300) : null });
    }
  }
  return out;
}

/** What Meta tells about the shop's own number, and a test message. */
@Injectable()
export class WhatsappService {
  private readonly log = new Logger("Whatsapp");
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(TenantVault) private readonly vault: TenantVault, @Inject(Messages) private readonly messages: Messages, @Inject(WhatsappApi) private readonly api: WhatsappApi) {}

  private async account(token: string) {
    const tenantId = /^[\w-]{20,100}$/.test(token) ? await this.shops.byWhatsapp(token) : null;
    const at = tenantId ? await this.db.runAs(tenantId, async (tx) => ({ a: await tx.whatsappAccount.findFirst(), k: await this.vault.get<WaKeys>(tx, tenantId, WA_SECRET) })) : null;
    if (!tenantId || !at?.a || !at.k) throw new AppError("not_found", "Unknown address.");
    return { tenantId, account: at.a, keys: at.k };
  }

  /** Meta asks once, when the shop types the address in. The answer is its own word. */
  async verify(token: string, mode: string, word: string, challenge: string): Promise<string> {
    const { keys } = await this.account(token);
    if (mode !== "subscribe" || !word || !same(word, keys.verifyToken)) throw new AppError("forbidden", "Wrong verify token.");
    return challenge;
  }

  async receive(token: string, raw: Buffer, signature: unknown): Promise<void> {
    const { tenantId, account, keys } = await this.account(token);
    if (!signedByMeta(raw, signature, keys.appSecret)) throw new AppError("unauthenticated", "Wrong signature.");
    let body: unknown;
    try { body = JSON.parse(raw.toString("utf8")); } catch { throw new AppError("validation_failed", "The body isn't JSON."); }
    for (const s of statusesOf(body, account.phoneNumberId)) {
      // The same report may come twice or late: each step only moves a message forward.
      if (s.status === "delivered" || s.status === "read" || s.status === "played") await this.db.runAs(tenantId, (tx) => tx.message.updateMany({ where: { providerId: s.id, via: "cloud", status: "sent" }, data: { status: "delivered" } }));
      else if (s.status === "failed") {
        const m = await this.db.runAs(tenantId, (tx) => tx.message.findFirst({ where: { providerId: s.id, via: "cloud", status: "sent" }, select: { id: true } }));
        if (!m) continue;
        await this.messages.whatsappFailed(tenantId, m.id);
        if (s.error) await this.db.runAs(tenantId, (tx) => tx.whatsappAccount.updateMany({ data: { problem: s.error } }));
      }
    }
    await this.db.runAs(tenantId, (tx) => tx.whatsappAccount.updateMany({ data: { heardAt: new Date() } }));
    this.log.debug({ tenantId }, "WhatsApp report");
  }

  /** One message with the template and made-up words. It tells right away what Meta says. */
  async test(who: Who, i: WhatsappTestInput): Promise<{ ok: true }> {
    const at = await this.db.run(async (tx) => ({ a: await tx.whatsappAccount.findFirst(), k: await this.vault.get<WaKeys>(tx, who.tenantId, WA_SECRET), shop: (await readSettings(tx, who.tenantId)).business.value.nameEn }));
    const t = at.a && (at.a.templates as WaTemplates)[i.use];
    if (!at.a || !at.k) throw new AppError("not_found", "WhatsApp isn't connected.");
    if (!t) throw new AppError("validation_failed", "Set the template of this message first.");
    const vars: Record<string, string> = { customer: who.name, shop: at.shop, message: fillText("{shop}: this is a test message.", { shop: at.shop }), order: "TEST-1", amount: "Tk 100", courier: "our courier", tracking: "", pay_link: "" };
    try {
      await this.api.send(at.a.phoneNumberId, at.k.accessToken, `+88${i.to}`, { name: t.name, lang: t.lang, params: t.params.map((p) => vars[p] ?? "") });
    } catch (e) {
      throw e instanceof MetaError ? new AppError(e.retry ? "unavailable" : "validation_failed", e.message, { reason: "meta" }) : e;
    }
    await this.db.run((tx) => tx.whatsappAccount.updateMany({ data: { problem: null } }));
    return { ok: true };
  }
}
