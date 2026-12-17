import { Inject, Injectable, Logger } from "@nestjs/common";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb } from "../../db/tenant-db.js";
import { FileStorage } from "../../storage/storage.js";
import { dataPicture, pictureKey, putPicture } from "../files/pictures.js";
import { readSettings } from "./shop-settings.service.js";

/**
 * The public copies of a shop's logo and tab icon. The shop's settings keep the pictures themselves, so receipts print
 * without a connection; everything that shows them to others uses these files. Their names come from the picture, so
 * doing it twice changes nothing.
 */
@Injectable()
export class ShopBrand {
  private readonly log = new Logger("ShopBrand");
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(PlatformDb) private readonly platform: PlatformDb, @Inject(FileStorage) private readonly files: FileStorage) {}

  /** Makes the files say what the settings say. True when something changed. */
  async publish(tenantId: string): Promise<boolean> {
    const { logo, favicon, row } = await this.db.runAs(tenantId, async (tx) => {
      const b = (await readSettings(tx, tenantId)).business.value;
      return { logo: dataPicture(b.logo), favicon: dataPicture(b.favicon), row: await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { logoKey: true, faviconKey: true } }) };
    });
    const logoKey = logo && pictureKey(tenantId, logo.id, "logo"), faviconKey = favicon && pictureKey(tenantId, favicon.id, "icon");
    if (logoKey === row.logoKey && faviconKey === row.faviconKey) return false;
    if (logo && logoKey !== row.logoKey) await putPicture(this.files, tenantId, logo.bytes, "logo", logo.id);
    if (favicon && faviconKey !== row.faviconKey) await putPicture(this.files, tenantId, favicon.bytes, "icon", favicon.id);
    await this.platform.run("shop.brand", (tx) => tx.tenant.update({ where: { id: tenantId }, data: { logoKey, faviconKey } }));
    for (const old of [row.logoKey, row.faviconKey]) if (old && old !== logoKey && old !== faviconKey) await this.files.remove(old).catch(() => undefined);
    return true;
  }

  /** After a save and every night: a picture that can't be drawn never stops either. */
  async keep(tenantId: string): Promise<boolean> {
    return this.publish(tenantId).catch((err: unknown) => {
      this.log.warn({ err, tenantId }, "a shop's logo could not be published");
      return false;
    });
  }
}
