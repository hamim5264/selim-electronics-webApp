import { Module } from "@nestjs/common";
import { CouriersModule } from "../couriers/couriers.module.js";
import { BookingService } from "./booking.service.js";
import { OnlineOrders } from "./online.service.js";
import { OrdersService } from "./orders.service.js";
import { Parcels } from "./parcels.js";
import { Risk } from "./risk.js";

/** Orders without their routes: the worker uses them too. */
@Module({ imports: [CouriersModule], providers: [OrdersService, OnlineOrders, BookingService, Parcels, Risk], exports: [OrdersService, OnlineOrders, BookingService, Risk] })
export class OrderServicesModule {}
