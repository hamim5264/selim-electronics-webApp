import { Global, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthGuard } from "../../common/auth/auth.guard.js";
import { TokenService } from "../../common/auth/token.service.js";
import { RateLimitModule } from "../../common/rate-limit.js";
import { ThrottleGuard } from "../../common/throttle.guard.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { InvitationsController, InvitationsService } from "./invitations.js";
import { OtpService } from "./otp.service.js";
import { SigninReset } from "./signin-reset.js";
import { SmsModule } from "./sms.js";

/** Shop sign-in, plus the global AuthGuard and the services other modules share. */
@Global()
@Module({
  imports: [RateLimitModule, SmsModule],
  controllers: [AuthController, InvitationsController],
  providers: [
    TokenService,
    OtpService,
    AuthService,
    InvitationsService,
    SigninReset,
    // Order matters: the per-IP budget runs before sign-in checks.
    { provide: APP_GUARD, useClass: ThrottleGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [TokenService, SmsModule, OtpService, SigninReset],
})
export class AuthModule {}
