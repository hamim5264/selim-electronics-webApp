import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { MessageStatus, MessageView } from "@devengine/contracts/khata";
import { inDnd, nextReminderAt, nextSendTime, renderTemplate, smsSegments, takaText, type QuietHours } from "@devengine/core/khata";
import { randomInt } from "node:crypto";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { SMS_SENDER, type SmsSender } from "../auth/sms.js";
import { bySystem, type By } from "../money/ledgers.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { UNLIMITED } from "@devengine/core/entitlements/catalogue";
import type { WaTemplates, WaUse } from "@devengine/core/growth";
import { TenantVault } from "../couriers/vault.js";
import { readGrowth } from "../growth/settings.js";
import { MetaError, WA_SECRET, WhatsappApi, type Filled, type WaKeys } from "../growth/whatsapp-api.js";
import { lockSms, priceSms, refundSms, smsUsed, takeSms } from "./sms-credit.js";

const DAY_MS = 86_400_000;

type Row = NonNullable<Awaited<ReturnType<Tx["message"]["findFirst"]>>>;
export const messageView = (m: Row): MessageView => ({
  id: m.id, channel: m.channel as MessageView["channel"], to: m.to, customerId: m.customerId, kind: m.kind as MessageView["kind"], body: m.body, segments: m.segments, status: m.status as MessageStatus,
  at: m.at.toISOString(), sendAt: m.sendAt.toISOString(), sentAt: m.sentAt?.toISOString() ?? null, by: m.byName,
});

const TOKEN = "abcdefghjkmnpqrstuvwxyz23456789";
export const newToken = () => Array.from({ length: 24 }, () => TOKEN[randomInt(TOKEN.length)]).join("");

export type Outgoing = { channel: "sms" | "whatsapp"; to: string; kind: MessageView["kind"]; body: string; customer?: { id: string; optInSms: boolean } | null; campaignId?: string };
/** A message that may go over the shop's own WhatsApp number. `use` picks the template, `vars` fill it in. */
export type Automatic = { use: WaUse; to: string; kind: MessageView["kind"]; body: string; vars: Record<string, string>; customer?: Outgoing["customer"] };

/**
 * SMS and WhatsApp messages of a shop. `queue` writes one down in the caller's transaction (with the plan's monthly
 * limit, opt-out and quiet hours applied); `deliver` sends what is queued after that transaction has committed.
 */
