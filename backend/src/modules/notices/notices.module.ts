import { Body, Controller, Delete, Get, Global, HttpCode, Inject, Module, Post, Query, Req } from "@nestjs/common";
import { NoticeQuery, NoticeRead, PushTokenInput, type SmsOverview } from "@devengine/contracts/notices";
import { z } from "zod";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb } from "../../db/tenant-db.js";
import { SMS_SENDER, SmsModule, type SmsSender } from "../auth/sms.js";
import { MessagesModule } from "../khata/khata.module.js";
import { smsUsage } from "../khata/sms-credit.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { Notices } from "./notices.service.js";

const PushDrop = z.object({ token: z.string().min(20).max(4096) });

@Controller("t/:slug")
export class NoticesController {
  constructor(@Inject(Notices) private readonly svc: Notices, @Inject(TenantDb) private readonly db: TenantDb, @Inject(SMS_SENDER) private readonly sms: SmsSender) {}

  /** Everybody may ask; the answer holds what their role is told. */
  @TenantRoute()
  @Get("notices")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(NoticeQuery)) q: NoticeQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute()
  @Post("notices/read")
  @HttpCode(204)
  read(@Req() req: TenantRequest, @Body(new ZodPipe(NoticeRead)) body: NoticeRead) {
    return this.svc.read(whoIs(req), body);
  }

  @TenantRoute()
  @Post("push-tokens")
  @HttpCode(204)
  push(@Req() req: TenantRequest, @Body(new ZodPipe(PushTokenInput)) body: PushTokenInput) {
    return this.svc.savePush(whoIs(req), body);
  }

  @TenantRoute()
  @Delete("push-tokens")
  @HttpCode(204)
  dropPush(@Req() req: TenantRequest, @Body(new ZodPipe(PushDrop)) body: { token: string }) {
    return this.svc.dropPush(whoIs(req), body.token);
  }

  /** The shop's SMS this month, what it bought, and the last hundred changes of that. */
  @TenantRoute({ permission: "settings.view" })
  @Get("sms")
  smsOverview(@Req() req: TenantRequest): Promise<SmsOverview> {
    const who = whoIs(req);
    return this.db.run(async (tx) => ({
      ...(await smsUsage(tx, who.max("limit.sms_month"))), live: this.sms.live,
      ledger: (await tx.smsCreditEntry.findMany({ orderBy: { id: "desc" }, take: 100 })).map((e) => ({ id: e.id, delta: e.delta, reason: e.reason as SmsOverview["ledger"][number]["reason"], note: e.note, at: e.at.toISOString(), by: e.byName })),
    }));
  }
}

/** The service on its own: every module that has something to tell uses it, and so does the worker. */
@Global()
@Module({ imports: [MessagesModule, SmsModule], providers: [Notices], exports: [Notices] })
export class NoticeServicesModule {}

@Module({ imports: [SmsModule], controllers: [NoticesController] })
export class NoticesModule {}
