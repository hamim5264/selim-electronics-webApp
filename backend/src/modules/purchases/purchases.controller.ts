import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { ReversalInput } from "@devengine/contracts/khata";
import { GrnInput, PurchaseInput, PurchaseStatusInput, SupplierInput, SupplierLedgerQuery, SupplierPaymentInput, SupplierReturnInput, VatInvoiceChange } from "@devengine/contracts/purchases";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { PurchasesService } from "./purchases.service.js";
import { SuppliersService } from "./suppliers.service.js";

const CREATE = { feature: "purchases.orders", permission: "purchases.create", write: true } as const;
const PAY = { feature: "suppliers.payables", permission: "suppliers.edit", write: true, money: true } as const;
const EDIT = { feature: "purchases.orders", permission: "purchases.edit", write: true } as const;

@Controller("t/:slug")
export class PurchasesController {
  constructor(@Inject(PurchasesService) private readonly svc: PurchasesService, @Inject(SuppliersService) private readonly people: SuppliersService) {}

  @TenantRoute({ permission: "suppliers.view" })
  @Get("suppliers")
  suppliers() {
    return this.people.list();
  }

  @TenantRoute({ permission: "suppliers.create", write: true })
  @Idempotent()
  @Post("suppliers")
  createSupplier(@Req() req: TenantRequest, @Body(new ZodPipe(SupplierInput)) body: SupplierInput) {
    return this.people.save(whoIs(req), body);
  }

  @TenantRoute({ permission: "suppliers.edit", write: true })
  @Put("suppliers/:id")
  updateSupplier(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SupplierInput)) body: SupplierInput) {
    return this.people.save(whoIs(req), body, id);
  }

  @TenantRoute({ permission: "suppliers.view" })
  @Get("suppliers/:id/ledger")
  ledger(@Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(SupplierLedgerQuery)) q: SupplierLedgerQuery) {
    return this.people.ledger(id, q);
  }

  @TenantRoute(PAY)
  @Idempotent()
  @Post("suppliers/:id/payments")
  pay(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SupplierPaymentInput)) body: SupplierPaymentInput) {
    return this.people.pay(whoIs(req), id, body);
  }

  /** Allowed after a downgrade too: a wrong payment must be fixable. */
  @TenantRoute({ permission: "suppliers.edit", write: true, money: true })
  @Idempotent()
  @Post("supplier-entries/:id/reverse")
  reverse(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReversalInput)) body: ReversalInput) {
    return this.people.reverse(whoIs(req), id, body);
  }

  @TenantRoute({ feature: "purchases.orders", permission: "purchases.edit", write: true, money: true })
  @Idempotent()
  @Post("suppliers/:id/returns")
  giveBack(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SupplierReturnInput)) body: SupplierReturnInput) {
    return this.people.giveBack(whoIs(req), id, body);
  }

  // Reading needs no plan feature: after a downgrade the shop still sees what it bought.
  @TenantRoute({ permission: "purchases.view" })
  @Get("purchases")
  all(@Req() req: TenantRequest) {
    return this.svc.all(whoIs(req));
  }

  @TenantRoute(CREATE)
  @Post("purchases")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(PurchaseInput)) body: PurchaseInput) {
    return this.svc.saveOrder(whoIs(req), body);
  }

  @TenantRoute({ permission: "purchases.edit", write: true })
  @Put("grns/:id/vat-invoice")
  vatInvoice(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(VatInvoiceChange)) body: VatInvoiceChange) {
    return this.svc.setVatInvoice(whoIs(req), id, body.vatInvoice);
  }

  @TenantRoute(EDIT)
  @Put("purchases/:id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PurchaseInput)) body: PurchaseInput) {
    return this.svc.saveOrder(whoIs(req), body, id);
  }

  @TenantRoute(EDIT)
  @Post("purchases/:id/status")
  @HttpCode(200)
  status(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PurchaseStatusInput)) body: PurchaseStatusInput) {
    return this.svc.setStatus(whoIs(req), id, body);
  }

  /** With `poId` it receives that order; without, goods that came without one. */
  @TenantRoute(CREATE)
  @Idempotent()
  @Post("grns")
  receive(@Req() req: TenantRequest, @Body(new ZodPipe(GrnInput)) body: GrnInput) {
    return this.svc.receive(whoIs(req), body);
  }
}
