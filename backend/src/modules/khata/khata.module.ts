import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { KhataEntryInput, KhataQuery, MessageInput, ReminderInput, ReversalInput, ShareLinkInput } from "@devengine/contracts/khata";
import type { Request, Response } from "express";
import { Public } from "../../common/auth/public.decorator.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { SmsModule } from "../auth/sms.js";
import type { FeatureKey } from "@devengine/core/entitlements/catalogue";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { TenantVault } from "../couriers/vault.js";
import { WhatsappApi } from "../growth/whatsapp-api.js";
import { KhataService } from "./khata.service.js";
import { Messages } from "./messages.service.js";

const VIEW = { permission: "khata.view" } as const;
const WRITE = { feature: "khata.core", permission: "khata.write", write: true } as const;

/** Private pictures: only for the person who asked, never kept by a cache in between. */
export const sendPhoto = (res: Response, bytes: Buffer) => void res.set({ "content-type": "image/webp", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" }).send(bytes);

// Reading needs no plan feature: after a downgrade the shop still sees who owes it money.
@Controller("t/:slug")
export class KhataController {
  constructor(@Inject(KhataService) private readonly svc: KhataService) {}

  @TenantRoute(VIEW)
  @Get("khata")
  overview(@Req() req: TenantRequest) {
    return this.svc.overview(whoIs(req));
  }

  @TenantRoute(VIEW)
  @Get("customers/:id/khata")
  ledger(@Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(KhataQuery)) q: KhataQuery) {
    return this.svc.ledger(id, q);
  }

  @TenantRoute({ ...WRITE, money: true })
  @Idempotent()
  @Post("customers/:id/khata")
  add(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(KhataEntryInput)) body: KhataEntryInput) {
    return this.svc.add(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "khata.reverse", write: true, money: true })
  @Idempotent()
  @Post("khata/:id/reverse")
  reverse(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReversalInput)) body: ReversalInput) {
    return this.svc.reverse(whoIs(req), id, body);
  }

  @TenantRoute(VIEW)
  @Get("khata/:id/photo")
  async photo(@Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.svc.photo(id));
  }

  @TenantRoute(WRITE)
  @Put("customers/:id/reminder")
  reminder(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReminderInput)) body: ReminderInput) {
    const who = whoIs(req);
    if (body.everyDays) needs(req, body.channel === "sms" ? "khata.reminders_sms" : "khata.reminders_whatsapp");
    return this.svc.setReminder(who, id, body);
  }

  /** A reminder, a statement link or a receipt. SMS goes out from here; WhatsApp is only written down. */
  @TenantRoute({ write: true })
  @Idempotent()
  @Post("messages")
  @HttpCode(200)
  message(@Req() req: TenantRequest, @Body(new ZodPipe(MessageInput)) body: MessageInput) {
    if (body.kind === "receipt") needs(req, "pos.core", "pos.create");
    else needs(req, body.channel === "sms" ? "khata.reminders_sms" : "khata.reminders_whatsapp", "khata.write");
    return this.svc.send(whoIs(req), body);
  }

  @TenantRoute(WRITE)
  @Post("customers/:id/statement-links")
  link(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ShareLinkInput)) body: ShareLinkInput) {
    return this.svc.createLink(whoIs(req), id, body);
  }

  /** Allowed after a downgrade too: a link that is out there must be stoppable. */
  @TenantRoute({ permission: "khata.write" })
  @Post("statement-links/:token/revoke")
  @HttpCode(200)
  revoke(@Req() req: TenantRequest, @Param("token") token: string) {
    return this.svc.revokeLink(whoIs(req), token);
  }
}

@Controller("store/:slug/statements")
export class StatementController {
  constructor(@Inject(KhataService) private readonly svc: KhataService) {}

  @Public()
  @Get(":token")
  async statement(@Param("slug") slug: string, @Param("token") token: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.set({ "cache-control": "no-store", "x-robots-tag": "noindex" });
    return this.svc.statement(slug, token, req.ip ?? "unknown");
  }
}

/** What depends on the body (which channel, which kind of message) is checked here, with the guard's own rules. */
function needs(req: TenantRequest, feature: FeatureKey, permission?: string): void {
  check({ feature, permission, write: true }, req.tenantState!, req.permissions?.includes("*") ? "all" : (req.permissions ?? []));
}

@Module({ imports: [SmsModule], providers: [Messages, WhatsappApi, TenantVault], exports: [Messages, WhatsappApi] })
export class MessagesModule {}

@Module({ imports: [MessagesModule], controllers: [KhataController, StatementController], providers: [KhataService, IdempotencyInterceptor] })
export class KhataModule {}
