import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { SecretBox } from "../../common/crypto/secretbox.js";
import { ENV, type Env } from "../../config/env.js";
import type { Tx } from "../../db/tenant-db.js";

/**
 * Keys a shop gives us (courier logins; payment gateways later). Envelope encryption: every row has a random key of
 * its own, and only that key is encrypted with the server's key. So the database alone opens nothing, a row copied to
 * another shop or name doesn't open, and changing the server's key only re-wraps the small keys.
 */
@Injectable()
export class TenantVault {
  private readonly keys = new Map<number, SecretBox>();
  private readonly version: number;

  constructor(@Inject(ENV) env: Env) {
    this.version = env.APP_ENCRYPTION_KEY_VERSION;
    for (const old of env.APP_ENCRYPTION_OLD_KEYS) {
      const i = old.indexOf(":");
      this.keys.set(Number(old.slice(0, i)), new SecretBox(old.slice(i + 1)));
    }
    this.keys.set(this.version, new SecretBox(env.APP_ENCRYPTION_KEY));
  }

  async put(tx: Tx, tenantId: string, name: string, value: object): Promise<void> {
    const about = `${tenantId}|${name}`, dataKey = randomBytes(32);
    const row = { keyVersion: this.version, wrappedKey: this.keys.get(this.version)!.seal(dataKey.toString("base64"), about), data: new SecretBox(dataKey).seal(JSON.stringify(value), about) };
    await tx.tenantSecret.upsert({ where: { tenantId_name: { tenantId, name } }, create: { tenantId, name, ...row }, update: row });
  }

  async get<T extends object>(tx: Tx, tenantId: string, name: string): Promise<T | null> {
    const row = await tx.tenantSecret.findFirst({ where: { tenantId, name } });
    if (!row) return null;
    const about = `${tenantId}|${name}`, master = this.keys.get(row.keyVersion);
    if (!master) throw new Error(`Secret "${name}" was stored with encryption key version ${row.keyVersion}, which isn't configured (APP_ENCRYPTION_OLD_KEYS).`);
    const dataKey = master.open(row.wrappedKey, about);
    if (row.keyVersion !== this.version) {
      await tx.tenantSecret.update({ where: { tenantId_name: { tenantId, name } }, data: { keyVersion: this.version, wrappedKey: this.keys.get(this.version)!.seal(dataKey, about) } });
    }
    return JSON.parse(new SecretBox(dataKey).open(row.data, about)) as T;
  }

  async remove(tx: Tx, tenantId: string, name: string): Promise<void> {
    await tx.tenantSecret.deleteMany({ where: { tenantId, name } });
  }
}
