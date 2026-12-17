import { All, Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import {
  AddonChange, AddonQuote, AutoRenewInput, CancelInput, ClaimDecision, ClaimInput, CouponInput, CouponUse, CreditInput, CycleInput, InvoiceStatusInput, PayInput, PaymentInput, PlanChange, PlanPick, SenderDecision, SenderNameInput,
} from "@devengine/contracts/billing";
import { TenantAddonInput, TenantPlanInput, TenantStatusInput } from "@devengine/contracts/platform";
import type { Request, Response } from "express";
import type { z } from "zod";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { parseBody } from "../hooks/hooks.service.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import type { By } from "./account.js";
import { BillingService } from "./billing.service.js";
import { BillingPayService } from "./pay.service.js";
import { PlatformBillingService } from "./platform-billing.service.js";

/** A suspended shop must be able to pay, and a read-only one too: so no `write`. Support never pays for a shop. */
const MANAGE = { permission: "billing.manage", money: true, whileLocked: true } as const;
const actor = (req: TenantRequest): { id: string; by: By } => {
  const w = whoIs(req);
  return { id: w.tenantId, by: { kind: w.kind, id: w.userId, name: w.name, requestId: w.requestId } };
};

@Controller("t/:slug/billing")
export class BillingController {
  constructor(@Inject(BillingService) private readonly svc: BillingService, @Inject(BillingPayService) private readonly pay: BillingPayService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @TenantRoute({ permission: "billing.view", whileLocked: true })
  @Get()
  view(@Req() req: TenantRequest) {
    return this.svc.view(whoIs(req).tenantId);
  }

  @TenantRoute(MANAGE)
  @Post("plan-preview")
  @HttpCode(200)
  planQuote(@Req() req: TenantRequest, @Body(new ZodPipe(PlanPick)) b: z.infer<typeof PlanPick>) {
    return this.svc.planQuote(actor(req).id, b.planId);
  }
  @TenantRoute(MANAGE)
  @Post("plan")
  @HttpCode(200)
  changePlan(@Req() req: TenantRequest, @Body(new ZodPipe(PlanChange)) b: PlanChange) {
    const { id, by } = actor(req);
    return this.svc.changePlan(id, by, b);
  }
  @TenantRoute(MANAGE)
  @Delete("plan")
  keepPlan(@Req() req: TenantRequest) {
    const { id, by } = actor(req);
    return this.svc.keepPlan(id, by);
  }
  @TenantRoute(MANAGE)
  @Put("cycle")
  cycle(@Req() req: TenantRequest, @Body(new ZodPipe(CycleInput)) b: z.infer<typeof CycleInput>) {
    const { id, by } = actor(req);
    return this.svc.setCycle(id, by, b.cycle);
  }

  @TenantRoute(MANAGE)
  @Post("addon-preview")
  @HttpCode(200)
  addonQuote(@Req() req: TenantRequest, @Body(new ZodPipe(AddonQuote)) b: AddonQuote) {
    return this.svc.addonQuote(actor(req).id, b);
  }
  @TenantRoute(MANAGE)
  @Put("addons/:addonId")
  addon(@Req() req: TenantRequest, @Param("addonId") addonId: string, @Body(new ZodPipe(AddonChange)) b: AddonChange) {
    const { id, by } = actor(req);
    return this.svc.setAddon(id, by, addonId, b);
  }

  @TenantRoute(MANAGE)
  @Post("coupon")
  @HttpCode(200)
  async coupon(@Req() req: TenantRequest, @Body(new ZodPipe(CouponUse)) b: z.infer<typeof CouponUse>) {
    const { id, by } = actor(req);
    await this.limits.hit(`coupon:${id}`, 20, 3600, "Too many codes tried. Please wait an hour.");
    return this.svc.useCoupon(id, by, b.code);
  }
  @TenantRoute(MANAGE)
  @Delete("coupon")
  dropCoupon(@Req() req: TenantRequest) {
    const { id, by } = actor(req);
    return this.svc.dropCoupon(id, by);
  }
  @TenantRoute(MANAGE)
  @Post("auto-renew")
  @HttpCode(204)
  autoRenew(@Req() req: TenantRequest, @Body(new ZodPipe(AutoRenewInput)) b: AutoRenewInput) {
    const { id, by } = actor(req);
    return this.svc.setAutoRenew(id, by, b);
  }
  @TenantRoute(MANAGE)
  @Post("cancel")
  @HttpCode(200)
  cancel(@Req() req: TenantRequest, @Body(new ZodPipe(CancelInput)) b: z.infer<typeof CancelInput>) {
    const { id, by } = actor(req);
    return this.svc.cancel(id, by, b.reason);
  }
  @TenantRoute(MANAGE)
  @Post("resume")
  @HttpCode(200)
  resume(@Req() req: TenantRequest) {
    const { id, by } = actor(req);
    return this.svc.resume(id, by);
  }
  @TenantRoute(MANAGE)
  @Put("sender-name")
  @HttpCode(204)
  senderName(@Req() req: TenantRequest, @Body(new ZodPipe(SenderNameInput)) b: z.infer<typeof SenderNameInput>) {
    const { id, by } = actor(req);
    return this.svc.senderName(id, by, b.name);
  }

  /** "online": the address of a payment page. "credit": paid when this answers, with nothing in the body. */
  @TenantRoute(MANAGE)
  @Post("invoices/:id/pay")
  @HttpCode(200)
  async payNow(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) invoiceId: string, @Body(new ZodPipe(PayInput)) b: PayInput) {
    const { id, by } = actor(req);
    if (b.with === "online") return this.pay.start(id, by, invoiceId);
    await this.svc.payWithCredit(id, by, invoiceId);
    return {};
  }
  @TenantRoute(MANAGE)
  @Post("invoices/:id/claim")
  @HttpCode(204)
  claim(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) invoiceId: string, @Body(new ZodPipe(ClaimInput)) b: ClaimInput) {
    const { id, by } = actor(req);
    return this.pay.claim(id, by, invoiceId, b);
  }
  @TenantRoute(MANAGE)
  @Delete("invoices/:id/claim")
  @HttpCode(204)
  dropClaim(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) invoiceId: string) {
    const { id, by } = actor(req);
    return this.pay.dropClaim(id, by, invoiceId);
  }
  @TenantRoute(MANAGE)
  @Post("invoices/:id/cancel")
  @HttpCode(204)
  dropInvoice(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) invoiceId: string) {
    const { id, by } = actor(req);
    return this.svc.dropInvoice(id, by, invoiceId);
  }
}

