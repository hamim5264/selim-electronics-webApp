import { Module } from "@nestjs/common";
import { PlatformAccessController } from "./platform-access.controller.js";
import { PlatformAccessService } from "./platform-access.service.js";
import { PlatformAdminController } from "./platform-admin.controller.js";
import { PlatformAdminService } from "./platform-admin.service.js";

/** Super Admin on real data: catalogue, shops, audit, support sessions, settings and team. */
@Module({
  controllers: [PlatformAdminController, PlatformAccessController],
  providers: [PlatformAdminService, PlatformAccessService],
})
export class PlatformAdminModule {}
