import { sql } from "../../db/sql.js";
import { during, here, rows, type Gather } from "./scope.js";

/** What a technician brought in comes from the bills of the jobs they handed over; a voided bill counts for nothing. */
export const SERVICE_FACTS: Pick<Gather, "service-jobs"> = {
  "service-jobs": async (s) => ({
    status: Object.fromEntries((await rows<{ status: string; n: number }>(s.tx, sql`select j.status, count(*)::int as n from service_jobs j where ${during(s, sql`j.created_at`)} and ${here(s, sql`j.branch_id`)} group by 1`)).map((r) => [r.status, r.n])),
    rows: await rows(s.tx, sql`
      with b as (
        select j.id, coalesce(sum(l.total) filter (where p.kind = 'service'), 0)::bigint as service, coalesce(sum(l.total) filter (where p.kind <> 'service'), 0)::bigint as parts
          from service_jobs j join sales x on x.tenant_id = j.tenant_id and x.id = j.bill_sale_id and x.status <> 'void' join sale_lines l on l.tenant_id = x.tenant_id and l.sale_id = x.id join products p on p.tenant_id = l.tenant_id and p.id = l.product_id
         where j.status = 'delivered' and ${during(s, sql`j.closed_at`)} and ${here(s, sql`j.branch_id`)} group by 1)
      select coalesce(max(j.technician_name), '') as name, count(*) filter (where j.status not in ('delivered', 'cancelled'))::int as open, count(*) filter (where j.status = 'delivered' and ${during(s, sql`j.closed_at`)})::int as delivered,
             coalesce(sum(b.service), 0)::bigint as service, coalesce(sum(b.parts), 0)::bigint as parts
        from service_jobs j left join b on b.id = j.id
       where ${here(s, sql`j.branch_id`)} and (j.status not in ('delivered', 'cancelled') or (j.status = 'delivered' and ${during(s, sql`j.closed_at`)})) group by j.technician_id`),
  }),
};
