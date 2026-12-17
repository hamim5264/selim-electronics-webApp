import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { AdvanceInput, AttendanceInput, ClockInput, HrQuery, LeaveDecision, LeaveInput, PayProfileInput, PayrollAdjust, PayrollCreate, PayrollPay } from "@devengine/contracts/hr";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { AccessModule } from "../access/access.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { HrService } from "./hr.service.js";
import { PayrollService } from "./payroll.service.js";

const PAY = { feature: "hr.payroll", permission: "hr.payroll.manage", write: true, money: true } as const;

@Controller("t/:slug")
export class HrController {
  constructor(@Inject(HrService) private readonly hr: HrService, @Inject(PayrollService) private readonly payroll: PayrollService) {}

  /** Everybody gets their own days, leave and payslips; the rest depends on the role. Works after a downgrade too. */
  @TenantRoute()
  @Get("hr")
  view(@Req() req: TenantRequest, @Query(new ZodPipe(HrQuery)) q: HrQuery) {
    return this.hr.view(whoIs(req), q.month);
  }

  @TenantRoute({ feature: "hr.attendance", write: true })
  @Post("me/clock")
  @HttpCode(200)
  clockMe(@Req() req: TenantRequest) {
    return this.hr.clockMe(whoIs(req));
  }

  @TenantRoute({ feature: "hr.attendance", permission: "hr.view", write: true })
  @Post("hr/clock")
  @HttpCode(200)
  clock(@Req() req: TenantRequest, @Body(new ZodPipe(ClockInput)) body: ClockInput) {
    return this.hr.clockByPin(whoIs(req), body);
  }

  @TenantRoute({ feature: "hr.attendance", permission: "hr.attendance.manage", write: true })
  @Put("hr/attendance")
  @HttpCode(204)
  async edit(@Req() req: TenantRequest, @Body(new ZodPipe(AttendanceInput)) body: AttendanceInput): Promise<void> {
    await this.hr.edit(whoIs(req), body);
  }

  @TenantRoute({ feature: "hr.leave", write: true })
  @Idempotent()
  @Post("hr/leave")
  leave(@Req() req: TenantRequest, @Body(new ZodPipe(LeaveInput)) body: LeaveInput) {
    return this.hr.askLeave(whoIs(req), body);
  }

  @TenantRoute({ feature: "hr.leave", write: true })
  @Post("hr/leave/:id/decide")
  @HttpCode(200)
  decide(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(LeaveDecision)) body: LeaveDecision) {
    return this.hr.decide(whoIs(req), id, body);
  }

  @TenantRoute(PAY)
  @Put("hr/pay/:memberId")
  @HttpCode(204)
  pay(@Req() req: TenantRequest, @Param("memberId", ParseUUIDPipe) id: string, @Body(new ZodPipe(PayProfileInput)) body: PayProfileInput) {
    return this.hr.savePay(whoIs(req), id, body);
  }

  @TenantRoute(PAY)
  @Idempotent()
  @Post("hr/advances")
  advance(@Req() req: TenantRequest, @Body(new ZodPipe(AdvanceInput)) body: AdvanceInput) {
    return this.payroll.giveAdvance(whoIs(req), body);
  }

  @TenantRoute(PAY)
  @Idempotent()
  @Post("hr/advances/:id/cancel")
  @HttpCode(200)
  cancelAdvance(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.payroll.cancelAdvance(whoIs(req), id);
  }

  @TenantRoute(PAY)
  @Idempotent()
  @Post("hr/payroll")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(PayrollCreate)) body: PayrollCreate) {
    return this.payroll.create(whoIs(req), body.month);
  }

  @TenantRoute(PAY)
  @Post("hr/payroll/:id/recalculate")
  @HttpCode(200)
  recalculate(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.payroll.recalculate(whoIs(req), id);
  }

  @TenantRoute(PAY)
  @Post("hr/payroll/:id/adjust")
  @HttpCode(200)
  adjust(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PayrollAdjust)) body: PayrollAdjust) {
    return this.payroll.adjust(whoIs(req), id, body);
  }

  @TenantRoute(PAY)
  @Post("hr/payroll/:id/finalise")
  @HttpCode(200)
  finalise(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.payroll.finalise(whoIs(req), id);
  }

  @TenantRoute(PAY)
  @Idempotent()
  @Post("hr/payroll/:id/pay")
  @HttpCode(200)
  payRun(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PayrollPay)) body: PayrollPay) {
    return this.payroll.pay(whoIs(req), id, body);
  }

  @TenantRoute(PAY)
  @Delete("hr/payroll/:id")
  @HttpCode(204)
  remove(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.payroll.remove(whoIs(req), id);
  }
}

@Module({ imports: [AccessModule], controllers: [HrController], providers: [HrService, PayrollService, IdempotencyInterceptor] })
export class HrModule {}
