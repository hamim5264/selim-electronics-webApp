import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { NoticePage, NoticeQuery, NoticeRead, NoticeView, PushTokenInput } from "@devengine/contracts/notices";
import { LIMITS, LIMITS_BN, LIMIT_KEYS, UNLIMITED } from "@devengine/core/entitlements/catalogue";
import { BILLING_NOTICE, DATA_NOTICE, NOTICE_KINDS, SUPPORT_NOTICE, audienceOf, khataDueNotice, kistiLateNotice, lowStockNotice, noticeAudience, noticeOn, usageNotice, type AnyNoticeKind, type NoticeKind, type NoticePrefs, type NoticeText } from "@devengine/core/notices";
import { dhakaDay } from "@devengine/core/time";
import { sha256 } from "../../common/crypto/tokens.js";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, afterCommit, type Tx } from "../../db/tenant-db.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { SMS_SENDER, type SmsSender } from "../auth/sms.js";
import { khataAges } from "../khata/ageing.js";
import { Messages } from "../khata/messages.service.js";
import { Live } from "../live/live.module.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { PUSH, type PushSender } from "../messaging/push.js";
import { bySystem } from "../money/ledgers.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService, type TenantState } from "../tenancy/entitlements.service.js";
import { People } from "../tenancy/people.js";
import { permissionsOf } from "../tenancy/tenant.guard.js";
import type { Who } from "../tenancy/who.js";
import { brandShort } from "../../common/brand.js";

const DAY_MS = 86_400_000;
const KEEP_DAYS = 90;
const FOR_OWNER: NoticePrefs["rules"][NoticeKind] = { to: ["owner"], channels: ["in_app", "sms", "email", "push"] };
const FOR_ASKER: NoticePrefs["rules"][NoticeKind] = { to: ["owner"], channels: ["in_app", "email", "push"] };
/** A notice that is older than this isn't sent any more: yesterday's text message helps nobody. */
const SEND_WITHIN_MS = 12 * 3600_000;

type Row = NonNullable<Awaited<ReturnType<Tx["notice"]["findFirst"]>>>;
const view = (n: Row & { reads: { at: Date }[] }): NoticeView => ({
  id: n.id, key: n.key, kind: n.kind as AnyNoticeKind, title: n.title, titleBn: n.titleBn, body: n.body, bodyBn: n.bodyBn, link: n.link, at: n.at.toISOString(), readAt: n.reads[0]?.at.toISOString() ?? null,
});
const who2audience = (w: Pick<Who, "isOwner" | "roleId" | "can">) => audienceOf({ owner: w.isOwner, roleId: w.roleId, can: w.can });

/**
 * The notification centre. `raise` writes a notice in the transaction of what happened; open pages hear of it after the
 * commit, and SMS, email and push go out from a job. `key` makes one event one notice, however often it is raised.
 */
