import { Injectable, Logger } from "@nestjs/common";

/** Sends SMS. The aggregator (SSL Wireless, Alpha, BulkSMSBD …) is chosen in H7; until then the console sender. */
export interface SmsSender {
  send(phone: string, text: string, kind: "otp" | "notice"): Promise<void>;
}
export const SMS_SENDER = Symbol("SMS_SENDER");

/** Local development: nothing leaves the machine. Logs only that a message was "sent", never the number or text. */
@Injectable()
export class ConsoleSmsSender implements SmsSender {
  private readonly log = new Logger("Sms");

  async send(_phone: string, _text: string, kind: "otp" | "notice"): Promise<void> {
    this.log.log({ kind }, "SMS not sent (console sender)");
  }
}
