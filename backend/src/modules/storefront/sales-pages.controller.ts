import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, UseInterceptors } from "@nestjs/common";
import { EnquiryChange, EnquiryQuery } from "@devengine/contracts/enquiries";
import { ReviewDecision, ReviewQuery, SalesPageInput } from "@devengine/contracts/sales-pages";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { EnquiriesService } from "./enquiries.service.js";
import { SalesPagesService } from "./sales-pages.service.js";
import { StoreCache } from "./store-cache.js";

const VIEW = { feature: "storefront.builder", permission: "store.view" } as const;
const EDIT = { feature: "storefront.builder", permission: "store.edit", write: true } as const;
const slugOf = (req: TenantRequest) => req.tenantState!.tenant.slug;

/** The shop's side of sales pages and of what buyers wrote. */
@UseInterceptors(StoreCache)
@Controller("t/:slug")
export class SalesPagesController {
  constructor(@Inject(SalesPagesService) private readonly svc: SalesPagesService, @Inject(EnquiriesService) private readonly enquiries: EnquiriesService) {}

  @TenantRoute(VIEW)
  @Get("sales-pages")
  list(@Req() req: TenantRequest) {
    return this.svc.list(whoIs(req), slugOf(req));
  }
  @TenantRoute(VIEW)
  @Get("sales-pages/:id")
  get(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(whoIs(req), slugOf(req), id);
  }
  /** The page's own id, made by the browser: saving twice is one page. */
  @TenantRoute(EDIT)
  @Put("sales-pages/:id")
  save(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SalesPageInput)) body: SalesPageInput) {
    return this.svc.save(whoIs(req), slugOf(req), id, body);
  }
  @TenantRoute({ permission: "store.edit", write: true })
  @Delete("sales-pages/:id")
  @HttpCode(204)
  remove(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.svc.remove(whoIs(req), id);
  }

  /** What people wrote from the website. */
  @TenantRoute({ feature: "storefront.basic", permission: "store.view" })
  @Get("enquiries")
  asked(@Query(new ZodPipe(EnquiryQuery)) q: EnquiryQuery) {
    return this.enquiries.list(q.status);
  }
  @TenantRoute({ feature: "storefront.basic", permission: "store.edit", write: true })
  @Put("enquiries/:id")
  @HttpCode(204)
  answer(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(EnquiryChange)) body: EnquiryChange): Promise<void> {
    return this.enquiries.change(whoIs(req), id, body);
  }

  @TenantRoute({ feature: "storefront.basic", permission: "store.view" })
  @Get("reviews")
  reviews(@Query(new ZodPipe(ReviewQuery)) q: ReviewQuery) {
    return this.svc.reviews(q.status);
  }
  @TenantRoute({ feature: "storefront.basic", permission: "store.edit", write: true })
  @Post("reviews/:id")
  @HttpCode(204)
  decide(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReviewDecision)) body: { approve: boolean }): Promise<void> {
    return this.svc.decide(whoIs(req), id, body.approve);
  }
}
