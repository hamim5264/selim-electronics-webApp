import { Module } from "@nestjs/common";
import { PlatformAuthController } from "./platform-auth.controller.js";
import { PlatformAuthService } from "./platform-auth.service.js";

@Module({ controllers: [PlatformAuthController], providers: [PlatformAuthService] })
export class PlatformAuthModule {}
