import { Inject, Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../common/context/request-context.js";
import { isUuid } from "../common/ids.js";
import type { Prisma } from "../generated/prisma/client.js";
import { claimKey } from "./idempotency.js";
import { PrismaService } from "./prisma.service.js";

export type Tx = Prisma.TransactionClient;
/** JSON a service may write into a jsonb column. */
export type JsonInput = Prisma.InputJsonValue;

export type TxOptions = {
  isolation?: Prisma.TransactionIsolationLevel;
  /** ms to wait for a pooled connection */
  maxWait?: number;
  /** ms the whole transaction may take */
  timeout?: number;
};

/**
 * Runs shop work inside one transaction with the tenant set for row-level security
 * (design §5.3). `set_config(..., true)` lasts only for this transaction, so a pooled
 * connection can never carry one shop's id into the next request.
 */
@Injectable()
export class TenantDb {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  /** For request handlers: the tenant comes from the request context. */
  async run<T>(fn: (tx: Tx) => Promise<T>, opts?: TxOptions): Promise<T> {
    const tenantId = this.cls.isActive() ? this.cls.get("tenantId") : undefined;
    if (!tenantId) throw new Error("TenantDb.run() needs a tenant in the request context; jobs use runAs().");
    return this.runAs(tenantId, fn, opts);
  }

  /** For jobs and system work that carry the tenant id themselves. */
  /** Reads and writes outside the request's idempotency claim (the interceptor's own lookups). */
  async runPlain<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const idem = this.cls.get("idem");
    this.cls.set("idem", undefined);
    try {
      return await this.run(fn);
    } finally {
      this.cls.set("idem", idem);
    }
  }

  async runAs<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, opts: TxOptions = {}): Promise<T> {
    if (!isUuid(tenantId)) throw new Error("TenantDb: tenant id must be a UUID.");
    const userId = (this.cls.isActive() ? this.cls.get("userId") : undefined) ?? "";
    return this.prisma.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', ${userId}, true)`;
        // An idempotent request claims its key in its first business transaction (same commit).
        const idem = this.cls.isActive() ? this.cls.get("idem") : undefined;
        if (idem && !idem.claimedId && this.cls.get("tenantId") === tenantId) await claimKey(tx, tenantId, userId || null, idem);
        return fn(tx);
      },
      { isolationLevel: opts.isolation, maxWait: opts.maxWait ?? 5_000, timeout: opts.timeout ?? 15_000 },
    );
  }
}
