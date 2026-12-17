import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Put } from "@nestjs/common";
import { CourierActiveInput, CourierSaveInput, CourierTryInput, HookTryInput } from "@devengine/contracts/couriers";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { CouriersAdminService } from "./couriers-admin.service.js";

/** Super Admin: the couriers shops can use. */
@PlatformOnly()
@Controller("platform/couriers")
export class CouriersAdminController {
  constructor(@Inject(CouriersAdminService) private readonly svc: CouriersAdminService) {}

  @Get()
  list() {
    return this.svc.list();
  }

  @Post("try")
  @HttpCode(200)
  try(@Body(new ZodPipe(CourierTryInput)) body: CourierTryInput) {
    return this.svc.try(body);
  }

  @Post("try-webhook")
  @HttpCode(200)
  tryHook(@Body(new ZodPipe(HookTryInput)) body: HookTryInput) {
    return this.svc.tryHook(body);
  }

  @Put(":key")
  save(@Param("key") key: string, @Body(new ZodPipe(CourierSaveInput)) body: CourierSaveInput) {
    return this.svc.save(key, body);
  }

  @Patch(":key")
  setActive(@Param("key") key: string, @Body(new ZodPipe(CourierActiveInput)) body: { active: boolean }) {
    return this.svc.setActive(key, body.active);
  }

  @Get(":key/versions")
  versions(@Param("key") key: string) {
    return this.svc.versions(key);
  }
}
