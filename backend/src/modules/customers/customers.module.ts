import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { ArchiveInput } from "@devengine/contracts/catalogue";
import { AddressInput, CustomerGroupInput, CustomerGroupMove, CustomerInput, CustomerQuery } from "@devengine/contracts/customers";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { CustomersService } from "./customers.service.js";

@Controller("t/:slug/customers")
export class CustomersController {
  constructor(@Inject(CustomersService) private readonly svc: CustomersService) {}

  @TenantRoute({ permission: "customers.view" })
  @Get()
  list(@Query(new ZodPipe(CustomerQuery)) q: CustomerQuery) {
    return this.svc.list(q);
  }

  @TenantRoute({ permission: "customers.view" })
  @Get(":id")
  get(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(whoIs(req), id);
  }

  @TenantRoute({ permission: "customers.create", write: true })
  @Idempotent()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(CustomerInput)) body: CustomerInput) {
    return this.svc.save(whoIs(req), body);
  }

  @TenantRoute({ permission: "customers.edit", write: true })
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CustomerInput)) body: CustomerInput) {
    return this.svc.save(whoIs(req), body, id);
  }

  /** Removed customers leave the lists; their invoices keep them. */
  @TenantRoute({ permission: "customers.delete", write: true })
  @Post(":id/archive")
  @HttpCode(200)
  archive(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ArchiveInput)) body: ArchiveInput) {
    return this.svc.archive(whoIs(req), id, body.archived);
  }

  @TenantRoute({ permission: "customers.edit", write: true })
  @Post(":id/addresses")
  addAddress(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(AddressInput)) body: AddressInput) {
    return this.svc.saveAddress(id, whoIs(req), body);
  }

  @TenantRoute({ permission: "customers.edit", write: true })
  @Put(":id/addresses/:addressId")
  updateAddress(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("addressId", ParseUUIDPipe) addressId: string, @Body(new ZodPipe(AddressInput)) body: AddressInput) {
    return this.svc.saveAddress(id, whoIs(req), body, addressId);
  }

  @TenantRoute({ permission: "customers.edit", write: true })
  @Delete(":id/addresses/:addressId")
  removeAddress(@Param("id", ParseUUIDPipe) id: string, @Param("addressId", ParseUUIDPipe) addressId: string) {
    return this.svc.removeAddress(id, addressId);
  }
}

const GROUPS = { feature: "customers.groups", permission: "customers.edit", write: true } as const;
/** Groups give their customers a discount and a price list. */
@Controller("t/:slug/customer-groups")
export class CustomerGroupsController {
  constructor(@Inject(CustomersService) private readonly svc: CustomersService) {}

  @TenantRoute({ permission: "customers.view" })
  @Get()
  list() {
    return this.svc.groups();
  }

  /** Who bought enough for a higher dealer level. Moving them is a person's decision. */
  @TenantRoute({ feature: "pack.wholesale", permission: "customers.view" })
  @Get("suggestions")
  suggestions(@Req() req: TenantRequest) {
    return this.svc.suggestions(whoIs(req));
  }

  @TenantRoute(GROUPS)
  @Put("members/:customerId")
  move(@Req() req: TenantRequest, @Param("customerId", ParseUUIDPipe) customerId: string, @Body(new ZodPipe(CustomerGroupMove)) body: CustomerGroupMove) {
    return this.svc.moveTo(whoIs(req), customerId, body.groupId);
  }

  @TenantRoute(GROUPS)
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(CustomerGroupInput)) body: CustomerGroupInput) {
    return this.svc.saveGroup(whoIs(req), body);
  }

  @TenantRoute(GROUPS)
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CustomerGroupInput)) body: CustomerGroupInput) {
    return this.svc.saveGroup(whoIs(req), body, id);
  }

  @TenantRoute({ permission: "customers.edit", write: true })
  @Delete(":id")
  remove(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removeGroup(whoIs(req), id);
  }
}

@Module({ controllers: [CustomersController, CustomerGroupsController], providers: [CustomersService], exports: [CustomersService] })
export class CustomersModule {}
