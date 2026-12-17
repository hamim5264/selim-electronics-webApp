import { Module } from "@nestjs/common";
import { ShopActivityService } from "./shop-activity.service.js";
import { ShopEraseService } from "./shop-erase.service.js";
import { ShopExportService } from "./shop-export.service.js";

/** What the jobs do for Super Admin's shop pages: counting use, the copy of a shop's data, and its deletion. */
@Module({ providers: [ShopActivityService, ShopEraseService, ShopExportService], exports: [ShopActivityService, ShopEraseService, ShopExportService] })
export class ShopCareServicesModule {}
