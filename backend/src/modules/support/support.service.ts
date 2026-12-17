import { Inject, Injectable } from "@nestjs/common";
import type { TicketCreateInput, TicketView } from "@devengine/contracts/engage";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { audit } from "../../db/audit.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { People } from "../tenancy/people.js";
import { WITH_MESSAGES, authorsOf, replyDue, ticketView, type TicketRow } from "./ticket-view.js";

/** The person asking, and whether they see every ticket of the shop or only their own. */
export type Asker = { userId: string; name: string; seesAll: boolean; prioritySupport: boolean };

/** Help & support, the shop's side: open a ticket, read the answers, write back, close it. */
@Injectable()
export class SupportService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(People) private readonly people: People,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async list(who: Asker): Promise<TicketView[]> {
    return this.views(await this.db.run((tx) =>
       tx.supportTicket.findMany({ where: who.seesAll ? {} : { openedBy: who.userId }, include: WITH_MESSAGES, orderBy: { updatedAt: "desc" }, take: 100 }),
    ));
  }

  async create(who: Asker, input: TicketCreateInput): Promise<TicketView> {
    await this.budget();
    return this.view(await this.db.run(async (tx) => {
      const id = newId();
      const t = await tx.supportTicket.create({
        data: { id, tenantId: this.tenantId(), subject: input.subject, category: input.category, openedBy: who.userId, slaDueAt: replyDue("normal", who.prioritySupport) },
      });
      await this.say(tx, id, who, input.body);
      await this.audit(tx, "ticket.open", id, `SUP-${t.no}`);
      return this.one(tx, id, who);
    }));
  }

  /** A new message puts the ticket back in DevEngine's queue, also when it was solved. */
  async reply(who: Asker, id: string, body: string): Promise<TicketView> {
    await this.budget();
    return this.view(await this.db.run(async (tx) => {
      const t = await this.one(tx, id, who);
      await this.say(tx, id, who, body);
      // Already waiting for us: writing again doesn't push the deadline back.
      const reopened = t.status !== "open" ? { slaDueAt: replyDue(t.priority, who.prioritySupport) } : {};
      await tx.supportTicket.update({ where: { id }, data: { status: "open", solvedAt: null, updatedAt: new Date(), ...reopened } });
      return this.one(tx, id, who);
    }));
  }

  async close(who: Asker, id: string): Promise<TicketView> {
    return this.view(await this.db.run(async (tx) => {
      const t = await this.one(tx, id, who);
      if (t.status === "solved") return t;
      await tx.supportTicket.update({ where: { id }, data: { status: "solved", solvedAt: new Date() } });
      await this.audit(tx, "ticket.close", id, `SUP-${t.no}`);
      return this.one(tx, id, who);
    }));
  }

  private async one(tx: Tx, id: string, who: Asker): Promise<TicketRow> {
    const t = await tx.supportTicket.findFirst({ where: { id, ...(who.seesAll ? {} : { openedBy: who.userId }) }, include: WITH_MESSAGES });
    if (!t) throw new AppError("not_found", "Ticket not found.");
    return t;
  }

  /** Photos of the authors are read apart: a shop's own transaction can't see accounts. */
  private async views(rows: TicketRow[]): Promise<TicketView[]> {
    const photos = await this.people.photos(authorsOf(rows));
    return rows.map((t) => ticketView(t, photos));
  }
  private view = async (t: TicketRow): Promise<TicketView> => (await this.views([t]))[0];

  private async say(tx: Tx, ticketId: string, who: Asker, body: string): Promise<void> {
    await tx.supportMessage.create({ data: { id: newId(), tenantId: this.tenantId(), ticketId, kind: "shop", authorId: who.userId, authorName: who.name, body } });
  }

  private budget(): Promise<void> {
    return this.limiter.hit(`ticket:${this.tenantId()}`, 40, 3600, "Too many messages in the last hour. Please wait a little.");
  }

  private tenantId(): string {
    const id = this.cls.get("tenantId");
    if (!id) throw new Error("no tenant in context");
    return id;
  }

  private audit(tx: Tx, action: string, id: string, number: string): Promise<void> {
    return audit(tx, { tenantId: this.tenantId(), actorKind: "member", actorId: this.cls.get("userId") ?? null, action, target: `ticket:${id}`, details: { number }, requestId: this.cls.getId() });
  }
}