@Injectable()
export class Notices {
  private readonly log = new Logger("Notices");
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(Live) private readonly live: Live, @Inject(ShopQueue) private readonly queue: ShopQueue, @Inject(Messages) private readonly messages: Messages,
    @Inject(MAILER) private readonly mailer: Mailer, @Inject(PUSH) private readonly push: PushSender, @Inject(People) private readonly people: People, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ENV) private readonly env: Env,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
  ) {}

  /** `make` gets the shop's rules and may return null: nothing to tell. */
  async raise(tx: Tx, tenantId: string, make: NoticeText | ((prefs: NoticePrefs) => NoticeText | null), o: { branchId?: string | null; now?: Date; /** for this person, whatever their role is told */ toUserId?: string } = {}): Promise<boolean> {
    const prefs = (await readSettings(tx, tenantId)).notifications.value.notify;
    const n = typeof make === "function" ? make(prefs) : make;
    if (!n || !noticeOn(prefs, n.kind)) return false;
    const id = newId(), away = n.kind === BILLING_NOTICE || n.kind === SUPPORT_NOTICE || n.kind === DATA_NOTICE || prefs.rules[n.kind].channels.some((c) => c !== "in_app");
    const at = o.now ?? new Date();
    const { count } = await tx.notice.createMany({ data: [{ id, tenantId, ...n, branchId: o.branchId ?? null, toUserId: o.toUserId ?? null, at, sentAt: away ? null : at }], skipDuplicates: true });
    if (!count) return false;
    afterCommit(tx, () => {
      this.live.tell(tenantId, { type: "notice.created", id, kind: n.kind, branchId: o.branchId ?? null });
      // If the queue is away, the scan sends it within a quarter of an hour.
      if (away) void this.queue.add("notice.send", { tenantId, id }).catch(() => undefined);
    });
    return true;
  }

  // ── reading ───────────────────────────────────────────────────────────────────────────
  list(who: Who, q: NoticeQuery): Promise<NoticePage> {
    return this.db.run(async (tx) => {
      const where = await this.mine(tx, who);
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await tx.notice.findMany({
        where: { AND: [where, ...(after ? [{ OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] }] : [])] }, include: { reads: { where: { memberId: who.memberId || NOBODY }, select: { at: true } } }, orderBy: [{ at: "desc" }, { id: "desc" }], take: q.limit + 1,
      });
      const page = rows.slice(0, q.limit), last = page[page.length - 1];
      return { items: page.map(view), nextCursor: rows.length > q.limit ? timeCursor(last.at, last.id) : null, unread: await tx.notice.count({ where: { AND: [where, { reads: { none: { memberId: who.memberId || NOBODY } } }] } }) };
    });
  }

  /** How many this person hasn't read, in the caller's transaction (the list of all their shops). */
  unread = async (tx: Tx, who: Who): Promise<number> => tx.notice.count({ where: { AND: [await this.mine(tx, who), { reads: { none: { memberId: who.memberId || NOBODY } } }] } });

  /** Support looks, but doesn't mark anything as read for the shop's people. */
  async read(who: Who, i: NoticeRead): Promise<void> {
    if (!who.memberId) return;
    await this.db.run(async (tx) => {
      const where = await this.mine(tx, who);
      const rows = await tx.notice.findMany({ where: { AND: [where, { reads: { none: { memberId: who.memberId } } }, ...(i.ids === "all" ? [] : [{ id: { in: i.ids } }])] }, select: { id: true }, orderBy: { at: "desc" }, take: 2000 });
      await tx.noticeRead.createMany({ data: rows.map((r) => ({ tenantId: who.tenantId, noticeId: r.id, memberId: who.memberId })), skipDuplicates: true });
    });
  }

  /** What this person is told: the kinds their role hears of, at the branches they work at, and what is for them alone. */
  private async mine(tx: Tx, who: Who): Promise<object> {
    const audience = who2audience(who);
    if (audience === "none") return { toUserId: who.userId };
    const prefs = (await readSettings(tx, who.tenantId)).notifications.value.notify;
    return { OR: [{ toUserId: who.userId }, { kind: { in: [...NOTICE_KINDS, BILLING_NOTICE, SUPPORT_NOTICE, DATA_NOTICE].filter((k) => noticeAudience(prefs, k as AnyNoticeKind, audience)) }, ...(who.branchIds ? { OR: [{ branchId: null }, { branchId: { in: who.branchIds } }] } : {}) }] };
  }

  // ── push tokens ───────────────────────────────────────────────────────────────────────
  async savePush(who: Who, i: PushTokenInput): Promise<void> {
    if (!who.memberId) throw new AppError("forbidden", "Support can't do this.", { reason: "support_not_allowed" });
    const tokenHash = sha256(i.token);
    await this.db.run(async (tx) => {
      await tx.pushToken.upsert({ where: { tenantId_tokenHash: { tenantId: who.tenantId, tokenHash } }, create: { tenantId: who.tenantId, tokenHash, memberId: who.memberId, token: i.token, platform: i.platform }, update: { memberId: who.memberId, platform: i.platform, seenAt: new Date() } });
      const old = await tx.pushToken.findMany({ where: { memberId: who.memberId }, orderBy: { seenAt: "desc" }, skip: 10, select: { tokenHash: true } });
      if (old.length) await tx.pushToken.deleteMany({ where: { tokenHash: { in: old.map((o) => o.tokenHash) } } });
    });
  }
  async dropPush(who: Who, token: string): Promise<void> {
    await this.db.run((tx) => tx.pushToken.deleteMany({ where: { tokenHash: sha256(token), memberId: who.memberId || NOBODY } }));
  }

  // ── sending ───────────────────────────────────────────────────────────────────────────
  /** SMS, email and push for one notice. Claimed first: the job and the scan can't both send it. */
  async send(tenantId: string, id: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now);
    const found = await this.db.runAs(tenantId, async (tx) => {
      const { count } = await tx.notice.updateMany({ where: { id, sentAt: null }, data: { sentAt: now } });
      if (!count) return null;
      const n = await tx.notice.findFirstOrThrow({ where: { id } });
      if (now.getTime() - n.at.getTime() > SEND_WITHIN_MS || (state.effective.mode === "locked" && n.kind !== BILLING_NOTICE && n.kind !== SUPPORT_NOTICE && n.kind !== DATA_NOTICE)) return null;
      const settings = await readSettings(tx, tenantId), rule = settings.notifications.value.notify.rules[n.kind as NoticeKind] ?? (n.kind === BILLING_NOTICE ? FOR_OWNER : n.kind === SUPPORT_NOTICE || n.kind === DATA_NOTICE ? FOR_ASKER : undefined);
      const everybody = await tx.tenantMember.findMany({ where: { status: "active" }, include: { pushTokens: true } });
      // Somebody who left since gets nothing; then it is the owner's.
      const asker = n.toUserId ? everybody.filter((m) => m.userId === n.toUserId) : [];
      const members = asker.length ? asker : everybody.filter((m) => {
        const perms = permissionsOf(m, state.roles);
        const audience = audienceOf({ owner: m.isOwner, roleId: m.roleId, can: (p) => perms === "all" || perms.includes(p) });
        return audience !== "none" && rule?.to.includes(audience) && (!n.branchId || !m.branchIds.length || m.branchIds.includes(n.branchId));
      });
      return { n, members, settings, channels: rule?.channels ?? [] };
    });
    if (!found || !found.members.length) return 0;
    const { n, members, settings, channels } = found;
    const people = await this.people.find(members.map((m) => m.userId));
    const url = `${this.env.WEB_ORIGIN}/${state.tenant.slug}/admin/${n.link}`, bn = state.tenant.defaultLang === "bn";
    const title = bn ? n.titleBn : n.title, body = bn ? n.bodyBn : n.body;
    let sent = 0;
    const attempt = async (what: string, f: () => Promise<unknown>) => {
      try {
        await f();
        sent++;
      } catch (err) {
        this.log.warn({ tenantId, noticeId: id, what, err: (err as Error).name }, "a notice could not be sent");
        noteProblem({ source: "job", place: `notice.send (${what})`, err, tenantId });
      }
    };
    if (channels.includes("sms") && n.kind === BILLING_NOTICE) {
      // DevEngine's own message about its bill: it costs the shop none of its SMS.
      for (const m of members) {
        const phone = people.get(m.userId)?.phone;
        if (phone) await attempt("sms", () => this.sms.send(phone, `${body} ${url}`, "notice", `${id}-${m.id}`));
      }
    } else if (channels.includes("sms")) {
      const max = state.effective.limits["limit.sms_month"] ?? 0;
      const text = `${settings.business.value.nameEn}: ${title}. ${body}`.slice(0, 300);
      const queued = await this.db.runAs(tenantId, async (tx) => {
        const ids: string[] = [];
        for (const m of members) {
          const phone = people.get(m.userId)?.phone;
          if (phone) {
            const r = await this.messages.queue(tx, bySystem(tenantId), { channel: "sms", to: phone, kind: "notice", body: text }, { limit: max === UNLIMITED ? undefined : max, quiet: settings.khata.value.khata, now });
            if (r.status === "queued") ids.push(r.id);
          }
        }
        return ids;
      });
      for (const q of queued) await attempt("sms", () => this.messages.deliver(tenantId, q));
    }
    if (channels.includes("email")) {
      for (const m of members) {
        const to = people.get(m.userId)?.email;
        if (to) await attempt("email", () => this.mailer.send({ to, subject: `${n.kind === BILLING_NOTICE || n.kind === SUPPORT_NOTICE || n.kind === DATA_NOTICE ? brandShort() : settings.business.value.nameEn}: ${title}`, text: `${title}\n${body}`, link: { href: url, label: bn ? "দেখুন" : "Open" } }, `${id}-${m.id}`));
      }
    }
    if (channels.includes("push")) {
      for (const t of members.flatMap((m) => m.pushTokens)) {
        await attempt("push", async () => {
          if ((await this.push.send(t.token, { title, body, url })) === "gone") await this.db.runAs(tenantId, (tx) => tx.pushToken.deleteMany({ where: { tokenHash: t.tokenHash } }));
        });
      }
    }
    return sent;
  }

  // ── notify.scan ───────────────────────────────────────────────────────────────────────
  /** Every 15 minutes: what no single action causes (low stock, overdue khata, plan limits), what wasn't sent yet, and clearing up. */
  async scan(tenantId: string, now = new Date()): Promise<number> {
    const state = await this.entitlements.load(tenantId, now);
    let n = 0;
    if (state.effective.mode !== "locked") {
      await this.db.runAs(tenantId, async (tx) => {
        const prefs = (await readSettings(tx, tenantId)).notifications.value.notify;
        const add = async (t: NoticeText | null) => { if (t && (await this.raise(tx, tenantId, t, { now }))) n++; };
        if (noticeOn(prefs, "low_stock")) await add(await this.lowStock(tx, now));
        if (noticeOn(prefs, "khata_due") && state.effective.features.has("khata.core")) await add(await this.overdue(tx, tenantId, now));
        if (noticeOn(prefs, "khata_due") && state.effective.features.has("sales.installments")) await add(await this.kistiLate(tx, now));
        if (noticeOn(prefs, "plan_usage")) for (const u of nearLimits(state)) await add(usageNotice(u, now));
      }, { timeout: 60_000 });
    }
    const waiting = await this.db.runAs(tenantId, async (tx) => {
      await tx.notice.deleteMany({ where: { at: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } } });
      return tx.notice.findMany({ where: { sentAt: null, at: { lt: new Date(now.getTime() - 120_000) } }, select: { id: true }, orderBy: { at: "asc" }, take: 100 });
    });
    for (const w of waiting) await this.send(tenantId, w.id, now);
    return n;
  }

  private async lowStock(tx: Tx, now: Date): Promise<NoticeText | null> {
    const rows = await tx.$queryRaw<{ name_en: string; name_bn: string | null; total: number }[]>`
      select p.name_en, p.name_bn, count(*) over ()::int as total from products p left join stock_levels l on l.product_id = p.id
       where p.archived_at is null and p.track_stock and p.kind not in ('variant_parent', 'bundle', 'service') and p.reorder_level > 0
       group by p.id, p.name_en, p.name_bn, p.reorder_level having coalesce(sum(l.on_hand), 0) <= p.reorder_level order by p.name_en limit 3`;
    return rows.length ? lowStockNotice(rows[0].total, rows.map((r) => ({ en: r.name_en, bn: r.name_bn })), now) : null;
  }

  private async kistiLate(tx: Tx, now: Date): Promise<NoticeText | null> {
    const [r] = await tx.$queryRaw<{ n: number; late: bigint }[]>`
      select count(*)::int as n, coalesce(sum(least(d.before, k.principal + k.charge - k.returned) - k.paid), 0)::bigint as late
        from kisti_plans k cross join lateral (select sum(amount) as before from kisti_dues where tenant_id = k.tenant_id and plan_id = k.id and due_on < ${dhakaDay(now)}::date) d
       where k.status = 'running' and k.next_due < ${dhakaDay(now)}::date`;
    return r.n ? kistiLateNotice(r.n, Number(r.late), now) : null;
  }

  private async overdue(tx: Tx, tenantId: string, now: Date): Promise<NoticeText | null> {
    const { overdueDays } = (await readSettings(tx, tenantId)).khata.value.khata;
    const owing = await tx.customerBalance.findMany({ where: { due: { gt: 0 } }, select: { customerId: true, due: true }, take: 10_000 });
    const ages = await khataAges(tx, owing.map((o) => o.customerId));
    const late = owing.filter((o) => (ages.get(o.customerId)?.ageing.oldestDays ?? 0) >= overdueDays);
    return late.length ? khataDueNotice(late.length, late.reduce((s, o) => s + Number(o.due), 0), overdueDays, now) : null;
  }
}
const NOBODY = "00000000-0000-0000-0000-000000000000";

/** Plan limits with at least 80% used. A limit of 0 is something the plan doesn't have. */
const nearLimits = (state: TenantState) => LIMIT_KEYS.flatMap((key) => {
  const max = state.effective.limits[key] ?? 0, used = state.usage[key] ?? 0;
  return max !== UNLIMITED && max > 0 && used >= max * 0.8 ? [{ key, label: LIMITS[key].label, labelBn: LIMITS_BN[key], used, max }] : [];
});
