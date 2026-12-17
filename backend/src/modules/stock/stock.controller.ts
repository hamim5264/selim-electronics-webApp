import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { AdjustInput, CountInput, CountLinesInput, MovementQuery, TransferInput, TransferReceiveInput } from "@devengine/contracts/stock";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { CountsService } from "./counts.service.js";
import { StockService } from "./stock.service.js";
import { TransfersService } from "./transfers.service.js";

@Controller("t/:slug/stock")
export class StockController {
  constructor(@Inject(StockService) private readonly stock: StockService, @Inject(CountsService) private readonly counts: CountsService) {}

  @TenantRoute({ permission: "stock.view" })
  @Get()
  overview(@Req() req: TenantRequest) {
    return this.stock.overview(whoIs(req));
  }

  @TenantRoute({ permission: "stock.view" })
  @Get("movements")
  movements(@Req() req: TenantRequest, @Query(new ZodPipe(MovementQuery)) q: MovementQuery) {
    return this.stock.movements(whoIs(req), q);
  }

  @TenantRoute({ permission: "stock.view" })
  @Get("verify")
  verify() {
    return this.stock.verify();
  }

  @TenantRoute({ permission: "stock.view" })
  @Get("adjustments")
  adjustments(@Req() req: TenantRequest) {
    return this.stock.adjustments(whoIs(req));
  }

  @TenantRoute({ permission: "stock.adjust", write: true })
  @Idempotent()
  @Post("adjustments")
  adjust(@Req() req: TenantRequest, @Body(new ZodPipe(AdjustInput)) body: AdjustInput) {
    return this.stock.adjust(whoIs(req), body);
  }

  @TenantRoute({ permission: "stock.view" })
  @Get("counts")
  listCounts(@Req() req: TenantRequest) {
    return this.counts.list(whoIs(req));
  }

  @TenantRoute({ feature: "inventory.counts", permission: "stock.edit", write: true })
  @Post("counts")
  startCount(@Req() req: TenantRequest, @Body(new ZodPipe(CountInput)) body: CountInput) {
    return this.counts.start(whoIs(req), body);
  }

  @TenantRoute({ feature: "inventory.counts", permission: "stock.edit", write: true })
  @Put("counts/:id/lines")
  enterCount(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CountLinesInput)) body: CountLinesInput) {
    return this.counts.enter(whoIs(req), id, body);
  }

  @TenantRoute({ feature: "inventory.counts", permission: "stock.edit", write: true })
  @Post("counts/:id/submit")
  @HttpCode(200)
  submitCount(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.counts.submit(whoIs(req), id);
  }

  @TenantRoute({ feature: "inventory.counts", permission: "stock.edit", write: true })
  @Post("counts/:id/cancel")
  @HttpCode(200)
  cancelCount(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.counts.cancel(whoIs(req), id);
  }

  @TenantRoute({ feature: "inventory.counts", permission: "stock.count.approve", write: true })
  @Idempotent()
  @Post("counts/:id/approve")
  @HttpCode(200)
  approveCount(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.counts.approve(whoIs(req), id);
  }
}

@Controller("t/:slug/transfers")
export class TransfersController {
  constructor(@Inject(TransfersService) private readonly svc: TransfersService) {}

  @TenantRoute({ permission: "stock.view" })
  @Get()
  list(@Req() req: TenantRequest) {
    return this.svc.list(whoIs(req));
  }

  @TenantRoute({ feature: "inventory.transfers", permission: "stock.edit", write: true })
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(TransferInput)) body: TransferInput) {
    return this.svc.save(whoIs(req), body);
  }

  @TenantRoute({ feature: "inventory.transfers", permission: "stock.edit", write: true })
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TransferInput)) body: TransferInput) {
    return this.svc.save(whoIs(req), body, id);
  }

  @TenantRoute({ feature: "inventory.transfers", permission: "stock.edit", write: true })
  @Idempotent()
  @Post(":id/send")
  @HttpCode(200)
  send(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.send(whoIs(req), id);
  }

  // No plan check: stock already on the way must be able to arrive after a downgrade.
  @TenantRoute({ permission: "stock.edit", write: true })
  @Idempotent()
  @Post(":id/receive")
  @HttpCode(200)
  receive(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TransferReceiveInput)) body: TransferReceiveInput) {
    return this.svc.receive(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "stock.edit", write: true })
  @Post(":id/cancel")
  @HttpCode(200)
  cancel(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.cancel(whoIs(req), id);
  }
}
