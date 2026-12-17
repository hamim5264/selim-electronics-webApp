// "Lock till": on a browser registered as a till, back to the PIN pad for the next person (docs/phase-H §6.4).
import { useState } from "react";
import { useLocale } from "../../i18n";
import { errorText } from "../../data/shop/actions";
import { api } from "../../api/client";
import { useShopSessionIfAny } from "../../api/shopSession";
import { tillOf } from "../../api/till";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";

/** Locks this till. The cart and sales waiting to be sent stay. */
export function useLockTill(slug: string): { registered: boolean; lock: () => Promise<void>; busy: boolean } {
  const { tr } = useLocale();
  const session = useShopSessionIfAny(); // the top bar is there in demo mode too
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return {
    registered: !!session && !!tillOf(slug), busy,
    lock: async () => {
      setBusy(true);
      try {
        await session?.lock(slug);
      } catch (e) {
        toast(tr("The till wasn't locked: {why}", "টিল লক হয়নি: {why}", { why: errorText(e) }), "error");
      } finally {
        setBusy(false);
      }
    },
  };
}

export function LockTillButton({ slug }: { slug: string }) {
  const { tr } = useLocale();
  const { registered, lock, busy } = useLockTill(slug);
  if (!registered) return null;
  return (
    <button onClick={() => void lock()} disabled={busy} title={tr("Lock till: the next person signs in with a PIN", "টিল লক: পরের জন পিন দিয়ে ঢুকবেন")} aria-label={tr("Lock till", "টিল লক")}
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold hover:border-black disabled:opacity-50">
      <Icon name="lock" size={15} /><span className="hidden 2xl:inline">{tr("Lock", "লক")}</span>
    </button>
  );
}

/** Everyone sets their own PIN: for approving a colleague's action and for taking over a till. */
export function MyPinDialog({ slug, open, onClose }: { slug: string; open: boolean; onClose: () => void }) {
  const { tr } = useLocale();
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setPin(""); setAgain(""); onClose(); };
  const differ = again.length >= pin.length && pin.length >= 4 && again !== pin;
  const save = async () => {
    if (busy || pin.length < 4 || pin !== again) return;
    setBusy(true);
    try {
      await api<void>("PUT", `/t/${encodeURIComponent(slug)}/me/pin`, { pin }, "shop");
      toast(tr("PIN saved", "পিন সেভ হয়েছে"));
      close();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const digits = (s: string) => toAsciiDigits(s).replace(/\D/g, "").slice(0, 6);
  const field = { type: "password", inputMode: "numeric", autoComplete: "off" } as const;
  return (
    <Dialog open={open} onClose={close} title={tr("Your PIN", "আপনার পিন")} size="sm"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={close}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={pin.length < 4 || pin !== again} onClick={() => void save()}>{tr("Save PIN", "পিন সেভ")}</Button></div>}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); void save(); }}>
        <p className="text-[13px] text-neutral-600">{tr("4 to 6 digits. You use it to take over a till and to approve what a colleague may not do alone. Setting it again replaces the old one.", "৪ থেকে ৬ অঙ্ক। টিলে নিজের পালা নিতে ও সহকর্মীর কাজ অনুমোদন করতে লাগে। আবার দিলে আগেরটি বদলে যাবে।")}</p>
        <TextInput data-autofocus {...field} label={tr("New PIN", "নতুন পিন")} value={pin} onChange={e => setPin(digits(e.target.value))} />
        <TextInput {...field} label={tr("Type it again", "আবার লিখুন")} value={again} onChange={e => setAgain(digits(e.target.value))} error={differ ? tr("The two PINs differ", "দুটি পিন মেলেনি") : undefined} />
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>{tr("Save PIN", "পিন সেভ")}</button>
      </form>
    </Dialog>
  );
}
