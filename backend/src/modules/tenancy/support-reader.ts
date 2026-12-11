import { Inject, Injectable } from "@nestjs/common";
import type { SupportSessionView } from "@devengine/contracts/access";
import { TenantDb } from "../../db/tenant-db.js";
import { supportView } from "../access/support-view.js";

/** The shop's open support session (requested, or active and not yet over), for /context. */
@Injectable()
export class SupportReader {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  async open(): Promise<SupportSessionView | null> {
    const rows = await this.db.run((tx) =>
      tx.supportSession.findMany({ where: { status: { in: ["requested", "active"] } }, orderBy: { requestedAt: "desc" }, take: 5 }),
    );
    const now = Date.now();
    return rows.map((r) => supportView(r, now)).find((v) => v.status === "requested" || v.status === "active") ?? null;
  }
}
