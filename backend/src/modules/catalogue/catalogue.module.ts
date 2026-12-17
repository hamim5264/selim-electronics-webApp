import { Module } from "@nestjs/common";
import { IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ProductsController, SetupController } from "./catalogue.controller.js";
import { ImportService } from "./import.service.js";
import { ProductsService } from "./products.service.js";
import { SetupService } from "./setup.service.js";

@Module({ controllers: [SetupController, ProductsController], providers: [SetupService, ProductsService, ImportService, IdempotencyInterceptor], exports: [ImportService, ProductsService, SetupService] })
export class CatalogueModule {}
