import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { FEATURE_KEYS } from "@devengine/contracts/features";
import {
  AddonInput, ArchiveInput, FeatureEditInput, OverrideInput, PauseInput, PlanCreateInput, PlanSaveInput, TenantAddonInput,
  TenantPlanInput, TenantStatusInput,
} from "@devengine/contracts/platform";
import type { z } from "zod";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { PlatformAdminService } from "./platform-admin.service.js";

const featureKey = (key: string) => {
  if (!(FEATURE_KEYS as readonly string[]).includes(key)) throw new AppError("not_found", "Unknown feature.");
  return key;
};

/** Super Admin: plans, add-ons, feature catalogue, shops and audit (design §6, phase B). */
@PlatformOnly()
@Controller("platform")
export class PlatformAdminController {
  constructor(@Inject(PlatformAdminService) private readonly svc: PlatformAdminService) {}

  @Get("state")
  state() {
    return this.svc.state();
  }

  // plans
  @Post("plans")
  createPlan(@Body(new ZodPipe(PlanCreateInput)) body: PlanCreateInput) {
    return this.svc.createPlan(body);
  }

  @Put("plans/:id")
  savePlan(@Param("id") id: string, @Body(new ZodPipe(PlanSaveInput)) body: PlanSaveInput) {
    return this.svc.savePlan(id, body);
  }

  @Post("plans/:id/archive")
  @HttpCode(204)
  archivePlan(@Param("id") id: string, @Body(new ZodPipe(ArchiveInput)) body: z.infer<typeof ArchiveInput>) {
    return this.svc.archivePlan(id, body.archived);
  }

  // add-ons
  @Put("addons/:id")
  @HttpCode(204)
  saveAddon(@Param("id") id: string, @Body(new ZodPipe(AddonInput)) body: AddonInput) {
    if (body.id !== id) throw new AppError("validation_failed", "The add-on id in the URL and the body differ.");
    return this.svc.saveAddon(body);
  }

  // feature catalogue
  @Put("features/:key")
  @HttpCode(204)
  editFeature(@Param("key") key: string, @Body(new ZodPipe(FeatureEditInput)) body: FeatureEditInput) {
    return this.svc.editFeature(featureKey(key), body);
  }

  @Post("features/:key/pause")
  @HttpCode(204)
  pause(@Param("key") key: string, @Body(new ZodPipe(PauseInput)) body: z.infer<typeof PauseInput>) {
    return this.svc.pauseFeature(featureKey(key), body.reason);
  }

  @Post("features/:key/resume")
  @HttpCode(204)
  resume(@Param("key") key: string) {
    return this.svc.resumeFeature(featureKey(key));
  }

  // shops
  @Post("tenants/:id/status")
  @HttpCode(204)
  status(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TenantStatusInput)) body: TenantStatusInput) {
    return this.svc.setStatus(id, body);
  }

  @Post("tenants/:id/plan")
  @HttpCode(204)
  plan(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TenantPlanInput)) body: TenantPlanInput) {
    return this.svc.changePlan(id, body);
  }

  @Put("tenants/:id/addons/:addonId")
  @HttpCode(204)
  addon(@Param("id", ParseUUIDPipe) id: string, @Param("addonId") addonId: string, @Body(new ZodPipe(TenantAddonInput)) body: z.infer<typeof TenantAddonInput>) {
    return this.svc.setAddon(id, addonId, body.qty);
  }

  @Post("tenants/:id/overrides")
  @HttpCode(204)
  addOverride(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(OverrideInput)) body: OverrideInput) {
    return this.svc.addOverride(id, body);
  }

  @Post("tenants/:id/overrides/:overrideId/revoke")
  @HttpCode(204)
  revokeOverride(@Param("id", ParseUUIDPipe) id: string, @Param("overrideId", ParseUUIDPipe) overrideId: string) {
    return this.svc.revokeOverride(id, overrideId);
  }
}
