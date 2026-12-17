import { Module } from "@nestjs/common";
import { AccountController } from "./account.controller.js";
import { AccountService } from "./account.service.js";
import { PlatformAuthController } from "./platform-auth.controller.js";
import { PlatformAuthService } from "./platform-auth.service.js";

@Module({ controllers: [PlatformAuthController, AccountController], providers: [PlatformAuthService, AccountService], exports: [AccountService] })
export class PlatformAuthModule {}
