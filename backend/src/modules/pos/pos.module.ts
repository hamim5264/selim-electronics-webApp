import { Controller, Get, Inject, Injectable, Module, Query, Req } from "@nestjs/common";
import { BootstrapQuery, type Bootstrap } from "@devengine/contracts/sales";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb } from "../../db/tenant-db.js";
import { findSessions, sessionView } from "../cash/sessions.js";
import { CatalogueModule } from "../catalogue/catalogue.module.js";
import { ProductsService } from "../catalogue/products.service.js";
import { SetupService } from "../catalogue/setup.service.js";
import { WITH_BALANCE, customerView, findGroups } from "../customers/customers.service.js";
import { tillOffers } from "../promotions/offers.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { StockModule } from "../stock/stock.module.js";
import { StockService } from "../stock/stock.service.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { inScope, whoIs, type Who } from "../tenancy/who.js";
import { HeldController, HeldService } from "./held.js";

/** A change is stamped when its transaction starts but seen when it commits: look back a little further. */
const OVERLAP_MS = 60_000;

@Injectable()
export class PosService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(ProductsService) private readonly products: ProductsService,
    @Inject(SetupService) private readonly setup: SetupService,
    @Inject(StockService) private readonly stock: StockService,
  ) {}

  async bootstrap(who: Who, q: BootstrapQuery): Promise<Bootstrap> {
    const at = new Date().toISOString();
    const since = q.since ? new Date(Date.parse(q.since) - OVERLAP_MS) : undefined;
    const [products, setup, stock, rest] = await Promise.all([
      this.products.changed(who, since), this.setup.all(), this.stock.overview(who, since),
      this.db.run(async (tx) => {
        const customers = who.can("customers.view") ? await tx.customer.findMany({ where: since ? { OR: [{ updatedAt: { gte: since } }, { balance: { updatedAt: { gte: since } } }] } : { archivedAt: null }, include: WITH_BALANCE, orderBy: { id: "desc" } }) : [];
        const sessions = who.can("cash.view") ? await findSessions(tx, { ...inScope(who), status: "open" }) : [];
        const receipts = await tx.$queryRaw<{ register_id: string; last: number }[]>`
          select register_id, max(split_part(receipt_no, '-', 2)::int) as last from sales where receipt_no is not null group by register_id`;
        return { receipts: Object.fromEntries(receipts.map((r) => [r.register_id, r.last])), customers: customers.map(customerView), groups: await findGroups(tx), promotions: await tillOffers(tx, who), settings: await readSettings(tx, who.tenantId), sessions: await Promise.all(sessions.map((s) => sessionView(tx, who, s))) };
      }),
    ]);
    return { at, full: !since, products, setup, stock, ...rest };
  }
}

@Controller("t/:slug/pos")
export class PosController {
  constructor(@Inject(PosService) private readonly svc: PosService) {}

  @TenantRoute({ feature: "pos.core", permission: "pos.view" })
  @Get("bootstrap")
  bootstrap(@Req() req: TenantRequest, @Query(new ZodPipe(BootstrapQuery)) q: BootstrapQuery) {
    return this.svc.bootstrap(whoIs(req), q);
  }
}

@Module({ imports: [CatalogueModule, StockModule], controllers: [PosController, HeldController], providers: [PosService, HeldService] })
export class PosModule {}
