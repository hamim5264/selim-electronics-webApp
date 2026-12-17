import { All, Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { CartInput, CheckoutInput, DeliveryQuery, QuoteInput, StoreOtpInput, StoreOtpVerifyInput, StoreQuery, StoreTrackInput } from "@devengine/contracts/storefront";
import type { Request, Response } from "express";
import { readCookie } from "../../common/auth/cookies.js";
import { Public } from "../../common/auth/public.decorator.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ENV, cookieSecure, type Env } from "../../config/env.js";
import { PaymentsService } from "../payments/payments.service.js";
import { AccountsService, SESSION_MS, signedIn } from "./accounts.service.js";
import { Captcha } from "./captcha.js";
import { CheckoutService } from "./checkout.service.js";
import { DomainsService } from "./domains.service.js";
import { StoreRoute, storeCookie, type StoreRequest } from "./store-guard.js";
import { StoreService } from "./store.service.js";
import { pictureOf } from "../files/pictures.js";

const COOKIE_PATH = "/api/v1/store";
/** What belongs to one person never stays in a cache or a search engine. */
const personal = (res: Response) => res.set({ "cache-control": "no-store", "x-robots-tag": "noindex" });
const ipOf = (req: Request) => sha256(req.ip ?? "unknown").slice(0, 24);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A shop's public website. Everything here is for people without a DevEngine account. */
@Controller("store")
export class StoreController {
  constructor(
    @Inject(StoreService) private readonly store: StoreService, @Inject(CheckoutService) private readonly checkout: CheckoutService, @Inject(AccountsService) private readonly accounts: AccountsService, @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(Captcha) private readonly captcha: Captcha, @Inject(RateLimiter) private readonly limits: RateLimiter, @Inject(ENV) private readonly env: Env,
  ) {}

  /** Which shop a host name belongs to. */
  @Public()
  @Get("resolve")
  resolve(@Query("host") host: string) {
    return this.store.resolve(str(host).slice(0, 253));
  }

  // ── looking around ────────────────────────────────────────────────────────────────────
  @StoreRoute({ live: false })
  @Get(":slug/info")
  info(@Req() req: StoreRequest) {
    return this.store.info(req.store!);
  }
  @StoreRoute()
  @Get(":slug/home")
  home(@Req() req: StoreRequest) {
    return this.store.home(req.store!);
  }
  @StoreRoute()
  @Get(":slug/products")
  products(@Req() req: StoreRequest, @Query(new ZodPipe(StoreQuery)) q: StoreQuery) {
    return this.store.products(req.store!, q);
  }
  @StoreRoute()
  @Get(":slug/products/:handle")
  product(@Req() req: StoreRequest, @Param("handle") handle: string) {
    return this.store.product(req.store!, handle);
  }
  @StoreRoute()
  @Get(":slug/pages/:page")
  page(@Param("page") page: string) {
    return this.store.page(page);
  }
  @StoreRoute()
  @Get(":slug/delivery")
  delivery(@Query(new ZodPipe(DeliveryQuery)) q: DeliveryQuery) {
    return this.store.delivery(q);
  }
  @StoreRoute()
  @Get(":slug/sitemap")
  sitemap(@Req() req: StoreRequest) {
    return this.store.sitemap(req.store!);
  }
  @StoreRoute()
  @Post(":slug/visit")
  @HttpCode(204)
  visit(@Req() req: StoreRequest): Promise<void> {
    return this.store.visit(req.store!.tenantId, req.ip, req.headers["user-agent"]);
  }

  // ── cart and checkout ─────────────────────────────────────────────────────────────────
  @StoreRoute()
  @Post(":slug/cart")
  @HttpCode(200)
  cart(@Req() req: StoreRequest, @Body(new ZodPipe(CartInput)) body: CartInput) {
    return this.checkout.cart(req.store!, body);
  }
  /** Says if a number has to be verified, which depends on its history: so nobody may try many numbers. */
  @StoreRoute()
  @Post(":slug/quote")
  @HttpCode(200)
  async quote(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response, @Body(new ZodPipe(QuoteInput)) body: QuoteInput) {
    personal(res);
    if (body.phone) await this.limits.hit(`store-quote:${ipOf(req)}`, 120, 600);
    return this.checkout.quote(req.store!, body);
  }
  /** The order's own id, made by the browser, makes this safe to send twice: the same id is the same order. */
  @StoreRoute()
  @Post(":slug/checkout")
  async place(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response, @Body(new ZodPipe(CheckoutInput)) body: CheckoutInput) {
    personal(res);
    await this.limits.hit(`store-order:${ipOf(req)}`, 40, 600);
    await this.captcha.check(body.captcha, req.ip);
    return this.checkout.place(req.store!, body, { ip: req.ip, agent: req.headers["user-agent"]?.slice(0, 500) });
  }

  // ── an order's own page: works although the shop took its website down ────────────────
  @StoreRoute({ live: false })
  @Get(":slug/orders/:token")
  async order(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response, @Param("token") token: string) {
    personal(res);
    await this.limits.hit(`track:${ipOf(req)}`, 120, 60);
    return this.checkout.order(token);
  }
  @StoreRoute({ live: false })
  @Post(":slug/track")
  @HttpCode(200)
  async track(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response, @Body(new ZodPipe(StoreTrackInput)) body: StoreTrackInput) {
    personal(res);
    await this.limits.hit(`store-find:${ipOf(req)}`, 10, 60);
    return this.checkout.track(body);
  }
  @StoreRoute({ live: false })
  @Post(":slug/payments/:token/start")
  @HttpCode(200)
  async pay(@Req() req: StoreRequest, @Param("token") token: string) {
    await this.limits.hit(`store-pay:${ipOf(req)}`, 30, 600);
    const { tenantId, slug } = req.store!;
    return this.payments.start(tenantId, slug, token);
  }
  /** Back from the gateway, which sends a form. Where it says they come from changes nothing: the gateway is asked. */
  @StoreRoute({ live: false })
  @All(":slug/payments/:tranId/return/:result")
  async back(@Req() req: StoreRequest, @Res() res: Response, @Param("tranId") tranId: string, @Param("result") result: string): Promise<void> {
    await this.limits.hit(`store-back:${ipOf(req)}`, 60, 600);
    if (!["success", "fail", "cancel"].includes(result)) throw new AppError("not_found", "Page not found.");
    const form = (req.body ?? {}) as Record<string, unknown>, v = req.store!;
    const token = await this.payments.back(v.tenantId, tranId, result, str(form.val_id).slice(0, 80) || null);
    personal(res).redirect(303, `${await this.store.url(v)}/order/${token}`);
  }

  // ── customer accounts ─────────────────────────────────────────────────────────────────
  @StoreRoute()
  @Post(":slug/otp")
  @HttpCode(200)
  async otp(@Req() req: StoreRequest, @Body(new ZodPipe(StoreOtpInput)) body: StoreOtpInput) {
    await this.captcha.check(body.captcha, req.ip);
    return this.accounts.send(req.store!, body, req.ip);
  }
  @StoreRoute()
  @Post(":slug/otp/verify")
  @HttpCode(200)
  async verify(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response, @Body(new ZodPipe(StoreOtpVerifyInput)) body: StoreOtpVerifyInput) {
    personal(res);
    await this.limits.hit(`store-code:${ipOf(req)}`, 60, 600);
    const { ticket, session } = await this.accounts.verify(req.store!, body);
    if (session) res.cookie(storeCookie(req.store!.slug), session, { httpOnly: true, secure: cookieSecure(this.env), sameSite: "lax", path: COOKIE_PATH, maxAge: SESSION_MS });
    return { ticket };
  }
  @StoreRoute({ live: false })
  @Post(":slug/logout")
  @HttpCode(204)
  async logout(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    const name = storeCookie(req.store!.slug);
    await this.accounts.logout(readCookie(req, name));
    res.clearCookie(name, { httpOnly: true, secure: cookieSecure(this.env), sameSite: "lax", path: COOKIE_PATH });
  }
  @StoreRoute()
  @Get(":slug/account")
  account(@Req() req: StoreRequest, @Res({ passthrough: true }) res: Response) {
    personal(res);
    return this.accounts.account(req.store!);
  }
  /** Body: the picture itself. */
  @StoreRoute()
  @Put(":slug/account/avatar")
  async setAvatar(@Req() req: StoreRequest) {
    await this.limits.hit(`avatar:${signedIn(req.store!).id}`, 20, 3600, "Too many pictures in the last hour. Please wait a little.");
    return this.accounts.setAvatar(req.store!, pictureOf(req));
  }
  @StoreRoute()
  @Delete(":slug/account/avatar")
  removeAvatar(@Req() req: StoreRequest) {
    return this.accounts.setAvatar(req.store!, null);
  }
  @StoreRoute()
  @Put(":slug/wishlist/:productId")
  @HttpCode(204)
  wish(@Req() req: StoreRequest, @Param("productId", ParseUUIDPipe) productId: string): Promise<void> {
    return this.accounts.wish(req.store!, productId, true);
  }
  @StoreRoute()
  @Delete(":slug/wishlist/:productId")
  @HttpCode(204)
  unwish(@Req() req: StoreRequest, @Param("productId", ParseUUIDPipe) productId: string): Promise<void> {
    return this.accounts.wish(req.store!, productId, false);
  }
  @StoreRoute()
  @Delete(":slug/addresses/:id")
  @HttpCode(204)
  forget(@Req() req: StoreRequest, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.accounts.forget(req.store!, id);
  }
}

/** Asked by our own web server only; it answers nothing but yes or no. */
@Controller("internal/domains")
export class InternalDomainsController {
  constructor(@Inject(DomainsService) private readonly domains: DomainsService) {}

  @Public()
  @Get("allow")
  async allow(@Query("domain") domain: string, @Res() res: Response): Promise<void> {
    const ok = /^[a-z0-9.-]{3,253}$/i.test(str(domain)) && (await this.domains.mayHaveCertificate(domain));
    res.status(ok ? 200 : 404).json({ ok });
  }
}
