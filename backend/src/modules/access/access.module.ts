import { Module } from "@nestjs/common";
import { IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { AccessController } from "./access.controller.js";
import { AccessService } from "./access.service.js";

/** Staff PINs, registered tills, PIN switching and the owner's support-session decisions. */
@Module({
  controllers: [AccessController],
  providers: [AccessService, IdempotencyInterceptor],
  exports: [AccessService],
})
export class AccessModule {}
