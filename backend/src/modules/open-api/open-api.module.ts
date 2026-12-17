import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { CursorQuery } from "@devengine/contracts/common";
import {
  ApiKeyInput, EndpointInput, OpenCustomer, OpenCustomerInput, OpenCustomerPage, OpenCustomerQuery, OpenOrder, OpenOrderInput, OpenOrderPage, OpenOrderQuery, OpenProduct, OpenProductInput, OpenProductPage, OpenProductQuery, OpenSale, OpenSalePage, OpenSaleQuery, OpenStockPage, OpenStockQuery,
} from "@devengine/contracts/open-data";
import type { z } from "zod";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { CatalogueModule } from "../catalogue/catalogue.module.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { CustomersModule } from "../customers/customers.module.js";
import { OrderServicesModule } from "../orders/order-services.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { KeysService } from "./keys.service.js";
import { OpenGuard, OpenRoute, type OpenRequest } from "./open.guard.js";
import { OpenService } from "./open.service.js";
import { WebhooksService } from "./webhooks.service.js";

const SEE = { feature: "api.access", permission: "settings.view" } as const;
const SET = { feature: "api.access", permission: "settings.manage", write: true } as const;

/** Settings → API: the shop's keys and the addresses it is told things at. */
@Controller("t/:slug/api")
export class ApiSettingsController {
  constructor(@Inject(KeysService) private readonly keys: KeysService, @Inject(WebhooksService) private readonly hooks: WebhooksService) {}

  @TenantRoute(SEE)
  @Get()
  setup() {
    return this.keys.setup();
  }
  @TenantRoute(SET)
  @Post("keys")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(ApiKeyInput)) body: ApiKeyInput) {
    return this.keys.create(whoIs(req), body);
  }
  @TenantRoute({ ...SET, write: false })
  @Post("keys/:id/revoke")
  @HttpCode(200)
  revoke(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.keys.revoke(whoIs(req), id);
  }
  @TenantRoute(SET)
  @Post("webhooks")
  add(@Req() req: TenantRequest, @Body(new ZodPipe(EndpointInput)) body: EndpointInput) {
    return this.hooks.save(whoIs(req), body);
  }
  @TenantRoute(SET)
  @Put("webhooks/:id")
  change(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(EndpointInput)) body: EndpointInput) {
    return this.hooks.save(whoIs(req), body, id);
  }
  @TenantRoute({ ...SET, write: false })
  @Delete("webhooks/:id")
  @HttpCode(204)
  remove(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.hooks.remove(whoIs(req), id);
  }
  @TenantRoute(SET)
  @Post("webhooks/:id/secret")
  @HttpCode(200)
  secret(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.hooks.renew(whoIs(req), id);
  }
  @TenantRoute(SET)
  @Post("webhooks/:id/test")
  @HttpCode(200)
  test(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.hooks.test(whoIs(req), id);
  }
  @TenantRoute(SEE)
  @Get("webhooks/:id/deliveries")
  deliveries(@Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(CursorQuery)) q: z.infer<typeof CursorQuery>) {
    return this.hooks.deliveries(id, q.cursor);
  }
  @TenantRoute(SET)
  @Post("deliveries/:id/again")
  @HttpCode(200)
  again(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.hooks.again(whoIs(req), id);
  }
}

/** The API other software uses, with a key of the shop. Stable: fields are added, never renamed or removed. */
@Controller("open")
export class OpenApiController {
  constructor(@Inject(OpenService) private readonly svc: OpenService) {}

  @OpenRoute({ scope: "products.read", response: OpenProductPage, summary: "Products, newest first. With updatedSince: what changed, oldest change first." })
  @Get("products")
  products(@Query(new ZodPipe(OpenProductQuery)) q: OpenProductQuery) {
    return this.svc.products(q);
  }
  @OpenRoute({ scope: "products.read", response: OpenProduct, summary: "One product." })
  @Get("products/:id")
  product(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.product(id);
  }
  @OpenRoute({ scope: "products.write", write: true, response: OpenProduct, summary: "Add a product." })
  @Idempotent()
  @Post("products")
  addProduct(@Req() req: OpenRequest, @Body(new ZodPipe(OpenProductInput)) body: OpenProductInput) {
    return this.svc.addProduct(req.openWho!, body);
  }
  @OpenRoute({ scope: "stock.read", response: OpenStockPage, summary: "Stock of each product at each branch." })
  @Get("stock")
  stock(@Query(new ZodPipe(OpenStockQuery)) q: OpenStockQuery) {
    return this.svc.stock(q);
  }
  @OpenRoute({ scope: "customers.read", response: OpenCustomerPage, summary: "Customers with what they owe, newest first." })
  @Get("customers")
  customers(@Query(new ZodPipe(OpenCustomerQuery)) q: OpenCustomerQuery) {
    return this.svc.customers(q);
  }
  @OpenRoute({ scope: "customers.read", response: OpenCustomer, summary: "One customer." })
  @Get("customers/:id")
  customer(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.customer(id);
  }
  @OpenRoute({ scope: "customers.write", write: true, response: OpenCustomer, summary: "Add a customer." })
  @Idempotent()
  @Post("customers")
  addCustomer(@Req() req: OpenRequest, @Body(new ZodPipe(OpenCustomerInput)) body: OpenCustomerInput) {
    return this.svc.addCustomer(req.openWho!, body);
  }
  @OpenRoute({ scope: "orders.read", response: OpenOrderPage, summary: "Orders, newest first." })
  @Get("orders")
  orders(@Query(new ZodPipe(OpenOrderQuery)) q: OpenOrderQuery) {
    return this.svc.list(q);
  }
  @OpenRoute({ scope: "orders.read", response: OpenOrder, summary: "One order." })
  @Get("orders/:id")
  order(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.order(id);
  }
  @OpenRoute({ scope: "orders.write", write: true, response: OpenOrder, summary: "Create an order. It waits in the shop's order list as new; cash is collected on delivery." })
  @Idempotent()
  @Post("orders")
  addOrder(@Req() req: OpenRequest, @Body(new ZodPipe(OpenOrderInput)) body: OpenOrderInput) {
    return this.svc.addOrder(req.openWho!, body);
  }
  @OpenRoute({ scope: "sales.read", response: OpenSalePage, summary: "Sales, newest first." })
  @Get("sales")
  sales(@Query(new ZodPipe(OpenSaleQuery)) q: OpenSaleQuery) {
    return this.svc.sales(q);
  }
  @OpenRoute({ scope: "sales.read", response: OpenSale, summary: "One sale." })
  @Get("sales/:id")
  sale(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.sale(id);
  }
}

/** Sending on its own: the worker does it. */
@Module({ imports: [CouriersModule], providers: [WebhooksService], exports: [WebhooksService] })
export class WebhookServicesModule {}

@Module({ imports: [WebhookServicesModule, CatalogueModule, CustomersModule, OrderServicesModule], controllers: [ApiSettingsController, OpenApiController], providers: [KeysService, OpenService, OpenGuard, IdempotencyInterceptor] })
export class OpenApiModule {}
