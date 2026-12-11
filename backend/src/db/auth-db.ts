import { Inject, Injectable } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../common/context/request-context.js";
import { PrismaService } from "./prisma.service.js";
import type { Tx, TxOptions } from "./tenant-db.js";

/**
 * Sign-in work before a shop is chosen: accounts, sessions, OTP codes, a user's own
 * applications, and looking up which shops a user belongs to. Sets app.scope = 'auth',
 * which only those tables' auth_scope policies accept (migration identity_platform).
 * Only the auth, platform-auth, applications and tenancy modules may use it (architecture test).
 */
@Injectable()
export class AuthDb {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async run<T>(fn: (tx: Tx) => Promise<T>, opts: TxOptions = {}): Promise<T> {
    const userId = (this.cls.isActive() ? this.cls.get("userId") : undefined) ?? "";
    return this.prisma.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`select set_config('app.scope', 'auth', true), set_config('app.user_id', ${userId}, true)`;
        return fn(tx);
      },
      { isolationLevel: opts.isolation, maxWait: opts.maxWait ?? 5_000, timeout: opts.timeout ?? 15_000 },
    );
  }
}
