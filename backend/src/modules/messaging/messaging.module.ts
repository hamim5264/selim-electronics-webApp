import { Global, Module } from "@nestjs/common";
import { ENV, type Env } from "../../config/env.js";
import { ConsoleMailer, MAILER, ResendMailer } from "./mail.js";
import { FcmPush, NoPush, PUSH } from "./push.js";

/** Email and push, for the API and the worker. Without keys nothing leaves this machine. */
@Global()
@Module({
  providers: [
    { provide: MAILER, inject: [ENV], useFactory: (env: Env) => (env.RESEND_API_KEY ? new ResendMailer(env) : new ConsoleMailer()) },
    { provide: PUSH, inject: [ENV], useFactory: (env: Env) => (env.FCM_SERVICE_ACCOUNT ? new FcmPush(env) : new NoPush()) },
  ],
  exports: [MAILER, PUSH],
})
export class MessagingModule {}
