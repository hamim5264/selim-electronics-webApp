import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Query, Req, Res } from "@nestjs/common";
import { DataCopyInput, KhataFileQuery, MovingInput, ShopActivityQuery } from "@devengine/contracts/open-data";
import type { Response } from "express";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { AccessModule } from "../access/access.module.js";
import { CatalogueModule } from "../catalogue/catalogue.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ActivityService } from "./activity.service.js";
import { DataCopyService } from "./data-copy.service.js";
import { MovingRows } from "./moving-rows.js";
import { MovingService } from "./moving.service.js";
import { MyShopsService } from "./my-shops.service.js";

/** The owner's own data: reachable on every plan and in every state of the shop. The service lets only the owner in. */
const OWN = { whileLocked: true } as const;
const MOVE = { feature: "catalog.bulk_import" } as const;
const send = (res: Response, f: { name: string; mime: string; bytes: Buffer }) =>
  void res.set({ "content-type": f.mime, "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" }).send(f.bytes);

@Controller("t/:slug")
export class OwnDataController {
  constructor(
    @Inject(DataCopyService) private readonly copies: DataCopyService,
    @Inject(MovingService) private readonly moving: MovingService,
    @Inject(ActivityService) private readonly activity: ActivityService,
    @Inject(RateLimiter) private readonly limits: RateLimiter,
  ) {}

  // ── a copy of everything ──────────────────────────────────────────────────────────────
  @TenantRoute(OWN)
  @Get("data/copies")
  list(@Req() req: TenantRequest) {
    return this.copies.list(whoIs(req));
  }
  @TenantRoute(OWN)
  @Post("data/copies")
  @HttpCode(202)
  start(@Req() req: TenantRequest, @Body(new ZodPipe(DataCopyInput)) body: DataCopyInput) {
    return this.copies.start(whoIs(req), body, req.ip ?? "");
  }
  @TenantRoute(OWN)
  @Get("data/copies/:id/file")
  async file(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    send(res, { ...(await this.copies.file(whoIs(req), id)), mime: "application/zip" });
  }
  @TenantRoute(OWN)
  @Get("data/khata")
  async khata(@Req() req: TenantRequest, @Query(new ZodPipe(KhataFileQuery)) q: KhataFileQuery, @Res() res: Response): Promise<void> {
    send(res, await this.copies.khata(whoIs(req), q));
  }

  // ── moving in: the service checks the right for each kind ─────────────────────────────
  @TenantRoute(MOVE)
  @Get("moving")
  imports() {
    return this.moving.list();
  }
  @TenantRoute(MOVE)
  @Get("moving/:id")
  one(@Param("id", ParseUUIDPipe) id: string) {
    return this.moving.get(id);
  }
  @TenantRoute({ ...MOVE, write: true, money: true })
  @Post("moving/check")
  @HttpCode(200)
  async check(@Req() req: TenantRequest, @Body(new ZodPipe(MovingInput)) body: MovingInput) {
    const who = whoIs(req);
    await this.limits.hit(`moving:${who.tenantId}`, 120, 3600);
    return this.moving.check(who, body);
  }
  @TenantRoute({ ...MOVE, write: true, money: true })
  @Post("moving")
  @HttpCode(202)
  async move(@Req() req: TenantRequest, @Body(new ZodPipe(MovingInput)) body: MovingInput) {
    const who = whoIs(req);
    await this.limits.hit(`moving:${who.tenantId}`, 120, 3600);
    return this.moving.start(who, body);
  }
  @TenantRoute({ ...MOVE, write: true, money: true })
  @Post("moving/:id/undo")
  @HttpCode(202)
  undo(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.moving.undo(whoIs(req), id);
  }

  // ── who did what ──────────────────────────────────────────────────────────────────────
  @TenantRoute({ feature: "staff.activity_log", permission: "staff.view" })
  @Get("activity")
  log(@Req() req: TenantRequest, @Query(new ZodPipe(ShopActivityQuery)) q: ShopActivityQuery) {
    return this.activity.list(whoIs(req), q);
  }
}

@Controller("me/shops")
export class MyShopsController {
  constructor(@Inject(MyShopsService) private readonly svc: MyShopsService, @Inject(ClsService) private readonly cls: ClsService<RequestContext>, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  @Get()
  async list() {
    const userId = this.cls.get("userId");
    if (!userId || this.cls.get("supportSessionId")) throw new AppError("unauthenticated", "Please sign in.");
    await this.limits.hit(`my-shops:${userId}`, 60, 60);
    return this.svc.list(userId);
  }
}

/** Moving in on its own: the worker runs the imports. */
@Module({ imports: [CatalogueModule], providers: [MovingRows, MovingService], exports: [MovingService] })
export class MovingServicesModule {}

/** A shop's data is its own: the owner's copy, moving in, who did what, and all shops of one person. */
@Module({ imports: [AccessModule, MovingServicesModule], controllers: [OwnDataController, MyShopsController], providers: [DataCopyService, ActivityService, MyShopsService] })
export class OwnDataModule {}