const TRAN = /^DB[\w-]{10,60}$/;
const valOf = (v: unknown) => (typeof v === "string" && v.length <= 80 ? v || null : null);

/** DevEngine's payment gateway: its report (IPN), and payers who come back. Neither proves anything: the gateway is asked. */
@Controller()
export class BillingGatewayController {
  constructor(@Inject(BillingPayService) private readonly pay: BillingPayService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @Public()
  @Post("hooks/sslcommerz-billing")
  @HttpCode(200)
  async report(@Req() req: Request): Promise<{ ok: true }> {
    await this.limits.hit("hook:sslcommerz-billing", 600, 60);
    const b = parseBody(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), String(req.headers["content-type"] ?? "")) as Record<string, unknown> | undefined, tranId = b?.tran_id;
    if (typeof tranId !== "string" || !TRAN.test(tranId)) throw new AppError("validation_failed", "No payment reference.");
    await this.pay.settle(tranId, valOf(b?.val_id));
    return { ok: true };
  }

  @Public()
  @All("billing-payments/:tranId/return/:result")
  async back(@Param("tranId") tranId: string, @Param("result") result: string, @Req() req: Request, @Query("val_id") q: unknown, @Res() res: Response): Promise<void> {
    if (!TRAN.test(tranId) || !["success", "fail", "cancel"].includes(result)) throw new AppError("not_found", "Payment not found.");
    await this.limits.hit(`billing-return:${tranId}`, 30, 60);
    res.redirect(303, await this.pay.back(tranId, result, valOf((req.body as { val_id?: unknown } | undefined)?.val_id) ?? valOf(q)));
  }
}

/** Super Admin → Billing, and what it changes at a shop: status, plan, add-ons. */
@PlatformOnly()
@Controller("platform")
export class PlatformBillingController {
  constructor(@Inject(PlatformBillingService) private readonly svc: PlatformBillingService) {}

  @Post("invoices/:id/payments")
  payInvoice(@Param("id", ParseUUIDPipe) invoiceId: string, @Body(new ZodPipe(PaymentInput)) b: PaymentInput) {
    return this.svc.payment({ invoiceId }, b);
  }
  @Post("invoices/:id/status")
  @HttpCode(204)
  invoice(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(InvoiceStatusInput)) b: InvoiceStatusInput) {
    return this.svc.setInvoice(id, b);
  }
  @Post("tenants/:id/payments")
  payCredit(@Param("id", ParseUUIDPipe) tenantId: string, @Body(new ZodPipe(PaymentInput)) b: PaymentInput) {
    return this.svc.payment({ tenantId }, b);
  }
  @Post("tenants/:id/credit")
  @HttpCode(204)
  credit(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CreditInput)) b: CreditInput) {
    return this.svc.credit(id, b);
  }
  @Post("payment-claims/:id")
  @HttpCode(204)
  claim(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ClaimDecision)) b: ClaimDecision) {
    return this.svc.decideClaim(id, b);
  }
  @Put("coupons/:id")
  @HttpCode(204)
  coupon(@Param("id") id: string, @Body(new ZodPipe(CouponInput)) b: CouponInput) {
    if (!/^[a-z0-9_]{3,60}$/.test(id)) throw new AppError("validation_failed", "Unknown coupon id.");
    return this.svc.saveCoupon(id, b);
  }
  @Post("sms-senders/:id")
  @HttpCode(204)
  sender(@Param("id", ParseUUIDPipe) tenantId: string, @Body(new ZodPipe(SenderDecision)) b: SenderDecision) {
    return this.svc.decideSender(tenantId, b);
  }
  @Post("billing/run")
  @HttpCode(200)
  run() {
    return this.svc.runNow();
  }

  @Post("tenants/:id/status")
  @HttpCode(204)
  status(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TenantStatusInput)) b: TenantStatusInput) {
    return this.svc.setStatus(id, b);
  }
  @Post("tenants/:id/plan")
  @HttpCode(204)
  plan(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TenantPlanInput)) b: TenantPlanInput) {
    return this.svc.changePlan(id, b);
  }
  @Put("tenants/:id/addons/:addonId")
  @HttpCode(204)
  addon(@Param("id", ParseUUIDPipe) id: string, @Param("addonId") addonId: string, @Body(new ZodPipe(TenantAddonInput)) b: z.infer<typeof TenantAddonInput>) {
    return this.svc.setAddon(id, addonId, b.qty);
  }
}
