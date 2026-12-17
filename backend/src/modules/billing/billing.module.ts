import { Module } from "@nestjs/common";
import { CouriersModule } from "../couriers/couriers.module.js";
import { SslCommerz } from "../payments/sslcommerz.js";
import { BillingController, BillingGatewayController, PlatformBillingController } from "./billing.controller.js";
import { BillingEngine } from "./engine.js";
import { BillingService } from "./billing.service.js";
import { BillingPayService } from "./pay.service.js";
import { PlatformBillingService } from "./platform-billing.service.js";

/** The services on their own: the worker runs the hourly job with them. */
@Module({ imports: [CouriersModule], providers: [BillingEngine, BillingService, BillingPayService, PlatformBillingService, SslCommerz], exports: [BillingEngine, BillingService, BillingPayService, PlatformBillingService] })
export class BillingServicesModule {}

@Module({ imports: [BillingServicesModule], controllers: [BillingController, BillingGatewayController, PlatformBillingController] })
export class BillingModule {}
