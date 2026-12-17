import { noteProblem } from "../common/errors/problems.js";
import { jobFailed } from "./failed.js";
import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { ENV, jobsInApi, type Env } from "../config/env.js";
import { PlatformDb } from "../db/platform-db.js";
import { TenantDb } from "../db/tenant-db.js";
import { CatalogueModule } from "../modules/catalogue/catalogue.module.js";
import { ImportService } from "../modules/catalogue/import.service.js";
import { FilesModule } from "../modules/files/files.module.js";
import { FilesService } from "../modules/files/files.service.js";
import { MessagesModule } from "../modules/khata/khata.module.js";
import { Messages } from "../modules/khata/messages.service.js";
import { KistiServicesModule } from "../modules/kisti/kisti.module.js";
import { KistiService } from "../modules/kisti/kisti.service.js";
import { checkLedgers } from "../modules/money/ledgers.js";
import { RewardsModule } from "../modules/rewards/rewards.module.js";
import { RewardsService } from "../modules/rewards/rewards.service.js";
import { checkReserved, checkStock } from "../modules/stock/stock.service.js";
import { HookServicesModule } from "../modules/hooks/hooks.module.js";
import { HooksService } from "../modules/hooks/hooks.service.js";
import { BookingService } from "../modules/orders/booking.service.js";
import { OrderServicesModule } from "../modules/orders/order-services.module.js";
import { Notices } from "../modules/notices/notices.service.js";
import { OrdersService, ordersThisMonth } from "../modules/orders/orders.service.js";
import { PaymentsModule } from "../modules/payments/payments.module.js";
import { PaymentsService } from "../modules/payments/payments.service.js";
import { DomainsService } from "../modules/storefront/domains.service.js";
import { DomainServicesModule } from "../modules/storefront/storefront.module.js";
import { ExportsService } from "../modules/reports/exports.service.js";
import { ReportServicesModule } from "../modules/reports/reports.module.js";
import { ShopCareServicesModule } from "../modules/shop-care/shop-care.module.js";
import { EXPORT_KEEP_MS, ShopExportService } from "../modules/shop-care/shop-export.service.js";
import { dataCopyNotice } from "@devengine/core/notices";
import { EntitlementsService } from "../modules/tenancy/entitlements.service.js";
import { systemWho } from "../modules/tenancy/who.js";
import { setUsage } from "../db/usage.js";
import { SHOP_QUEUE, closeSoon, type ShopJob } from "./shop-queue.js";
import { sweepHeld } from "../modules/pos/held.js";
import { GrowthRunner, GrowthServicesModule } from "../modules/growth/growth-services.module.js";
import { MovingServicesModule } from "../modules/own-data/own-data.module.js";
import { MovingService } from "../modules/own-data/moving.service.js";
import { WebhookServicesModule } from "../modules/open-api/open-api.module.js";
import { WebhooksService } from "../modules/open-api/webhooks.service.js";
import { ShopBrand } from "../modules/shop-settings/shop-brand.js";
import { ShopSettingsModule } from "../modules/shop-settings/shop-settings.module.js";

const DAY_MS = 24 * 3600_000;
export const NIGHTLY_QUEUE = "nightly";
export const PARCEL_QUEUE = "parcels";
export const STORE_QUEUE = "stores";

