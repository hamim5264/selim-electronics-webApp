import { Injectable, Logger, Module } from "@nestjs/common";
import { ENV, type Env } from "../../config/env.js";
import { SmsNetBdSender, SslWirelessSender } from "./sms-providers.js";

export type SmsReport = "waiting" | "delivered" | "failed";
/** Sends SMS. Which provider: SMS_PROVIDER (design §11.5). A new one is a class like those in sms-providers.ts. */
export interface SmsSender {
  /** SMS really leave this server */
  readonly live: boolean;
  /** Resolves to the provider's id of the message, if it gives one. Throws when the provider didn't take it. `ref` is ours and unique. `from`: a shop's own sender name, as the provider knows it. */
  send(phone: string, text: string, kind: "otp" | "notice", ref?: string, from?: string): Promise<string | null>;
  /** What became of a message. Only providers that can be asked have it. */
  report?(providerId: string): Promise<SmsReport>;
}
export const SMS_SENDER = Symbol("SMS_SENDER");

/** Local development: nothing leaves the machine. Logs only that a message was "sent", never the number or text. */
@Injectable()
export class ConsoleSmsSender implements SmsSender {
  readonly live = false;
  private readonly log = new Logger("Sms");

  async send(_phone: string, _text: string, kind: "otp" | "notice"): Promise<null> {
    this.log.log({ kind }, "SMS not sent (console sender)");
    return null;
  }
}

const sender = (env: Env): SmsSender =>
  env.SMS_PROVIDER === "sslwireless" ? new SslWirelessSender(env) : env.SMS_PROVIDER === "smsnetbd" ? new SmsNetBdSender(env) : new ConsoleSmsSender();

/** The sender on its own, so the worker can have it without sign-in. */
@Module({ providers: [{ provide: SMS_SENDER, inject: [ENV], useFactory: sender }], exports: [SMS_SENDER] })
export class SmsModule {}
