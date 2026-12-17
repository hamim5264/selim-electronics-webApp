import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { OrderServicesModule } from "../orders/order-services.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { GrowthServicesModule } from "../growth/growth-services.module.js";
import { AccountsService } from "./accounts.service.js";
import { Captcha } from "./captcha.js";
import { CheckoutService } from "./checkout.service.js";
import { DomainLookup } from "./dns.js";
import { DomainsService } from "./domains.service.js";
import { OnlineStoreController } from "./online-store.controller.js";
import { OnlineStoreService } from "./online-store.service.js";
import { NoticeServicesModule } from "../notices/notices.module.js";
import { EnquiriesService } from "./enquiries.service.js";
import { FeedService } from "./feed.service.js";
import { SalesPagesController } from "./sales-pages.controller.js";
import { SalesPagesService } from "./sales-pages.service.js";
import { StoreGrowthController } from "./store-growth.controller.js";
import { StoreCache } from "./store-cache.js";
import { StoreGuard } from "./store-guard.js";
import { InternalDomainsController, StoreController } from "./store.controller.js";
import { StoreService } from "./store.service.js";

/** Domains without their routes: the worker looks at them too. */
@Module({ imports: [CouriersModule], providers: [DomainsService, DomainLookup], exports: [DomainsService] })
export class DomainServicesModule {}

/** Shops' public websites and the screens shops run them from. */
@Module({
  imports: [AuthModule, CouriersModule, OrderServicesModule, PaymentsModule, DomainServicesModule, GrowthServicesModule, NoticeServicesModule],
  controllers: [StoreController, StoreGrowthController, OnlineStoreController, SalesPagesController, InternalDomainsController],
  providers: [SalesPagesService, EnquiriesService, FeedService, StoreService, CheckoutService, AccountsService, OnlineStoreService, Captcha, StoreGuard, StoreCache],
})
export class StorefrontModule {}
