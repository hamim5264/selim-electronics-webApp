import { Module } from "@nestjs/common";
import { SupportController } from "./support.controller.js";
import { SupportService } from "./support.service.js";

/** Help & support tickets, the shop's side (Super Admin's side is in platform-admin). */
@Module({ controllers: [SupportController], providers: [SupportService] })
export class SupportModule {}
