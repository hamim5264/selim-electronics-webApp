// Telling a customer something by SMS or WhatsApp: the server writes the message, and WhatsApp opens with it filled in.
import type { MessageDone } from "@devengine/contracts/khata";
import { useLocale } from "../../i18n";
import { useToast } from "../../ui/Toast";
import { waLink } from "./shared";

/** Call it from a click. `send` asks the server; it throws when the message can't go. */
export function useTell() {
  const { tr } = useLocale(), toast = useToast();
  return async (channel: "sms" | "whatsapp", phone: string, send: () => Promise<MessageDone>): Promise<void> => {
    // opened before the answer comes: a browser only lets a click open a window
    const chat = channel === "whatsapp" ? window.open("", "_blank") : null;
    try {
      const { message } = await send();
      if (channel === "whatsapp") {
        const to = waLink(phone, message.body);
        if (chat) { chat.opener = null; chat.location.href = to; } else window.location.href = to;
        return;
      }
      const [text, tone] = ({
        sent: [tr("SMS sent", "এসএমএস পাঠানো হয়েছে"), "success"], queued: [tr("The SMS is on its way", "এসএমএস যাচ্ছে"), "success"], delivered: [tr("The SMS arrived", "এসএমএস পৌঁছেছে"), "success"],
        failed: [tr("The SMS couldn't be sent", "এসএমএস পাঠানো যায়নি"), "error"], held_dnd: [tr("Quiet hours: it will go in the morning", "নীরব সময়: সকালে যাবে"), "info"],
        blocked_opt_out: [tr("This customer opted out of SMS", "এই গ্রাহক এসএমএস বন্ধ রেখেছেন"), "error"], blocked_limit: [tr("This month's SMS credits are used up", "এ মাসের এসএমএস ক্রেডিট শেষ"), "error"],
      } as Record<string, [string, "success" | "error" | "info"]>)[message.status] ?? [tr("The SMS is on its way", "এসএমএস যাচ্ছে"), "success"];
      toast(text, tone);
    } catch (e) { chat?.close(); throw e; }
  };
}
