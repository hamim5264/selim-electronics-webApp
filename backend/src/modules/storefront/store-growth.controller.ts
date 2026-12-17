import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, Res } from "@nestjs/common";
import { EnquiryInput, type EnquirySent } from "@devengine/contracts/enquiries";
import { DraftInput, StoreEventInput } from "@devengine/contracts/growth";
import { ReviewInput } from "@devengine/contracts/sales-pages";
import type { Request, Response } from "express";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { CheckoutService } from "./checkout.service.js";
import { EnquiriesService } from "./enquiries.service.js";
import { FeedService } from "./feed.service.js";
import { SalesPagesService } from "./sales-pages.service.js";
import { StoreRoute, type StoreRequest } from "./store-guard.js";

const ipOf = (req: Request) => sha256(req.ip ?? "unknown").slice(0, 24);
const BOT = /bot|crawl|spider|preview|lighthouse|facebookexternalhit|headless/i;

/** The website's growth tools: checkouts that were left, ad networks, sales pages, reviews and product feeds. */
@Controller("store/:slug")
export class StoreGrowthController {
  constructor(@Inject(CheckoutService) private readonly checkout: CheckoutService, @Inject(SalesPagesService) private readonly pages: SalesPagesService, @Inject(FeedService) private readonly feeds: FeedService, @Inject(EnquiriesService) private readonly enquiries: EnquiriesService, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  /** Says nothing back, so nobody learns from it whether a number is known. */
  @StoreRoute()
  @Post("checkout/draft")
  @HttpCode(204)
  async draft(@Req() req: StoreRequest, @Body(new ZodPipe(DraftInput)) body: DraftInput): Promise<void> {
    await this.limits.hit(`store-draft:${ipOf(req)}`, 120, 600);
    await this.checkout.keep(req.store!, body, () => this.limits.hit(`store-draft-new:${ipOf(req)}`, 12, 3600));
  }
  @StoreRoute()
  @Post("events")
  @HttpCode(204)
  async event(@Req() req: StoreRequest, @Body(new ZodPipe(StoreEventInput)) body: StoreEventInput): Promise<void> {
    const agent = req.headers["user-agent"]?.slice(0, 500);
    if (!agent || BOT.test(agent)) return;
    await this.limits.hit(`store-event:${ipOf(req)}`, 240, 600);
    await this.checkout.seen(req.store!, body, { ip: req.ip, agent });
  }

  /** Says nothing back. A program that filled in the hidden field is told the same as a person. */
  @StoreRoute()
  @Post("enquiries")
  @HttpCode(204)
  async enquire(@Req() req: StoreRequest, @Body(new ZodPipe(EnquiryInput)) body: EnquirySent): Promise<void> {
    await this.limits.hit(`store-ask:${ipOf(req)}`, 20, 3600, "You have sent several messages already. Please phone the shop.");
    await this.limits.hit(`store-ask-all:${req.store!.tenantId}`, 200, 3600);
    if (!body.site) await this.enquiries.take(req.store!, body);
  }
  @StoreRoute()
  @Get("sales-pages/:name")
  page(@Req() req: StoreRequest, @Param("name") name: string) {
    return this.pages.shown(req.store!, name.slice(0, 80));
  }
  /** The buyer's own link to the order is the proof of who it is. */
  @StoreRoute({ live: false })
  @Post("orders/:token/reviews")
  @HttpCode(204)
  async review(@Req() req: StoreRequest, @Param("token") token: string, @Body(new ZodPipe(ReviewInput)) body: ReviewInput): Promise<void> {
    await this.limits.hit(`store-review:${ipOf(req)}`, 20, 3600);
    await this.pages.review(req.store!, token, body);
  }

  @StoreRoute()
  @Get("feed.:kind")
  async feed(@Req() req: StoreRequest, @Res() res: Response, @Param("kind") kind: string): Promise<void> {
    if (kind !== "xml" && kind !== "csv") throw new AppError("not_found", "Page not found.");
    await this.limits.hit(`store-feed:${req.store!.tenantId}`, 60, 600);
    const body = await this.feeds.make(req.store!, kind);
    res.set({ "content-type": kind === "xml" ? "application/xml; charset=utf-8" : "text/csv; charset=utf-8", "cache-control": "public, max-age=900" }).send(body);
  }
}
