import { Inject, Injectable } from "@nestjs/common";
import type { ApiKeyInput, ApiKeyMade, ApiKeyView, OpenSetup } from "@devengine/contracts/open-data";
import { KEY_PREFIX, MAX_ENDPOINTS, MAX_KEYS, type ApiScope } from "@devengine/core/openData";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { WebhooksService } from "./webhooks.service.js";

const view = (k: NonNullable<Awaited<ReturnType<Tx["apiKey"]["findFirst"]>>>): ApiKeyView => ({ id: k.id, name: k.name, hint: k.hint, scopes: k.scopes as ApiScope[], createdAt: k.createdAt.toISOString(), by: k.createdByName, lastUsedAt: k.lastUsedAt?.toISOString() ?? null, revokedAt: k.revokedAt?.toISOString() ?? null });

/** API keys of a shop. A key is shown once; only its hash is kept. */
@Injectable()
export class KeysService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(WebhooksService) private readonly hooks: WebhooksService) {}

  setup(): Promise<OpenSetup> {
    return this.db.run(async (tx) => ({ keys: (await tx.apiKey.findMany({ orderBy: { id: "desc" }, take: 100 })).map(view), endpoints: await this.hooks.endpoints(tx), maxEndpoints: MAX_ENDPOINTS, docsUrl: "/api/v1/docs/open" }));
  }

  create(who: Who, i: ApiKeyInput): Promise<ApiKeyMade> {
    const key = `${KEY_PREFIX}${newOpaqueToken()}`;
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`api-keys:${who.tenantId}`}, 0))::text`;
      if ((await tx.apiKey.count({ where: { revokedAt: null } })) >= MAX_KEYS) throw new AppError("validation_failed", `A shop can have ${MAX_KEYS} keys. Switch off one you don't use.`);
      const row = await tx.apiKey.create({ data: { id: newId(), tenantId: who.tenantId, name: i.name, keyHash: sha256(key), hint: key.slice(0, 10), scopes: i.scopes, createdBy: who.userId, createdByName: who.name } });
      await auditAs(tx, who, "api.key_create", `api_key:${row.id}`, { name: i.name, scopes: i.scopes });
      return { item: view(row), key };
    });
  }

  /** At once and for good: a key that leaked must not come back. */
  revoke(who: Who, id: string): Promise<ApiKeyView> {
    return this.db.run(async (tx) => {
      const k = await tx.apiKey.findFirst({ where: { id } });
      if (!k) throw new AppError("not_found", "Key not found.");
      if (k.revokedAt) return view(k);
      const row = await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
      await auditAs(tx, who, "api.key_revoke", `api_key:${id}`, { name: k.name });
      return view(row);
    });
  }
}
