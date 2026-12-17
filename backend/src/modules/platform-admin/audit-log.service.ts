import { Inject, Injectable } from "@nestjs/common";
import type { AuditPage, AuditQuery } from "@devengine/contracts/shop-care";
import { AUDIT_GROUPS } from "@devengine/core/platform/audit";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { isUuid } from "../../common/ids.js";
import { PlatformDb } from "../../db/platform-db.js";
import { sql, type Sql } from "../../db/sql.js";
import { applicationNames, auditView, staffNames } from "./audit-view.js";

type Row = { id: string; at: Date; tenantId: string | null; actorKind: string; actorId: string | null; action: string; target: string | null; details: unknown };

/** The group of a line, as auditGroup() in @devengine/core works it out: the first prefix that fits. */
const GROUP: Sql = AUDIT_GROUPS.reduceRight<Sql>((rest, [prefix, group]) => sql`case when starts_with(action, ${prefix}) then ${group} else ${rest} end`, sql`case when tenant_id is null then 'settings' else 'tenant' end`);

/** The whole audit log, a page at a time, newest first. Everybody on the team may read it. */
@Injectable()
export class AuditLogService {
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb) {}

  page(q: AuditQuery): Promise<AuditPage> {
    return this.db.run("audit.read", async (tx) => {
      const staff = await tx.platformUser.findMany({ select: { id: true, name: true, role: true } });
      const where: Sql[] = [sql`true`];
      if (q.tenantId) where.push(sql`tenant_id = ${q.tenantId}::uuid`);
      if (q.from) where.push(sql`at >= ${new Date(q.from)}`);
      if (q.to) where.push(sql`at < ${new Date(q.to)}`);
      if (q.group) where.push(sql`${GROUP} = ${q.group}`);
      if (q.actor === "system") where.push(sql`actor_kind = 'system'`);
      else if (q.actor === "shop") where.push(sql`actor_kind in ('user', 'member')`);
      else if (q.actor && isUuid(q.actor)) where.push(sql`actor_kind in ('platform', 'support') and actor_id = ${q.actor}`);
      else if (q.actor) throw new AppError("validation_failed", "Unknown person.", [{ path: "actor", message: "unknown" }]);
      if (q.q) {
        const like = `%${q.q.replace(/[\\%_]/g, "\\$&")}%`, people = staff.filter((s) => s.name.toLowerCase().includes(q.q!.toLowerCase())).map((s) => s.id);
        where.push(sql`(action ilike ${like} or target ilike ${like} or details::text ilike ${like} or actor_id = any(${people}::text[]) or tenant_id in (select id from tenants where name_en ilike ${like} or slug ilike ${like}))`);
      }
      const all = where.reduce((a, b) => sql`${a} and ${b}`);
      const c = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await tx.$queryRaw<Row[]>`
        select id, at, tenant_id as "tenantId", actor_kind as "actorKind", actor_id as "actorId", action, target, details from audit_log
         where ${all} ${c ? sql`and (at, id) < (${c.at}, ${c.id}::uuid)` : sql``} order by at desc, id desc limit ${q.limit + 1}`;
      const total = c ? null : (await tx.$queryRaw<{ n: number }[]>`select count(*)::int as n from audit_log where ${all}`)[0].n;
      const names = staffNames(staff), items = rows.slice(0, q.limit), last = items[items.length - 1];
      const apps = await applicationNames(tx, items);
      return { items: items.map((r) => auditView(r, names, apps)), nextCursor: rows.length > q.limit ? timeCursor(last.at, last.id) : null, total };
    }, { timeout: 30_000 });
  }
}
