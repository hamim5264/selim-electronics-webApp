import { Body, Controller, Get, Inject, Module, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { DebitNoteInput, ExportInput, ReportQuery, TurnoverInput, VatMonthQuery } from "@devengine/contracts/reports";
import { reportInfo } from "@devengine/core/reports/catalogue";
import type { Response } from "express";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ExportsService } from "./exports.service.js";
import { ReportsService } from "./reports.service.js";

const VIEW = { permission: "reports.view" } as const;
const VAT = { feature: "reports.vat_mushak", ...VIEW } as const;
const EXPORT = { feature: "reports.export", permission: "export.data" } as const;
/** Who keeps the shop's books: the owner, the manager and the accountant. */
const BOOKS = { permission: "reports.profit.view", write: true } as const;
const KIND = { transfer: "transfer", credit: "credit", debit: "debit" } as const;

/** Paused or not in the plan: the same answers as for any other feature. */
const inPlan = (req: TenantRequest, key: string) => check({ feature: reportInfo(key)?.feature }, req.tenantState!, "all");

@Controller("t/:slug")
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly svc: ReportsService, @Inject(ExportsService) private readonly exports: ExportsService) {}

  /** Each report's own plan feature and permission are checked by its key. */
  @TenantRoute(VIEW)
  @Get("reports/:key")
  report(@Req() req: TenantRequest, @Param("key") key: string, @Query(new ZodPipe(ReportQuery)) q: ReportQuery) {
    inPlan(req, key);
    return this.svc.report(whoIs(req), key, q);
  }

  @TenantRoute({ feature: "reports.advanced", permission: "reports.profit.view" })
  @Get("finance")
  finance(@Req() req: TenantRequest, @Query(new ZodPipe(ReportQuery)) q: ReportQuery) {
    return this.svc.finance(whoIs(req), q);
  }

  @TenantRoute(VAT)
  @Get("vat/month")
  month(@Req() req: TenantRequest, @Query(new ZodPipe(VatMonthQuery)) q: VatMonthQuery) {
    return this.svc.month(whoIs(req), q);
  }

  @TenantRoute({ feature: "reports.basic", ...VIEW })
  @Get("vat/turnover")
  turnover() {
    return this.svc.turnover();
  }

  @TenantRoute({ feature: "reports.basic", ...BOOKS })
  @Put("vat/turnover")
  before(@Req() req: TenantRequest, @Body(new ZodPipe(TurnoverInput)) body: TurnoverInput) {
    return this.svc.saveBefore(whoIs(req), body);
  }

  /** A transfer is printed by whoever sends the goods; a credit or debit note by whoever sees the sales. */
  @TenantRoute({ permission: "stock.view" })
  @Get("vat/forms/transfer/:id")
  transferForm(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.document(whoIs(req), "transfer", id);
  }
  @TenantRoute({ feature: "reports.vat_mushak", permission: "sales.view" })
  @Get("vat/forms/:kind/:id")
  form(@Req() req: TenantRequest, @Param("kind", new ParseEnumPipe(KIND)) kind: keyof typeof KIND, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.document(whoIs(req), kind, id);
  }

  @TenantRoute({ feature: "reports.vat_mushak", ...BOOKS, money: true })
  @Idempotent()
  @Post("vat/debit-notes")
  debitNote(@Req() req: TenantRequest, @Body(new ZodPipe(DebitNoteInput)) body: DebitNoteInput) {
    return this.svc.debitNote(whoIs(req), body);
  }

  @TenantRoute(EXPORT)
  @Post("exports")
  ask(@Req() req: TenantRequest, @Body(new ZodPipe(ExportInput)) body: ExportInput) {
    inPlan(req, body.report);
    return this.exports.ask(whoIs(req), body);
  }
  @TenantRoute(EXPORT)
  @Get("exports/:id")
  one(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.exports.one(whoIs(req), id);
  }
  @TenantRoute(EXPORT)
  @Get("exports/:id/file")
  async file(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const f = await this.exports.file(whoIs(req), id);
    res.set({ "content-type": f.mime, "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" }).send(f.bytes);
  }
}

@Module({ providers: [ReportsService, ExportsService], exports: [ReportsService, ExportsService] })
export class ReportServicesModule {}

@Module({ imports: [ReportServicesModule], controllers: [ReportsController], providers: [IdempotencyInterceptor] })
export class ReportsModule {}
