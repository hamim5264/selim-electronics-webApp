import { Inject, Injectable } from "@nestjs/common";
import type { ShopActivityLine, ShopActivityPage, ShopActivityQuery } from "@devengine/contracts/open-data";
import { SHOWN, areaOf, areaPrefixes, factsOf, type ActivityFacts } from "@devengine/core/activity";
import { brandShort } from "../../common/brand.js";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { People } from "../tenancy/people.js";
import type { Who } from "../tenancy/who.js";

type Line = { id: string; at: Date; actor_kind: string; actor_id: string | null; action: string; target: string | null; details: unknown };
const DAY_MS = 86_400_000;
const start = (day: string) => new Date(`${day}T00:00:00+06:00`);
const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

/** Who did what in the shop, from its audit log: only the facts on a short list, never what else the log holds. */
@Injectable()
export class ActivityService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People) {}

  async list(who: Who, q: ShopActivityQuery): Promise<ShopActivityPage> {
    const members = await this.db.run((tx) => tx.tenantMember.findMany({ select: { userId: true, branchIds: true, isOwner: true }, orderBy: { createdAt: "asc" } }));
    // Somebody who works at some branches sees what people of only those branches did, and what they did themselves.
    const scope = who.branchIds, seen = scope ? members.filter((m) => m.userId === who.userId || (!m.isOwner && m.branchIds.length > 0 && m.branchIds.every((b) => scope.includes(b)))) : members;
    const names = await this.people.names(members.map((m) => m.userId));
    const lines = await this.db.run((tx) => this.find(tx, who, q, scope ? seen.map((m) => m.userId) : null, names));
    const page = lines.slice(0, q.limit), last = page.at(-1);
    const keys = new Map((await this.db.run((tx) => tx.apiKey.findMany({ where: { id: { in: page.flatMap((l) => (l.actor_kind === "system" && l.actor_id ? [l.actor_id] : [])) } }, select: { id: true, name: true } }))).map((k) => [k.id, k.name]));
    return {
      items: page.map((l) => this.view(who, l, names, keys)), nextCursor: lines.length > q.limit && last ? timeCursor(last.at, last.id) : null,
      people: q.cursor ? null : seen.flatMap((m) => (names.get(m.userId) ? [{ id: m.userId, name: names.get(m.userId)! }] : [])),
    };
  }

  private find(tx: Tx, who: Who, q: ShopActivityQuery, only: string[] | null, names: Map<string, string>): Promise<Line[]> {
    const after = q.cursor ? readTimeCursor(q.cursor) : null, kind = q.who === "support" || q.who === "system" ? q.who : null, person = q.who && !kind ? q.who : null;
    const text = q.q ? like(q.q) : null, named = q.q ? [...names].filter(([, n]) => n.toLowerCase().includes(q.q!.toLowerCase())).map(([id]) => id) : [];
    const areas = q.area ? areaPrefixes(q.area).map((p) => `${p.replace(/[\\%_]/g, "\\$&")}%`) : null;
    return tx.$queryRaw<Line[]>`
      select id, at, actor_kind, actor_id, action, target, details from audit_log
       where tenant_id = ${who.tenantId}::uuid
         and (${only}::text[] is null or (actor_kind = 'member' and actor_id = any(${only}::text[])))
         and (${person}::text is null or (actor_kind = 'member' and actor_id = ${person}::text))
         and (${kind}::text is null or (${kind}::text = 'support' and actor_kind = 'support') or (${kind}::text = 'system' and actor_kind in ('system', 'platform')))
         and (${kind}::text = 'support' or action <> 'support.request')
         and (${areas}::text[] is null or action like any(${areas}::text[]))
         and (${q.from ? start(q.from) : null}::timestamptz is null or at >= ${q.from ? start(q.from) : null}::timestamptz)
         and (${q.to ? start(q.to) : null}::timestamptz is null or at < ${q.to ? new Date(start(q.to).getTime() + DAY_MS) : null}::timestamptz)
         and (${text}::text is null or action ilike ${text}::text or (actor_kind = 'member' and actor_id = any(${named}::text[]))
              or exists (select 1 from jsonb_each_text(case when jsonb_typeof(details) = 'object' then details else '{}'::jsonb end) d where d.key = any(${[...SHOWN]}::text[]) and d.value ilike ${text}::text))
         and (${after?.at ?? null}::timestamptz is null or (at, id) < (${after?.at ?? null}::timestamptz, ${after?.id ?? null}::uuid))
       order by at desc, id desc limit ${q.limit + 1}`;
  }

  private view(who: Who, l: Line, names: Map<string, string>, keys: Map<string, string>): ShopActivityLine {
    const key = l.actor_id ? keys.get(l.actor_id) : undefined, kind = key ? "api" : l.actor_kind === "member" || l.actor_kind === "user" ? "member" : (l.actor_kind as "support" | "platform" | "system");
    const facts: ActivityFacts = factsOf(l.action, l.target, l.details), area = areaOf(l.action);
    // Pay is nobody's business here, and what goods cost only theirs who may see it.
    if (area === "staff" || (area === "suppliers" && !who.seesCost)) { delete facts.amount; delete facts.total; delete facts.price; }
    return { id: l.id, at: l.at.toISOString(), kind, who: key ?? (kind === "member" ? (names.get(l.actor_id ?? "") ?? "—") : brandShort()), action: l.action, target: l.target, facts };
  }
}
