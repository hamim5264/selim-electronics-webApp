import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ContextModule } from "./common/context/context.module.js";
import { AllExceptionsFilter } from "./common/errors/exception.filter.js";
import { LoggingModule } from "./common/logging/logging.module.js";
import { ConfigModule } from "./config/config.module.js";
import { DbModule } from "./db/db.module.js";
import { AccessModule } from "./modules/access/access.module.js";
import { DocsModule } from "./modules/docs/docs.module.js";
import { ApplicationsModule } from "./modules/applications/applications.module.js";
import { PlatformAdminModule } from "./modules/platform-admin/platform-admin.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { PlatformAuthModule } from "./modules/platform-auth/platform-auth.module.js";
import { SupportModule } from "./modules/support/support.module.js";
import { TenancyModule } from "./modules/tenancy/tenancy.module.js";
import { BranchesModule } from "./modules/branches/branches.module.js";
import { HrModule } from "./modules/hr/hr.module.js";
import { StaffModule } from "./modules/staff/staff.module.js";
import { CatalogueModule } from "./modules/catalogue/catalogue.module.js";
import { FilesModule } from "./modules/files/files.module.js";
import { PurchasesModule } from "./modules/purchases/purchases.module.js";
import { StockModule } from "./modules/stock/stock.module.js";
import { CouriersModule } from "./modules/couriers/couriers.module.js";
import { DeliveryModule } from "./modules/delivery/delivery.module.js";
import { HooksModule } from "./modules/hooks/hooks.module.js";
import { LiveModule } from "./modules/live/live.module.js";
import { MessagingModule } from "./modules/messaging/messaging.module.js";
import { NoticeServicesModule, NoticesModule } from "./modules/notices/notices.module.js";
import { OrdersModule } from "./modules/orders/orders.module.js";
import { CashModule } from "./modules/cash/cash.module.js";
import { CustomersModule } from "./modules/customers/customers.module.js";
import { ExpensesModule } from "./modules/expenses/expenses.module.js";
import { KhataModule } from "./modules/khata/khata.module.js";
import { PromotionsModule } from "./modules/promotions/promotions.module.js";
import { RewardsModule } from "./modules/rewards/rewards.module.js";
import { StorefrontModule } from "./modules/storefront/storefront.module.js";
import { PosModule } from "./modules/pos/pos.module.js";
import { SalesModule } from "./modules/sales/sales.module.js";
import { AccountsModule } from "./modules/accounts/accounts.module.js";
import { QuotationsModule } from "./modules/quotations/quotations.module.js";
import { TargetsModule } from "./modules/targets/targets.module.js";
import { ReportsModule } from "./modules/reports/reports.module.js";
import { ShopSettingsModule } from "./modules/shop-settings/shop-settings.module.js";
import { PlatformJobsModule } from "./jobs/platform.jobs.js";
import { KistiModule } from "./modules/kisti/kisti.module.js";
import { ServiceDeskModule } from "./modules/service/service.module.js";
import { UsedGoodsModule } from "./modules/used-goods/used-goods.module.js";
import { BillingJobsModule } from "./jobs/billing.jobs.js";
import { GrowthJobsModule } from "./jobs/growth.jobs.js";
import { GrowthModule } from "./modules/growth/growth.module.js";
import { BillingModule } from "./modules/billing/billing.module.js";
import { ShopJobsModule } from "./jobs/shop.jobs.js";
import { ShopQueueModule } from "./jobs/shop-queue.js";
import { OutboxModule } from "./modules/outbox/people-messages.js";
import { ProblemLogModule } from "./modules/problems/problem-log.js";
import { DatabaseModule } from "./modules/database/database.controller.js";
import { ProblemsModule } from "./modules/problems/problems.controller.js";
import { StorageModule } from "./storage/storage.js";
import { OwnDataModule } from "./modules/own-data/own-data.module.js";
import { OpenApiModule } from "./modules/open-api/open-api.module.js";
import { WebAppModule } from "./modules/web-app/web-app.module.js";
import { RedisModule } from "./redis/redis.module.js";

// Order matters: the request context (ContextModule) must be set up before logging reads it.
@Module({
  imports: [
    ConfigModule,
    ContextModule,
    LoggingModule,
    DbModule,
    RedisModule,
    ProblemLogModule,
    ProblemsModule,
    DatabaseModule,
    OutboxModule,
    AuthModule,
    TenancyModule,
    HealthModule,
    PlatformAuthModule,
    ApplicationsModule,
    PlatformAdminModule,
    BillingModule,
    AccessModule,
    SupportModule,
    BranchesModule,
    StaffModule,
    HrModule,
    StorageModule,
    ShopQueueModule,
    FilesModule,
    CatalogueModule,
    StockModule,
    PurchasesModule,
    ShopSettingsModule,
    CustomersModule,
    CashModule,
    KhataModule,
    PromotionsModule,
    RewardsModule,
    ExpensesModule,
    SalesModule,
    KistiModule,
    ServiceDeskModule,
    UsedGoodsModule,
    PosModule,
    LiveModule,
    MessagingModule,
    NoticeServicesModule,
    NoticesModule,
    CouriersModule,
    OrdersModule,
    DeliveryModule,
    HooksModule,
    StorefrontModule,
    GrowthModule,
    ReportsModule,
    AccountsModule,
    QuotationsModule,
    TargetsModule,
    OwnDataModule,
    OpenApiModule,
    WebAppModule,
    ShopJobsModule,
    BillingJobsModule,
    GrowthJobsModule,
    PlatformJobsModule,
    DocsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
