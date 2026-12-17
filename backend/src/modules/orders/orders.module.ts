import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { BookInput, CancelInput, CommentInput, HoldInput, OrderEditInput, OrderInput, OrderQuery, PackInput, ParseInput, RiskQuery, RtoInput, ShipmentStatusInput } from "@devengine/contracts/orders";
import type { Response } from "express";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { sendPhoto } from "../khata/khata.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { BookingService } from "./booking.service.js";
import { OrderServicesModule } from "./order-services.module.js";
import { OrdersService } from "./orders.service.js";

const VIEW = { permission: "orders.view" } as const;
const EDIT = { feature: "orders.inbox", permission: "orders.edit", write: true } as const;
const SHIP = { feature: "delivery.manual", permission: "orders.ship", write: true } as const;

// Reading needs no plan feature: after a downgrade the shop still sees its orders and parcels.
@Controller("t/:slug/orders")
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly svc: OrdersService, @Inject(BookingService) private readonly booking: BookingService) {}

  @TenantRoute(VIEW)
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(OrderQuery)) q: OrderQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute({ feature: "delivery.cod_risk", permission: "orders.view" })
  @Get("risk")
  risk(@Req() req: TenantRequest, @Query(new ZodPipe(RiskQuery)) q: RiskQuery) {
    return this.svc.risk(whoIs(req), q);
  }

  @TenantRoute(VIEW)
  @Get(":id")
  get(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(whoIs(req), id);
  }

  @TenantRoute({ feature: "orders.manual_social", permission: "orders.create" })
  @Post("parse")
  @HttpCode(200)
  parse(@Body(new ZodPipe(ParseInput)) body: ParseInput) {
    return this.svc.parse(body.text);
  }

  @TenantRoute({ feature: "orders.manual_social", permission: "orders.create", write: true, money: true })
  @Idempotent()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(OrderInput)) body: OrderInput) {
    return this.svc.create(whoIs(req), body);
  }

  @TenantRoute({ ...EDIT, money: true })
  @Put(":id")
  edit(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(OrderEditInput)) body: OrderEditInput) {
    return this.svc.edit(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post(":id/confirm")
  @HttpCode(200)
  confirm(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.confirm(whoIs(req), id);
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post(":id/pack")
  @HttpCode(200)
  pack(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PackInput)) body: PackInput) {
    return this.svc.pack(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post(":id/hold")
  @HttpCode(200)
  hold(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(HoldInput)) body: HoldInput) {
    return this.svc.hold(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post(":id/release")
  @HttpCode(200)
  release(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.release(whoIs(req), id);
  }

  @TenantRoute({ ...EDIT, money: true })
  @Idempotent()
  @Post(":id/cancel")
  @HttpCode(200)
  cancel(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CancelInput)) body: CancelInput) {
    return this.svc.cancel(whoIs(req), id, body.reason);
  }

  @TenantRoute(EDIT)
  @Post(":id/comments")
  comment(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CommentInput)) body: CommentInput) {
    return this.svc.comment(whoIs(req), id, body.text);
  }

  @TenantRoute(EDIT)
  @Post(":id/refunded")
  refunded(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CommentInput)) body: CommentInput) {
    return this.svc.refunded(whoIs(req), id, body.text);
  }

  // ── the parcel ──
  @TenantRoute({ ...SHIP, money: true })
  @Idempotent()
  @Post(":id/shipments")
  @HttpCode(200)
  book(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(BookInput)) body: BookInput) {
    return this.booking.book(whoIs(req), id, body);
  }

  @TenantRoute({ ...SHIP, money: true })
  @Idempotent()
  @Post(":id/shipment/status")
  @HttpCode(200)
  setStatus(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ShipmentStatusInput)) body: ShipmentStatusInput) {
    return this.booking.setStatus(whoIs(req), id, body);
  }

  @TenantRoute({ ...SHIP })
  @Post(":id/shipment/refresh")
  @HttpCode(200)
  refresh(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.booking.refresh(whoIs(req), id);
  }

  @TenantRoute(VIEW)
  @Get(":id/shipment/photo")
  async photo(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.booking.photo(whoIs(req), id));
  }

  @TenantRoute({ ...EDIT, money: true })
  @Idempotent()
  @Post(":id/return")
  @HttpCode(200)
  receive(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(RtoInput)) body: RtoInput) {
    return this.svc.receiveReturn(whoIs(req), id, body);
  }
}

@Module({ imports: [OrderServicesModule], controllers: [OrdersController], providers: [IdempotencyInterceptor] })
export class OrdersModule {}