/** Work outside requests: photo processing, product imports, reminders, and the nightly checks and clean-up. */
@Injectable()
export class ShopJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("ShopJobs");
  private readonly connections: Redis[] = [];
  private readonly workers: Worker[] = [];
  private nightly?: Queue;
  private parcels?: Queue;
  private stores?: Queue;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PlatformDb) private readonly platformDb: PlatformDb,
    @Inject(TenantDb) private readonly tenantDb: TenantDb,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(ImportService) private readonly imports: ImportService,
    @Inject(Messages) private readonly messages: Messages,
    @Inject(KistiService) private readonly kisti: KistiService,
    @Inject(RewardsService) private readonly rewards: RewardsService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(BookingService) private readonly booking: BookingService,
    @Inject(HooksService) private readonly hooks: HooksService,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(DomainsService) private readonly domains: DomainsService,
    @Inject(Notices) private readonly notices: Notices,
    @Inject(ShopBrand) private readonly brand: ShopBrand,
    @Inject(ExportsService) private readonly exports: ExportsService,
    @Inject(ShopExportService) private readonly shopExports: ShopExportService,
    @Inject(GrowthRunner) private readonly growth: GrowthRunner,
    @Inject(MovingService) private readonly moving: MovingService,
    @Inject(WebhooksService) private readonly webhooks: WebhooksService,
  ) {}

  /**
   * ledgers.verify: every stock level must equal the sum of its movements, and every balance (khata, points, gift
   * cards, suppliers) its ledger. A difference is a bug,
   * so it's logged as an error and sent to Sentry (ids only); nothing is changed by itself.
   */
  async verifyLedgers(): Promise<{ shops: number; wrong: string[] }> {
    const tenants = await this.shops("jobs.ledgers_verify");
    const wrong: string[] = [];
    for (const id of tenants) {
      const r = await this.tenantDb.runAs(id, checkStock, { timeout: 120_000 });
      const money = await this.tenantDb.runAs(id, checkLedgers, { timeout: 120_000 });
      const held = await this.tenantDb.runAs(id, checkReserved, { timeout: 120_000 });
      if (r.ok && !money.length && !held.length) continue;
      wrong.push(id);
      if (!r.ok) this.report(id, "stock levels differ from their movements", r.mismatches);
      if (held.length) this.report(id, "reserved stock differs from what orders hold", held);
      if (money.length) this.report(id, "balances differ from their ledgers", money);
    }
    return { shops: tenants.length, wrong };
  }

  private report(tenantId: string, what: string, mismatches: unknown[]): void {
    this.log.error({ tenantId, mismatches: mismatches.slice(0, 20) }, what);
    noteProblem({ source: "job", place: "ledgers.verify", err: what, tenantId });
    Sentry.captureMessage(what, { level: "error", tags: { tenantId } });
  }

  /** One shop's trouble must not stop the reminders or expiries of the others. */
  private async each(name: string, fn: (tenantId: string) => Promise<number>): Promise<number> {
    let n = 0;
    for (const id of await this.shops(`jobs.${name.replace(".", "_")}`)) {
      try {
        n += await fn(id);
      } catch (err) {
        this.log.error({ err, job: name, tenantId: id }, "job failed for a shop");
        noteProblem({ source: "job", place: name, err, tenantId: id });
        Sentry.captureException(err, { tags: { tenantId: id, job: name } });
      }
    }
    return n;
  }

  /** khata.remind: 10:00, what is due today. */
  remind(now = new Date()): Promise<number> {
    return this.each("khata.remind", async (id) => (await this.messages.remind(id, now)) + (await this.kisti.remind(id, now)));
  }
  /** messages.dispatch: every 15 minutes, for what waited for the quiet hours to end. */
  dispatch(now = new Date()): Promise<number> {
    return this.each("messages.dispatch", (id) => this.messages.dispatch(id, now));
  }
  /** sms.reports: every 15 minutes, which messages arrived. */
  smsReports(now = new Date()): Promise<number> {
    return this.each("sms.reports", (id) => this.messages.reports(id, now));
  }
  /** notify.scan: every 15 minutes, notices that no single action causes. */
  scanNotices(now = new Date()): Promise<number> {
    return this.each("notify.scan", (id) => this.notices.scan(id, now));
  }
  expireRewards(now = new Date()): Promise<number> {
    return this.each("loyalty.expire", async (id) => (await this.rewards.expirePoints(id, now)) + (await this.rewards.expireCards(id, now)));
  }

  /** orders.autocancel: every hour, orders nobody confirmed in time. */
  autoCancel(now = new Date()): Promise<number> {
    return this.each("orders.autocancel", async (id) => this.orders.autoCancel(systemWho(await this.entitlements.load(id)), now));
  }
  /** courier.poll: every 15 minutes, for couriers that don't report by themselves. */
  pollCouriers(now = new Date()): Promise<number> {
    return this.each("courier.poll", (id) => this.booking.poll(id, now));
  }
  /** hooks.sweep: every 5 minutes, courier reports that couldn't be worked on when they came. */
  sweepHooks(now = new Date()): Promise<number> {
    return this.each("hooks.sweep", (id) => this.hooks.sweep(id, now));
  }
  /** payments.expire: every 5 minutes, orders that wait for an online payment. */
  expirePayments(now = new Date()): Promise<number> {
    return this.each("payments.expire", (id) => this.payments.expire(id, now));
  }
  /** domains.verify: shops' own domains. */
  checkDomains(nightly: boolean, now = new Date()): Promise<number> {
    return this.each("domains.verify", (id) => this.domains.sweep(id, nightly, now));
  }
  /** webhooks.retry: every minute, what a shop's own address didn't take the first time. */
  retryWebhooks(now = new Date()): Promise<number> {
    return this.webhooks.sweep(now);
  }
  /** stores.sweep: sign-ins of websites' customers that ran out. */
  sweepStores(now = new Date()): Promise<number> {
    return this.each("stores.sweep", (id) => this.tenantDb.runAs(id, async (tx) => (await tx.storeSession.deleteMany({ where: { expiresAt: { lt: now } } })).count));
  }
  /** usage.month: the orders counter starts again on the first of the month. */
  resetMonth(now = new Date()): Promise<number> {
    return this.each("usage.month", (id) => this.tenantDb.runAs(id, async (tx) => (await setUsage(tx, id, "limit.orders_month", await ordersThisMonth(tx, now)), 1)));
  }

  /** exports.sweep: report files a day old. */
  sweepExports(now = new Date()): Promise<number> {
    return this.each("exports.sweep", (id) => this.exports.sweep(id, now));
  }

  /** held.sweep: sales on hold that nobody took in time. */
  sweepHeld(now = new Date()): Promise<number> {
    return this.each("held.sweep", (id) => this.tenantDb.runAs(id, (tx) => sweepHeld(tx, now)));
  }
  /** shop.export: the copy of a shop's data. Its owner hears when their own one is ready. */
  async exportShop(tenantId: string, id: string): Promise<void> {
    const made = await this.shopExports.run(tenantId, id);
    if (made?.kind === "owner" && made.byId) await this.tenantDb.runAs(tenantId, (tx) => this.notices.raise(tx, tenantId, dataCopyNotice(id, EXPORT_KEEP_MS / DAY_MS), { toUserId: made.byId! }));
  }

  async sweepFiles(): Promise<number> {
    let n = 0;
    for (const id of await this.shops("jobs.files_sweep")) {
      n += await this.files.sweep(id);
      await this.brand.keep(id); // logos saved before they had a public copy, or whose copy was cut short
    }
    return n;
  }

  /** At start: logos saved before they had a public copy get one now, not only tonight. */
  async publishBrands(): Promise<number> {
    let n = 0;
    for (const id of await this.shops("jobs.brand_publish")) if (await this.brand.keep(id)) n++;
    return n;
  }

  async onModuleInit(): Promise<void> {
    if (!this.env.IS_WORKER && !jobsInApi(this.env)) return;
    const work = new Worker<ShopJob>(
      SHOP_QUEUE,
      async (job) => {
        if (job.name === "image.process") await this.files.process(job.data.tenantId, job.data.id);
        else if (job.name === "products.import") await this.imports.run(job.data.tenantId, job.data.id);
        else if (job.name === "export.build") await this.exports.run(job.data.tenantId, job.data.id);
        else if (job.name === "shop.export") await this.exportShop(job.data.tenantId, job.data.id);
        else if (job.name === "data.import") await this.moving.run(job.data.tenantId, job.data.id);
        else if (job.name === "data.undo") await this.moving.runUndo(job.data.tenantId, job.data.id);
        else if (job.name === "webhook.send") await this.webhooks.send(job.data.tenantId);
        else if (job.name === "shop.growth") await this.growth.run(job.data.tenantId);
        else if (job.name === "notice.send") await this.notices.send(job.data.tenantId, job.data.id);
      },
      { connection: this.connect(), concurrency: 4 },
    );
    work.on("failed", (job, err) => {
      jobFailed(this.log, job, err, job?.data.tenantId);
      if (job?.name === "products.import" && job.attemptsMade >= (job.opts.attempts ?? 1)) void this.imports.fail(job.data.tenantId, job.data.id).catch(() => undefined);
      if ((job?.name === "data.import" || job?.name === "data.undo") && job.attemptsMade >= (job.opts.attempts ?? 1)) void this.moving.fail(job.data.tenantId, job.data.id).catch(() => undefined);
      if (job?.name === "export.build" && job.attemptsMade >= (job.opts.attempts ?? 1)) void this.exports.fail(job.data.tenantId, job.data.id).catch(() => undefined);
      if (job?.name === "shop.export" && job.attemptsMade >= (job.opts.attempts ?? 1)) void this.shopExports.fail(job.data.id).catch(() => undefined);
    });
    work.on("error", () => undefined);
    this.workers.push(work);
    if (this.env.NODE_ENV === "test") return;

    this.nightly = new Queue(NIGHTLY_QUEUE, { connection: this.connect() });
    const night = new Worker(
      NIGHTLY_QUEUE,
      async (job) => {
        if (job.name === "ledgers.verify") {
          const r = await this.verifyLedgers();
          this.log.log({ shops: r.shops, wrong: r.wrong.length }, "ledger check finished");
        } else if (job.name === "files.sweep") this.log.log({ removed: await this.sweepFiles() }, "unused files removed");
        else if (job.name === "brand.publish") this.log.log({ shops: await this.publishBrands() }, "shop logos published");
        else if (job.name === "exports.sweep") await this.sweepExports();
        else if (job.name === "held.sweep") this.log.log({ expired: await this.sweepHeld() }, "held sales let go");
        else if (job.name === "khata.remind") this.log.log({ reminders: await this.remind() }, "khata reminders done");
        else if (job.name === "messages.dispatch") {
          await this.dispatch();
          await this.smsReports();
        } else if (job.name === "notify.scan") await this.scanNotices();
        else if (job.name === "rewards.expire") await this.expireRewards();
        else if (job.name === "usage.month") await this.resetMonth();
      },
      { connection: this.connect(), concurrency: 1 },
    );
    night.on("failed", (job, err) => jobFailed(this.log, job, err));
    night.on("error", () => undefined);
    this.workers.push(night);
    // Couriers can be slow: their jobs have a worker of their own and can't hold up the reminders.
    this.parcels = new Queue(PARCEL_QUEUE, { connection: this.connect() });
    const road = new Worker(
      PARCEL_QUEUE,
      async (job) => {
        if (job.name === "courier.poll") await this.pollCouriers();
        else if (job.name === "hooks.sweep") await this.sweepHooks();
        else if (job.name === "orders.autocancel") this.log.log({ cancelled: await this.autoCancel() }, "unconfirmed orders cancelled");
      },
      { connection: this.connect(), concurrency: 2 },
    );
    road.on("failed", (job, err) => jobFailed(this.log, job, err));
    road.on("error", () => undefined);
    this.workers.push(road);
    // Money first: a payment must not wait for a courier or a name server that is slow.
    this.stores = new Queue(STORE_QUEUE, { connection: this.connect() });
    const web = new Worker(
      STORE_QUEUE,
      async (job) => {
        if (job.name === "payments.expire") await this.expirePayments();
        else if (job.name === "domains.verify") await this.checkDomains(false);
        else if (job.name === "domains.nightly") await this.checkDomains(true);
        else if (job.name === "stores.sweep") await this.sweepStores();
        else if (job.name === "webhooks.retry") await this.retryWebhooks();
      },
      { connection: this.connect(), concurrency: 2 },
    );
    web.on("failed", (job, err) => jobFailed(this.log, job, err));
    web.on("error", () => undefined);
    this.workers.push(web);
    await this.stores.upsertJobScheduler("payments.expire", { pattern: "*/5 * * * *", tz: "Asia/Dhaka" }, { name: "payments.expire" });
    await this.stores.upsertJobScheduler("domains.verify", { pattern: "*/10 * * * *", tz: "Asia/Dhaka" }, { name: "domains.verify" });
    await this.stores.upsertJobScheduler("domains.nightly", { pattern: "30 4 * * *", tz: "Asia/Dhaka" }, { name: "domains.nightly" });
    await this.stores.upsertJobScheduler("stores.sweep", { pattern: "0 4 * * *", tz: "Asia/Dhaka" }, { name: "stores.sweep" });
    await this.stores.upsertJobScheduler("webhooks.retry", { pattern: "* * * * *", tz: "Asia/Dhaka" }, { name: "webhooks.retry" });
    await this.parcels.upsertJobScheduler("courier.poll", { pattern: "*/15 * * * *", tz: "Asia/Dhaka" }, { name: "courier.poll" });
    await this.parcels.upsertJobScheduler("hooks.sweep", { pattern: "*/5 * * * *", tz: "Asia/Dhaka" }, { name: "hooks.sweep" });
    await this.parcels.upsertJobScheduler("orders.autocancel", { pattern: "20 * * * *", tz: "Asia/Dhaka" }, { name: "orders.autocancel" });
    await this.nightly.upsertJobScheduler("usage.month", { pattern: "1 0 1 * *", tz: "Asia/Dhaka" }, { name: "usage.month" });
    await this.nightly.upsertJobScheduler("ledgers.verify", { pattern: "0 3 * * *", tz: "Asia/Dhaka" }, { name: "ledgers.verify" });
    await this.nightly.upsertJobScheduler("files.sweep", { pattern: "45 3 * * *", tz: "Asia/Dhaka" }, { name: "files.sweep" });
    await this.nightly.upsertJobScheduler("exports.sweep", { pattern: "50 * * * *", tz: "Asia/Dhaka" }, { name: "exports.sweep" });
    await this.nightly.upsertJobScheduler("held.sweep", { pattern: "25 3 * * *", tz: "Asia/Dhaka" }, { name: "held.sweep" });
    await this.nightly.upsertJobScheduler("khata.remind", { pattern: "0 10 * * *", tz: "Asia/Dhaka" }, { name: "khata.remind" });
    await this.nightly.upsertJobScheduler("messages.dispatch", { pattern: "*/15 * * * *", tz: "Asia/Dhaka" }, { name: "messages.dispatch" });
    await this.nightly.upsertJobScheduler("notify.scan", { pattern: "7-59/15 * * * *", tz: "Asia/Dhaka" }, { name: "notify.scan" });
    await this.nightly.upsertJobScheduler("rewards.expire", { pattern: "15 2 * * *", tz: "Asia/Dhaka" }, { name: "rewards.expire" });
    await this.nightly.add("brand.publish", {}, { jobId: "brand.publish", removeOnComplete: true, removeOnFail: true }); // one at a time, however many servers start
  }

  async onModuleDestroy(): Promise<void> {
    await closeSoon([...this.workers, ...(this.nightly ? [this.nightly] : []), ...(this.parcels ? [this.parcels] : []), ...(this.stores ? [this.stores] : [])]);
    for (const c of this.connections) c.disconnect();
  }

  private connect(): Redis {
    const c = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    c.on("error", (err: Error) => this.log.warn({ err: err.message }, "Redis is not reachable"));
    this.connections.push(c);
    return c;
  }

  private async shops(action: string): Promise<string[]> {
    return (await this.platformDb.run(action, (tx) => tx.tenant.findMany({ where: { erasedAt: null }, select: { id: true } }))).map((t) => t.id);
  }
}

@Module({ imports: [FilesModule, ShopSettingsModule, CatalogueModule, MessagesModule, KistiServicesModule, RewardsModule, OrderServicesModule, HookServicesModule, PaymentsModule, DomainServicesModule, ReportServicesModule, ShopCareServicesModule, GrowthServicesModule, MovingServicesModule, WebhookServicesModule], providers: [ShopJobs] })
export class ShopJobsModule {}
