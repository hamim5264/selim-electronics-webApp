import { Module } from "@nestjs/common";
import { ApplicationsController, PlatformApplicationsController } from "./applications.controller.js";
import { ApplicationsService } from "./applications.service.js";

@Module({ controllers: [ApplicationsController, PlatformApplicationsController], providers: [ApplicationsService] })
export class ApplicationsModule {}
