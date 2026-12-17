import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import { eraseShop } from "../../db/shop-data.js";
import { FileStorage } from "../../storage/storage.js";
import { papersFolder } from "../applications/papers.service.js";

/**
 * The end of a closed shop's data (ADR-011). The database deletes every row the shop stored; then its files go, and what
 * DevEngine itself wrote down about the people behind it. DevEngine's invoices and the audit log stay: the law and
 * the books need them.
 */
@Injectable()
export class ShopEraseService {
  private readonly log = new Logger("ShopErase");
  constructor(@Inject(PlatformDb) private readonly db: PlatformDb, @Inject(FileStorage) private readonly files: FileStorage) {}

  /** Daily: every deletion whose waiting time is over. */
  async runDue(now = new Date()): Promise<number> {
    const due = await this.db.run("shop_erase.due", (tx) => tx.shopDeletion.findMany({ where: { cancelledAt: null, doneAt: null, dueAt: { lte: now } }, select: { shopId: true } }));
    let n = 0;
    for (const d of due) {
      try {
        await this.erase(d.shopId);
        n++;
      } catch (err) {
        this.log.error({ err, tenantId: d.shopId }, "a shop could not be deleted");
        noteProblem({ source: "job", place: "shops.erase", err, tenantId: d.shopId });
        Sentry.captureException(err, { tags: { tenantId: d.shopId, job: "shops.erase" } });
      }
    }
    await this.leftovers();
    return n;
  }

  async erase(shopId: string): Promise<number> {
    const rows = await this.db.run("shop_erase.run", async (tx) => {
      const rows = await eraseShop(tx, shopId);
      await tx.tenant.update({ where: { id: shopId }, data: { logoKey: null, faviconKey: null } });
      await tx.shopNote.updateMany({ where: { shopId }, data: { body: "", archivedAt: new Date() } });
      await tx.platformMessage.updateMany({ where: { shopId }, data: { body: "", link: null } });
      await tx.shopApplication.updateMany({ where: { approvedTenantId: shopId }, data: { ownerName: "", phone: "", email: null, address: null, message: null, details: {}, checklist: {} } });
      await audit(tx, { tenantId: shopId, actorKind: "system", action: "tenant.delete_done", target: `tenant:${shopId}`, details: { summary: "Deleted all data of the shop for good", rows } });
      return rows;
    }, { timeout: 900_000 });
    this.log.log({ tenantId: shopId, rows }, "a shop was deleted");
    return rows;
  }

  /** Files can't be part of the transaction: they go after it, and again the next day if that was cut short. */
  private async leftovers(): Promise<void> {
    const shops = await this.db.run("shop_erase.files", async (tx) => {
      const gone = await tx.tenant.findMany({ where: { erasedAt: { not: null } }, select: { id: true } });
      return { ids: gone.map((g) => g.id), apps: await tx.shopApplication.findMany({ where: { approvedTenantId: { in: gone.map((g) => g.id) }, files: { some: {} } }, select: { id: true } }) };
    });
    for (const id of shops.ids) await this.files.removeAll(id);
    for (const a of shops.apps) {
      await this.files.removeAll(papersFolder(a.id));
      await this.db.run("shop_erase.papers", (tx) => tx.applicationFile.deleteMany({ where: { applicationId: a.id } }));
    }
  }
}
