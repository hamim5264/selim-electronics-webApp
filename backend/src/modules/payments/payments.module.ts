import { Module } from "@nestjs/common";
import { CouriersModule } from "../couriers/couriers.module.js";
import { OrderServicesModule } from "../orders/order-services.module.js";
import { PaymentsService } from "./payments.service.js";
import { SslCommerz } from "./sslcommerz.js";

/** Online payments without their routes: the website, the gateway's reports and the worker use them. */
@Module({ imports: [CouriersModule, OrderServicesModule], providers: [PaymentsService, SslCommerz], exports: [PaymentsService] })
export class PaymentsModule {}
