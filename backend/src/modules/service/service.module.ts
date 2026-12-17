import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { JobAdvanceInput, JobCancelInput, JobChange, JobDeliverInput, JobInput, JobMoveInput, JobNoteInput, JobPartInput, JobPhotoInput, JobQuery, JobResultInput, JobTellInput } from "@devengine/contracts/service";
import type { Response } from "express";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { CatalogueModule } from "../catalogue/catalogue.module.js";
import { MessagesModule, sendPhoto } from "../khata/khata.module.js";
import { SalesModule } from "../sales/sales.module.js";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { JobWork } from "./job-work.service.js";
import { JobsService } from "./jobs.service.js";

const VIEW = { permission: "service.view" } as const;
const EDIT = { permission: "service.edit", write: true } as const;
const MONEY = { ...EDIT, money: true } as const;

// Only a new job needs the plan's feature: after a downgrade what customers left at the shop can still be finished.
@Controller("t/:slug/service")
export class ServiceController {
  constructor(@Inject(JobsService) private readonly jobs: JobsService, @Inject(JobWork) private readonly work: JobWork) {}

  @TenantRoute(VIEW)
  @Get("jobs")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(JobQuery)) q: JobQuery) {
    return this.jobs.list(whoIs(req), q);
  }

  @TenantRoute(VIEW)
  @Get("warranty")
  warranty(@Req() req: TenantRequest, @Query("q") q?: string) {
    return this.jobs.warranty(whoIs(req), String(q ?? "").slice(0, 80));
  }

  @TenantRoute(VIEW)
  @Get("technicians")
  technicians() {
    return this.jobs.technicians();
  }

  @TenantRoute({ permission: "service.create", write: true, money: true })
  @Idempotent()
  @Post("jobs")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(JobInput)) body: JobInput) {
    check({ feature: body.kind === "claim" ? "service.warranty" : "service.repairs", write: true }, req.tenantState!, req.permissions?.includes("*") ? "all" : (req.permissions ?? []));
    return this.jobs.create(whoIs(req), body);
  }

  @TenantRoute(VIEW)
  @Get("jobs/:id")
  detail(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.jobs.detail(whoIs(req), id);
  }

  @TenantRoute(EDIT)
  @Put("jobs/:id")
  change(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobChange)) body: JobChange) {
    return this.jobs.change(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Post("jobs/:id/move")
  @HttpCode(200)
  move(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobMoveInput)) body: JobMoveInput) {
    return this.jobs.move(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Post("jobs/:id/notes")
  note(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobNoteInput)) body: JobNoteInput) {
    return this.jobs.note(whoIs(req), id, body.note);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/advance")
  advance(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobAdvanceInput)) body: JobAdvanceInput) {
    return this.jobs.advance(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "service.create", write: true })
  @Post("jobs/:id/photos")
  addPhoto(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobPhotoInput)) body: JobPhotoInput) {
    return this.jobs.addPhoto(whoIs(req), id, body.photo!);
  }

  @TenantRoute(VIEW)
  @Get("jobs/:id/photos/:photoId")
  async photo(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("photoId", ParseUUIDPipe) photoId: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.jobs.photo(whoIs(req), id, photoId));
  }

  @TenantRoute(EDIT)
  @Delete("jobs/:id/photos/:photoId")
  removePhoto(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("photoId", ParseUUIDPipe) photoId: string) {
    return this.jobs.removePhoto(whoIs(req), id, photoId);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/parts")
  addPart(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobPartInput)) body: JobPartInput) {
    return this.work.addPart(whoIs(req), id, body);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/parts/:partId/remove")
  @HttpCode(200)
  removePart(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("partId", ParseUUIDPipe) partId: string) {
    return this.work.removePart(whoIs(req), id, partId);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/result")
  @HttpCode(200)
  result(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobResultInput)) body: JobResultInput) {
    return this.work.result(whoIs(req), id, body);
  }

  @TenantRoute(VIEW)
  @Get("jobs/:id/bill")
  bill(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.work.bill(whoIs(req), id);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/deliver")
  @HttpCode(200)
  deliver(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobDeliverInput)) body: JobDeliverInput) {
    return this.work.deliver(whoIs(req), id, body);
  }

  @TenantRoute(MONEY)
  @Idempotent()
  @Post("jobs/:id/cancel")
  @HttpCode(200)
  cancel(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobCancelInput)) body: JobCancelInput) {
    return this.work.cancel(whoIs(req), id, body.reason);
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post("jobs/:id/tell")
  @HttpCode(200)
  tell(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(JobTellInput)) body: JobTellInput) {
    return this.jobs.tell(whoIs(req), id, body.channel);
  }
}

@Module({ imports: [CatalogueModule, MessagesModule, SalesModule], controllers: [ServiceController], providers: [JobsService, JobWork, IdempotencyInterceptor] })
export class ServiceDeskModule {}
