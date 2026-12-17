import { Module } from "@nestjs/common";
import { IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { PurchasesController } from "./purchases.controller.js";
import { PurchasesService } from "./purchases.service.js";
import { ReorderController, ReorderService } from "./reorder.service.js";
import { SuppliersService } from "./suppliers.service.js";

@Module({ controllers: [PurchasesController, ReorderController], providers: [PurchasesService, SuppliersService, ReorderService, IdempotencyInterceptor] })
export class PurchasesModule {}
