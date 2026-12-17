import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { newId } from "../../common/ids.js";
import { ShopQueue } from "../../jobs/shop-queue.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { HistoryService } from "../couriers/history.service.js";
import { MessagesModule } from "../khata/khata.module.js";
import { OrderServicesModule } from "../orders/order-services.module.js";
import { CampaignsService } from "./campaigns.service.js";
import { DraftsService } from "./drafts.service.js";
import { GrowthService } from "./growth.service.js";
import { OrderMessages } from "./order-messages.js";
import { TrackingService } from "./tracking.service.js";
import { onGrowthWork } from "./wake.js";
import { WalletService } from "./wallet.service.js";
import { WhatsappService } from "./whatsapp.service.js";

const SOON_MS = 300;

/** Sends what orders, carts and campaigns left to send. Asked right after something happened, and every two minutes anyway. */
@Injectable()
export class GrowthRunner implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Growth");
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private stop?: () => void;
  constructor(
    @Inject(ShopQueue) private readonly queue: ShopQueue, @Inject(OrderMessages) private readonly orders: OrderMessages, @Inject(TrackingService) private readonly tracking: TrackingService, @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(DraftsService) private readonly drafts: DraftsService, @Inject(HistoryService) private readonly past: HistoryService,
  ) {}

  onModuleInit(): void {
    this.stop = onGrowthWork((tenantId) => this.soon(tenantId));
  }
  onModuleDestroy(): void {
    this.stop?.();
    for (const t of this.timers.values()) clearTimeout(t);
  }
  /** A burst of changes is one job. */
  private soon(tenantId: string): void {
    if (this.timers.has(tenantId)) return;
    this.timers.set(tenantId, setTimeout(() => {
      this.timers.delete(tenantId);
      this.queue.add("shop.growth", { tenantId, id: newId() }).catch(() => this.log.warn({ tenantId }, "growth job not queued: the next round finds the work"));
    }, SOON_MS));
  }

  async run(tenantId: string, now = new Date()): Promise<void> {
    await this.orders.run(tenantId, now);
    await this.tracking.run(tenantId, now);
    if (await this.campaigns.run(tenantId, now)) this.soon(tenantId);
  }
  async round(tenantId: string, now = new Date()): Promise<void> {
    await this.drafts.remind(tenantId, now);
    await this.run(tenantId, now);
  }
  async sweep(tenantId: string, now = new Date()): Promise<number> {
    return (await this.drafts.sweep(tenantId, now)) + (await this.tracking.sweep(tenantId, now)) + (await this.past.sweep(tenantId, now));
  }
}

const PARTS = [GrowthService, OrderMessages, TrackingService, DraftsService, WalletService, WhatsappService, CampaignsService, GrowthRunner];
/** The growth tools without their routes: the website and the worker use them too. */
@Module({ imports: [MessagesModule, CouriersModule, OrderServicesModule], providers: PARTS, exports: PARTS })
export class GrowthServicesModule {}
