import { Controller, Get, HttpCode, Inject, Logger, Module, Param, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { Public } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { OrderServicesModule } from "../orders/order-services.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { PaymentsService } from "../payments/payments.service.js";
import { GrowthServicesModule } from "../growth/growth-services.module.js";
import { WhatsappService } from "../growth/whatsapp.service.js";
import { ShopLookup } from "../tenancy/shop-lookup.js";
import { HooksService, parseBody } from "./hooks.service.js";

/**
 * Where a shop's payment gateway reports (IPN, design §11.1). The report proves nothing by itself: it only makes us ask
 * the gateway, so a forged one costs a question and no money.
 */
@Controller("hooks/sslcommerz")
export class PaymentHooksController {
  private readonly log = new Logger("PaymentHooks");
  constructor(@Inject(PaymentsService) private readonly payments: PaymentsService, @Inject(ShopLookup) private readonly shops: ShopLookup, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @Public()
  @Post(":token")
  @HttpCode(200)
  async receive(@Param("token") token: string, @Req() req: Request): Promise<{ ok: true }> {
    const tenantId = /^[\w-]{20,100}$/.test(token) ? await this.shops.byGateway(token) : null;
    if (!tenantId) throw new AppError("not_found", "Unknown address.");
    await this.limits.hit(`hook:${token}`, 600, 60);
    const b = parseBody(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), String(req.headers["content-type"] ?? "")) as Record<string, unknown> | undefined;
    const tranId = b?.tran_id, valId = b?.val_id;
    if (typeof tranId !== "string" || !/^[\w-]{8,60}$/.test(tranId)) throw new AppError("validation_failed", "No payment reference.");
    const r = await this.payments.settle(tenantId, tranId, typeof valId === "string" && valId.length <= 80 ? valId || null : null);
    if (r !== "open") this.log.log({ tenantId, result: r }, "payment report worked on");
    return { ok: true };
  }
}

/** Where Meta reports what became of WhatsApp messages. Every report is signed with the shop's own app secret. */
@Controller("hooks/whatsapp")
export class WhatsappHooksController {
  constructor(@Inject(WhatsappService) private readonly svc: WhatsappService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @Public()
  @Get(":token")
  async verify(@Param("token") token: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    await this.limits.hit(`hook-wa-verify:${token.slice(0, 100)}`, 30, 600);
    const q = (k: string) => { const v = new URL(req.originalUrl, "http://local").searchParams.get(`hub.${k}`); return (v ?? "").slice(0, 300); };
    res.type("text/plain").send(await this.svc.verify(token, q("mode"), q("verify_token"), q("challenge")));
  }
  @Public()
  @Post(":token")
  @HttpCode(200)
  async receive(@Param("token") token: string, @Req() req: Request): Promise<{ ok: true }> {
    await this.limits.hit(`hook-wa:${token.slice(0, 100)}`, 3000, 60);
    await this.svc.receive(token, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers["x-hub-signature-256"]);
    return { ok: true };
  }
}

/** Where couriers report (design §11.4). The address holds a random token per shop, never the shop's id. */
@Controller("hooks")
export class HooksController {
  constructor(@Inject(HooksService) private readonly svc: HooksService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @Public()
  @Post(":courier/:token")
  async receive(@Param("courier") courier: string, @Param("token") token: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const r = await this.svc.receive(this.limits, courier, token, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers);
    res.status(r.status).set(r.headers).json(r.body);
  }
}

@Module({ imports: [CouriersModule, OrderServicesModule], providers: [HooksService], exports: [HooksService] })
export class HookServicesModule {}

@Module({ imports: [HookServicesModule, PaymentsModule, GrowthServicesModule], controllers: [PaymentHooksController, WhatsappHooksController, HooksController] })
export class HooksModule {}
