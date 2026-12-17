import { Module } from "@nestjs/common";
import { ApplicationsController, PlatformApplicationsController } from "./applications.controller.js";
import { ApplicationsService } from "./applications.service.js";
import { PapersService } from "./papers.service.js";

/** The papers on their own: the worker clears old ones. */
@Module({ providers: [PapersService], exports: [PapersService] })
export class PapersModule {}

@Module({ imports: [PapersModule], controllers: [ApplicationsController, PlatformApplicationsController], providers: [ApplicationsService] })
export class ApplicationsModule {}
