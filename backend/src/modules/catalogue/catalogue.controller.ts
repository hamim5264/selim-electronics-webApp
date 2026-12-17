import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { ArchiveInput, BrandInput, CategoryInput, ImportInput, PriceListInput, ProductInput, ProductQuery, SizeChartInput, UnitInput } from "@devengine/contracts/catalogue";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { versionFrom } from "../../common/validation/if-match.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ImportService } from "./import.service.js";
import { ProductsService } from "./products.service.js";
import { SetupService } from "./setup.service.js";

const EDIT = { permission: "products.edit", write: true } as const;
const UNITS = { ...EDIT, feature: "catalog.units" } as const;
const LISTS = { ...EDIT, feature: "catalog.price_lists" } as const;
const CHARTS = { ...EDIT, feature: "pack.fashion" } as const;

@Controller("t/:slug")
export class SetupController {
  constructor(@Inject(SetupService) private readonly svc: SetupService) {}

  @TenantRoute({ permission: "products.view" })
  @Get("catalogue/setup")
  all() {
    return this.svc.all();
  }

  @TenantRoute(EDIT)
  @Post("categories")
  createCategory(@Req() req: TenantRequest, @Body(new ZodPipe(CategoryInput)) body: CategoryInput) {
    return this.svc.saveCategory(whoIs(req), body);
  }

  @TenantRoute(EDIT)
  @Put("categories/:id")
  updateCategory(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CategoryInput)) body: CategoryInput) {
    return this.svc.saveCategory(whoIs(req), body, id);
  }

  @TenantRoute(EDIT)
  @Post("categories/:id/archive")
  @HttpCode(200)
  archiveCategory(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ArchiveInput)) body: ArchiveInput) {
    return this.svc.archiveCategory(id, body.archived);
  }

  @TenantRoute(EDIT)
  @Post("brands")
  createBrand(@Req() req: TenantRequest, @Body(new ZodPipe(BrandInput)) body: BrandInput) {
    return this.svc.saveBrand(whoIs(req), body);
  }

  @TenantRoute(EDIT)
  @Put("brands/:id")
  updateBrand(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(BrandInput)) body: BrandInput) {
    return this.svc.saveBrand(whoIs(req), body, id);
  }

  @TenantRoute(EDIT)
  @Post("brands/:id/archive")
  @HttpCode(200)
  archiveBrand(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ArchiveInput)) body: ArchiveInput) {
    return this.svc.archiveBrand(id, body.archived);
  }

  @TenantRoute(UNITS)
  @Post("units")
  createUnit(@Req() req: TenantRequest, @Body(new ZodPipe(UnitInput)) body: UnitInput) {
    return this.svc.saveUnit(whoIs(req), body);
  }

  @TenantRoute(UNITS)
  @Put("units/:id")
  updateUnit(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(UnitInput)) body: UnitInput) {
    return this.svc.saveUnit(whoIs(req), body, id);
  }

  @TenantRoute(UNITS)
  @Delete("units/:id")
  removeUnit(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removeUnit(id);
  }

  @TenantRoute(LISTS)
  @Post("price-lists")
  createList(@Req() req: TenantRequest, @Body(new ZodPipe(PriceListInput)) body: PriceListInput) {
    return this.svc.savePriceList(whoIs(req), body);
  }

  @TenantRoute(LISTS)
  @Put("price-lists/:id")
  updateList(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PriceListInput)) body: PriceListInput) {
    return this.svc.savePriceList(whoIs(req), body, id);
  }

  @TenantRoute(LISTS)
  @Delete("price-lists/:id")
  @HttpCode(204)
  removeList(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removePriceList(whoIs(req), id);
  }

  @TenantRoute(CHARTS)
  @Post("size-charts")
  createChart(@Req() req: TenantRequest, @Body(new ZodPipe(SizeChartInput)) body: SizeChartInput) {
    return this.svc.saveSizeChart(whoIs(req), body);
  }

  @TenantRoute(CHARTS)
  @Put("size-charts/:id")
  updateChart(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SizeChartInput)) body: SizeChartInput) {
    return this.svc.saveSizeChart(whoIs(req), body, id);
  }

  @TenantRoute(CHARTS)
  @Delete("size-charts/:id")
  @HttpCode(204)
  removeChart(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removeSizeChart(whoIs(req), id);
  }
}

@Controller("t/:slug/products")
export class ProductsController {
  constructor(@Inject(ProductsService) private readonly svc: ProductsService, @Inject(ImportService) private readonly imports: ImportService) {}

  @TenantRoute({ permission: "products.view" })
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(ProductQuery)) q: ProductQuery) {
    return this.svc.list(whoIs(req), q);
  }

  // Idempotent because a new product can bring opening stock.
  @TenantRoute({ permission: "products.create", write: true, limit: "limit.products" })
  @Idempotent()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(ProductInput)) body: ProductInput) {
    return this.svc.create(whoIs(req), body);
  }

  @TenantRoute({ feature: "catalog.bulk_import", permission: "products.create", write: true })
  @Idempotent()
  @Post("import")
  import(@Req() req: TenantRequest, @Body(new ZodPipe(ImportInput)) body: ImportInput) {
    return this.imports.start(whoIs(req), body);
  }

  @TenantRoute({ permission: "products.create" })
  @Get("imports/:id")
  importStatus(@Param("id", ParseUUIDPipe) id: string) {
    return this.imports.get(id);
  }

  @TenantRoute({ permission: "products.view" })
  @Get(":id")
  get(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.get(whoIs(req), id);
  }

  // Idempotent because new variants can bring opening stock.
  @TenantRoute(EDIT)
  @Idempotent()
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Headers("if-match") ifMatch: string | undefined, @Body(new ZodPipe(ProductInput)) body: ProductInput) {
    return this.svc.update(whoIs(req), id, versionFrom(ifMatch), body);
  }

  @TenantRoute(EDIT)
  @Post(":id/archive")
  @HttpCode(200)
  archive(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ArchiveInput)) body: ArchiveInput) {
    return this.svc.archive(whoIs(req), id, body.archived);
  }
}