@Injectable()
export class Messages {
  private readonly log = new Logger("Messages");
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(SMS_SENDER) private readonly sms: SmsSender, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ENV) private readonly env: Env,
    @Inject(WhatsappApi) private readonly whatsapp: WhatsappApi, @Inject(TenantVault) private readonly vault: TenantVault,
  ) {}

  async queue(tx: Tx, by: By, m: Outgoing, o: { limit: number | undefined; quiet: QuietHours; now?: Date }): Promise<MessageView> {
    const now = o.now ?? new Date();
    const segments = m.channel === "sms" ? smsSegments(m.body) : 0;
    let status: MessageStatus = "sent"; // WhatsApp: it was opened on the person's phone
    let sendAt = now, price: Awaited<ReturnType<typeof priceSms>> = null;
    if (m.channel === "sms") {
      await lockSms(tx, by.tenantId); // one at a time per shop, so two messages can't both take the last one
      if (m.kind === "reminder" && m.customer && !m.customer.optInSms) status = "blocked_opt_out";
      else {
        price = await priceSms(tx, segments, o.limit, now);
        status = !price ? "blocked_limit" : inDnd(now, o.quiet) ? "held_dnd" : "queued";
        if (price) sendAt = nextSendTime(now, o.quiet);
      }
    }
    const row = await tx.message.create({
      data: { id: newId(), ...by, customerId: m.customer?.id ?? null, channel: m.channel, to: m.to, kind: m.kind, body: m.body, segments, campaignId: m.campaignId ?? null, credits: price?.credits ?? 0, status, sendAt, sentAt: status === "sent" ? now : null, at: now },
    });
    if (price) await takeSms(tx, by, row, price.used);
    return messageView(row);
  }

  /**
   * A message the shop lets go out by itself: over its own WhatsApp number when the shop chose that and the template is
   * set up, else by SMS. SMS takes over later too, when WhatsApp says it can't deliver.
   */
  async send(tx: Tx, by: By, m: Automatic, o: { limit: number | undefined; quiet: QuietHours; whatsapp: boolean; now?: Date }): Promise<MessageView> {
    const now = o.now ?? new Date(), g = o.whatsapp ? await readGrowth(tx) : null;
    const at = g?.channels[m.use] === "whatsapp" ? await tx.whatsappAccount.findFirst({ select: { templates: true } }) : null, t = (at?.templates as WaTemplates | undefined)?.[m.use];
    if (!g || !t) return this.queue(tx, by, { channel: "sms", to: m.to, kind: m.kind, body: m.body, customer: m.customer }, o);
    const vars: Record<string, string> = { ...m.vars, message: m.body }, template: Filled = { name: t.name, lang: t.lang, params: t.params.map((p) => vars[p] ?? "") };
    const wait = inDnd(now, o.quiet), stop = m.kind === "reminder" && m.customer && !m.customer.optInSms;
    return messageView(await tx.message.create({
      data: { id: newId(), ...by, customerId: m.customer?.id ?? null, channel: "whatsapp", via: "cloud", template, fallback: g.smsFallback, to: m.to, kind: m.kind, body: m.body, segments: 0, status: stop ? "blocked_opt_out" : wait ? "held_dnd" : "queued", sendAt: nextSendTime(now, o.quiet), at: now },
    }));
  }

  /** Over the shop's own WhatsApp number. `null`: Meta took it. Anything else is what it said. */
  private async overWhatsapp(tenantId: string, m: Row): Promise<string | null> {
    const at = await this.db.runAs(tenantId, async (tx) => ({ a: await tx.whatsappAccount.findFirst(), k: await this.vault.get<WaKeys>(tx, tenantId, WA_SECRET) }));
    if (!at.a || !at.k) return "WhatsApp isn't connected any more.";
    try {
      const providerId = await this.whatsapp.send(at.a.phoneNumberId, at.k.accessToken, m.to, m.template as unknown as Filled);
      await this.db.runAs(tenantId, async (tx) => {
        await tx.message.update({ where: { id: m.id }, data: { providerId } });
        if (at.a!.problem) await tx.whatsappAccount.updateMany({ data: { problem: null } });
      });
      return null;
    } catch (err) {
      const why = err instanceof MetaError ? err.message : "WhatsApp could not be reached.";
      this.log.warn({ tenantId, messageId: m.id, code: err instanceof MetaError ? err.code : undefined }, "WhatsApp message refused");
      await this.db.runAs(tenantId, (tx) => tx.whatsappAccount.updateMany({ data: { problem: why } }));
      return why;
    }
  }

  /** WhatsApp didn't deliver it: an SMS instead, once, when the shop wants that. Safe to repeat. */
  async whatsappFailed(tenantId: string, id: string, now = new Date()): Promise<MessageView | null> {
    const state = await this.entitlements.load(tenantId, now), max = state.effective.limits["limit.sms_month"] ?? 0;
    const sms = await this.db.runAs(tenantId, async (tx) => {
      const { count } = await tx.message.updateMany({ where: { id, via: "cloud", status: { in: ["queued", "sent", "delivered"] } }, data: { status: "failed", sentAt: null } });
      if (!count) return null;
      const m = await tx.message.findFirstOrThrow({ where: { id }, include: { customer: { select: { id: true, optInSms: true } } } });
      if (!m.fallback) return null;
      return this.queue(tx, { tenantId, byId: m.byId, byName: m.byName }, { channel: "sms", to: m.to, kind: m.kind as MessageView["kind"], body: m.body, customer: m.customer }, { limit: max === UNLIMITED ? undefined : max, quiet: (await readSettings(tx, tenantId)).khata.value.khata, now });
    });
    return sms?.status === "queued" ? this.deliver(tenantId, sms.id) : sms;
  }

  /** Sends one queued message. Claimed first: a message is never sent twice, even when the job and a request meet. */
  async deliver(tenantId: string, id: string): Promise<MessageView | null> {
    const claimed = await this.db.runAs(tenantId, async (tx) => {
      const { count } = await tx.message.updateMany({ where: { id, status: { in: ["queued", "held_dnd"] } }, data: { status: "sent", sentAt: new Date() } });
      if (!count) return null;
      const m = await tx.message.findFirst({ where: { id } }), own = await tx.smsSenderName.findFirst({ where: { tenantId, status: "approved" }, select: { providerId: true } });
      return m && { ...m, from: own?.providerId ?? undefined };
    });
    if (!claimed) return null;
    if (claimed.via === "cloud") {
      if ((await this.overWhatsapp(tenantId, claimed)) === null) return messageView(claimed);
      return (await this.whatsappFailed(tenantId, id)) ?? messageView({ ...claimed, status: "failed" });
    }
    try {
      const providerId = await this.sms.send(claimed.to, claimed.body, "notice", claimed.id, claimed.from);
      if (providerId) await this.db.runAs(tenantId, (tx) => tx.message.update({ where: { id }, data: { providerId } }));
      return messageView(claimed);
    } catch (err) {
      this.log.warn({ tenantId, messageId: id, err: (err as Error).name }, "SMS could not be sent");
      noteProblem({ source: "server", place: "SMS of a shop", err, tenantId });
      return messageView(await this.db.runAs(tenantId, async (tx) => (await refundSms(tx, tenantId, id), tx.message.findFirstOrThrow({ where: { id } }))));
    }
  }

  /** sms.reports: what became of messages of the last two days, for a provider that can be asked. One that never arrived costs nothing. */
  async reports(tenantId: string, now = new Date()): Promise<number> {
    const ask = this.sms.report?.bind(this.sms);
    if (!ask) return 0;
    const open = await this.db.runAs(tenantId, (tx) => tx.message.findMany({
      where: { channel: "sms", status: "sent", providerId: { not: null }, sentAt: { gt: new Date(now.getTime() - 2 * DAY_MS), lt: new Date(now.getTime() - 60_000) } }, select: { id: true, providerId: true }, orderBy: { id: "asc" }, take: 200 }));
    let n = 0;
    for (const m of open) {
      const r = await ask(m.providerId!).catch(() => "waiting" as const);
      if (r === "waiting") continue;
      await this.db.runAs(tenantId, async (tx) => {
        if (r === "failed") await refundSms(tx, tenantId, m.id);
        else await tx.message.updateMany({ where: { id: m.id, status: "sent" }, data: { status: "delivered" } });
      });
      n++;
    }
    return n;
  }

  /** messages.dispatch: what the quiet hours held back, and anything a crash left behind. */
  async dispatch(tenantId: string, now = new Date()): Promise<number> {
    const due = await this.db.runAs(tenantId, (tx) =>
      tx.message.findMany({ where: { OR: [{ status: "held_dnd", sendAt: { lte: now } }, { status: "queued", at: { lt: new Date(now.getTime() - 120_000) } }] }, select: { id: true }, orderBy: { id: "asc" }, take: 500 }));
    let n = 0;
    for (const m of due) if ((await this.deliver(tenantId, m.id))?.status === "sent") n++;
    return n;
  }

  /**
   * khata.remind: the scheduled SMS reminders that are due. Customers who have paid up drop out; WhatsApp ones wait in
   * the shop's list, because only a person can send them.
   */
  async remind(tenantId: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now);
    const max = state.effective.limits["limit.sms_month"] ?? 0;
    const on = state.effective.mode === "full" && state.effective.features.has("khata.core") && state.effective.features.has("khata.reminders_sms");
    const ids = await this.db.runAs(tenantId, async (tx) => {
      await tx.$executeRaw`
        update reminders r set active = false, updated_at = now() where active and next_at <= ${now}
           and not exists (select 1 from customer_balances b where b.customer_id = r.customer_id and b.due > 0)`;
      // A new month starts at 0 again.
      await setUsage(tx, tenantId, "limit.sms_month", await smsUsed(tx, now));
      if (!on) return [];
      const settings = await readSettings(tx, tenantId);
      const k = settings.khata.value.khata, shop = settings.business.value;
      const due = await tx.reminder.findMany({ where: { active: true, channel: "sms", nextAt: { lte: now }, customer: { archivedAt: null } }, include: { customer: { include: { balance: true } } }, orderBy: { id: "asc" }, take: 2000 });
      const queued: string[] = [];
      for (const r of due) {
        const by = bySystem(tenantId);
        const token = await this.linkFor(tx, by, r.customerId, k.statementDays, now);
        const vars = { customer: r.customer.nameEn, shop: shop.nameEn, amount: takaText(Number(r.customer.balance?.due ?? 0)), pay_link: `${this.env.WEB_ORIGIN}/${state.tenant.slug}/s/${token}` };
        const m = await this.send(tx, by, { use: "reminder", to: r.customer.phone, kind: "reminder", body: renderTemplate(k.reminderTemplate, vars), vars, customer: r.customer }, { limit: max === UNLIMITED ? undefined : max, quiet: k, now, whatsapp: state.effective.features.has("messages.whatsapp_api") });
        if (m.status === "queued") queued.push(m.id);
        await tx.reminder.update({ where: { id: r.id }, data: { nextAt: nextReminderAt(now, r.everyDays) } });
      }
      return queued;
    }, { timeout: 120_000 });
    for (const id of ids) await this.deliver(tenantId, id);
    return ids.length;
  }

  /** A statement link that still works for a few days, or a new one. */
  async linkFor(tx: Tx, by: By, customerId: string, days: number, now = new Date()): Promise<string> {
    const day = 86_400_000;
    const have = await tx.shareLink.findFirst({ where: { customerId, revokedAt: null, expiresAt: { gt: new Date(now.getTime() + Math.min(3, days / 2) * day) } }, orderBy: { expiresAt: "desc" } });
    if (have) return have.token;
    const token = newToken();
    await tx.shareLink.create({ data: { ...by, token, customerId, expiresAt: new Date(now.getTime() + days * day) } });
    return token;
  }
}
