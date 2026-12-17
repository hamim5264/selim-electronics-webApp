import { Inject, Injectable } from "@nestjs/common";
import type { EnquiryChange, EnquiryList, EnquirySent, EnquiryStatus } from "@devengine/contracts/enquiries";
import { enquiryNotice } from "@devengine/core/notices";
import { AppError } from "../../common/errors/app-error.js";
import { TenantDb } from "../../db/tenant-db.js";
import { Notices } from "../notices/notices.service.js";
import { auditAs, type Who } from "../tenancy/who.js";
import type { StoreVisit } from "./store-guard.js";

const SHOWN = 200;
/** What people write to a shop from its website, and what the shop did about it. */
@Injectable()
export class EnquiriesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(Notices) private readonly notices: Notices) {}

  take(v: StoreVisit, i: EnquirySent): Promise<void> {
    return this.db.run(async (tx) => {
      const { site: _, date, ...row } = i;
      const { count } = await tx.storeEnquiry.createMany({ data: [{ ...row, date: date ? new Date(`${date}T00:00:00Z`) : null, tenantId: v.tenantId }], skipDuplicates: true });
      if (count) await this.notices.raise(tx, v.tenantId, enquiryNotice({ id: i.id, name: i.name, phone: i.phone, about: i.about || i.topic }));
    });
  }

  list(status: EnquiryStatus): Promise<EnquiryList> {
    return this.db.run(async (tx) => {
      const counts: EnquiryList["counts"] = { new: 0, contacted: 0, closed: 0 };
      for (const g of await tx.storeEnquiry.groupBy({ by: ["status"], _count: true })) counts[g.status as EnquiryStatus] = g._count;
      const rows = await tx.storeEnquiry.findMany({ where: { status }, orderBy: [{ at: "desc" }, { id: "desc" }], take: SHOWN });
      return { counts, items: rows.map(({ tenantId: _, byName, date, at, ...r }) => ({ ...r, status, date: date?.toISOString().slice(0, 10) ?? null, at: at.toISOString(), by: byName })) };
    });
  }

  change(who: Who, id: string, i: EnquiryChange): Promise<void> {
    return this.db.run(async (tx) => {
      const old = await tx.storeEnquiry.findFirst({ where: { id } });
      if (!old) throw new AppError("not_found", "Message not found.");
      await tx.storeEnquiry.updateMany({ where: { id }, data: { status: i.status, note: i.note, byName: who.name } });
      if (old.status !== i.status) await auditAs(tx, who, `enquiry.${i.status}`, `enquiry:${id}`);
    });
  }
}
