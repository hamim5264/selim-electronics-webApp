import { Inject, Injectable, Logger } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../common/context/request-context.js";
import { PrismaService } from "./prisma.service.js";
import type { Tx, TxOptions } from "./tenant-db.js";

/**
 * Super Admin work across shops (design §5.3 point 4). Sets app.platform = 'on', which only
 * platform tables' policies accept: shop tables still return nothing here. Viewing one
 * shop's data goes through a support session and TenantDb instead.
 * Every call is logged here; services also write an audit_log row for each change (audit.ts).
 */
@Injectable()
export class PlatformDb {
  private readonly log = new Logger("PlatformDb");

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async run<T>(action: string, fn: (tx: Tx) => Promise<T>, opts: TxOptions = {}): Promise<T> {
    const userId = (this.cls.isActive() ? this.cls.get("userId") : undefined) ?? "";
    this.log.log({ action, userId }, "platform action");
    return this.prisma.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`select set_config('app.platform', 'on', true), set_config('app.user_id', ${userId}, true)`;
        return fn(tx);
      },
      { isolationLevel: opts.isolation, maxWait: opts.maxWait ?? 5_000, timeout: opts.timeout ?? 15_000 },
    );
  }
}
