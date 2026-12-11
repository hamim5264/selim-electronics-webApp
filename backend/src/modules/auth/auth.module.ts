import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthGuard } from "../../common/auth/auth.guard.js";
import { TokenService } from "../../common/auth/token.service.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ThrottleGuard } from "../../common/throttle.guard.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { OtpService } from "./otp.service.js";
import { ConsoleSmsSender, SMS_SENDER } from "./sms.js";

/** Shop sign-in, plus the global AuthGuard and the services other modules share. */
@Global()
@Module({
  controllers: [AuthController],
  providers: [
    TokenService,
    RateLimiter,
    OtpService,
    AuthService,
    { provide: SMS_SENDER, useClass: ConsoleSmsSender },
    // Order matters: the per-IP budget runs before sign-in checks.
    { provide: APP_GUARD, useClass: ThrottleGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [TokenService, RateLimiter, SMS_SENDER],
})
export class AuthModule {}
