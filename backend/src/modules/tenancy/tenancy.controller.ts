import { Controller, Get, Inject, Req } from "@nestjs/common";
import type { ContextResponse } from "@devengine/contracts/context";
import { Public } from "../../common/auth/public.decorator.js";
import { CatalogService } from "./catalog.service.js";
import { EngageReader } from "./engage-reader.js";
import { StoreReader } from "./store-reader.js";
import { SupportReader } from "./support-reader.js";
import { roleOf } from "./roles.js";
import { effectiveView } from "./entitlements.service.js";
import { TenantRoute, type TenantRequest } from "./tenant.guard.js";

@Controller()
export class TenancyController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(SupportReader) private readonly support: SupportReader,
    @Inject(EngageReader) private readonly engage: EngageReader,
    @Inject(StoreReader) private readonly store: StoreReader,
  ) {}

  private role(req: TenantRequest): ContextResponse["role"] {
    const m = req.member!;
    const r = roleOf(req.tenantState!.roles, m.isOwner ? "role_owner" : m.roleId);
    return { id: m.roleId, name: r?.name ?? "", nameBn: r?.nameBn ?? "", discountLimitPct: r?.discountLimitPct ?? 0 };
  }

  /** Plans, add-ons and feature settings (pricing page, registration wizard). */
  @Public()
  @Get("catalog")
  getCatalog() {
    return this.catalog.load();
  }

  /** What the signed-in member's shop screens need: plan, effective entitlements, role, branches. */
  @TenantRoute()
  @Get("t/:slug/context")
  async context(@Req() req: TenantRequest): Promise<ContextResponse> {
    const s = req.tenantState!;
    const m = req.member!;
    return {
      tenant: s.tenant,
      member: { id: m.id, userId: m.userId, roleId: m.roleId, isOwner: m.isOwner, branchIds: m.branchIds },
      permissions: req.permissions ?? [],
      role: this.role(req),
      branches: s.branches,
      closedBranches: s.closedBranches,
      registers: s.registers,
      addons: s.addons,
      overrides: s.overrides,
      usage: s.usage,
      effective: effectiveView(s.effective),
      catalog: s.catalog,
      support: await this.support.open(),
      viaSupport: !!req.support,
      ...(await this.engage.forShop(s)),
      store: await this.store.forShop(s),
    };
  }
}
