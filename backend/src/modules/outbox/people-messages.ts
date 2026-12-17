import { noteProblem } from "../../common/errors/problems.js";
import { Global, Inject, Injectable, Logger, Module } from "@nestjs/common";
import type { DeliveryView } from "@devengine/contracts/applications";
import { PEOPLE_TEMPLATE_INFO, fillPeople, type PeopleTemplateId, type PeopleVars } from "@devengine/core/platform/messages";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings } from "../../db/settings.js";
import type { Tx } from "../../db/tenant-db.js";
import { SMS_SENDER, SmsModule, type SmsSender } from "../auth/sms.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { brandShort, brandText } from "../../common/brand.js";

const TRIES = 3;
/** The request that wrote a message sends it at once; the sweep leaves it alone for this long. */
const FRESH_MS = 2 * 60_000;
type Part = DeliveryView["sms"];

export type PeopleMessage = { userId: string; template: PeopleTemplateId; vars: PeopleVars; /** a path of the web app */ link?: string; applicationId?: string; shopId?: string };

/**
 * What DevEngine writes to people about their application, their sign-in or their closed shop, by SMS and email.
 * `write` stores the finished text in the transaction of what happened; `deliver` sends it after the commit, and
 * the sweep tries again what didn't go. "off" says honestly that a service isn't set up or an address is missing.
 */
@Injectable()
export class PeopleMessages {
  private readonly log = new Logger("PeopleMessages");
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(SMS_SENDER) private readonly sms: SmsSender, @Inject(MAILER) private readonly mailer: Mailer, @Inject(ENV) private readonly env: Env) {}

  /** Works in the platform and the sign-in scope. Returns the id for `soon`. */
  async write(tx: Tx, m: PeopleMessage): Promise<string> {
    const settings = await readSettings(tx);
    const user = await tx.user.findUniqueOrThrow({ where: { id: m.userId }, select: { prefs: true } });
    const bn = ((user.prefs as { lang?: string } | null)?.lang ?? settings.general.defaultLang) === "bn";
    const text = settings.messages.find((t) => t.id === m.template)!, info = PEOPLE_TEMPLATE_INFO[m.template], id = newId();
    await tx.platformMessage.createMany({
      data: {
        id, userId: m.userId, applicationId: m.applicationId ?? null, shopId: m.shopId ?? null, template: m.template, subject: bn ? info.subjectBn : info.subject,
        body: fillPeople(brandText(bn ? text.bn : text.en), m.vars), link: m.link ? `${this.env.WEB_ORIGIN}${m.link}` : null,
      },
    });
    return id;
  }

  /** After the commit. Nobody waits for it, and the sweep takes what fails. */
  soon(id: string): void {
    void this.deliver(id).catch((err: Error) => this.log.warn({ messageId: id, err: err.name }, "a message waits for the next round"));
  }

  async deliver(id: string): Promise<void> {
    const m = await this.db.run("messages.claim", async (tx) => {
      const row = await tx.platformMessage.findUnique({ where: { id } });
      if (!row || row.doneAt || row.attempts >= TRIES) return null;
      const { count } = await tx.platformMessage.updateMany({ where: { id, doneAt: null, attempts: row.attempts }, data: { attempts: row.attempts + 1 } });
      const user = await tx.user.findUnique({ where: { id: row.userId }, select: { phone: true, email: true } });
      return count ? { ...row, attempts: row.attempts + 1, to: user } : null;
    });
    if (!m) return;
    const attempt = async (now: Part, address: string | null | undefined, live: boolean, send: (to: string) => Promise<unknown>): Promise<Part> => {
      if (now !== "waiting") return now;
      if (!live || !address) return "off";
      try {
        await send(address);
        return "sent";
      } catch (err) {
        this.log.warn({ messageId: id, err: (err as Error).name }, "a message could not be sent");
        if (m.attempts >= TRIES) noteProblem({ source: "job", place: "messages.sweep", err, tenantId: m.shopId });
        return m.attempts >= TRIES ? "failed" : "waiting";
      }
    };
    const sms = await attempt(m.sms as Part, m.to?.phone, this.sms.live, (to) => this.sms.send(to, m.link ? `${m.body} ${m.link}` : m.body, "notice", id));
    const email = await attempt(m.email as Part, m.to?.email, this.mailer.live, (to) => this.mailer.send({ to, subject: `${brandShort()}: ${m.subject}`, text: m.body, ...(m.link ? { link: { href: m.link, label: `Open ${brandShort()}` } } : {}) }, id));
    await this.db.run("messages.done", (tx) => tx.platformMessage.update({ where: { id }, data: { sms, email, doneAt: sms === "waiting" || email === "waiting" ? null : new Date() } }));
  }

  /** Every five minutes: what the request itself couldn't send. */
  async sweep(now = new Date()): Promise<number> {
    const rows = await this.db.run("messages.sweep", (tx) => tx.platformMessage.findMany({ where: { doneAt: null, attempts: { lt: TRIES }, createdAt: { lt: new Date(now.getTime() - FRESH_MS) } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 200 }));
    for (const r of rows) await this.deliver(r.id);
    return rows.length;
  }
}

export const deliveryView = (m: { template: string; createdAt: Date; sms: string; email: string }): DeliveryView => ({ template: m.template, at: m.createdAt.toISOString(), sms: m.sms as Part, email: m.email as Part });

@Global()
@Module({ imports: [SmsModule], providers: [PeopleMessages], exports: [PeopleMessages] })
export class OutboxModule {}
