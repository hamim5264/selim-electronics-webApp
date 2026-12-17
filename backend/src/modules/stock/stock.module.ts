import { Module } from "@nestjs/common";
import { IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { CountsService } from "./counts.service.js";
import { SerialsController, SerialsService } from "./serials.service.js";
import { StockController, TransfersController } from "./stock.controller.js";
import { StockService } from "./stock.service.js";
import { TransfersService } from "./transfers.service.js";

/** Levels, movement history, adjustments, counts and transfers. Other modules change stock through StockBook. */
@Module({ controllers: [StockController, TransfersController, SerialsController], providers: [StockService, CountsService, TransfersService, SerialsService, IdempotencyInterceptor], exports: [StockService] })
export class StockModule {}
