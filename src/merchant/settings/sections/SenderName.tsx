// The name the shop's SMS come from, in API mode: the owner asks, DevEngine arranges it with the SMS company (H8).
import { useCallback, useEffect, useState } from "react";
import type { BillingView, SenderNameView } from "@devengine/contracts/billing";
import { shopApi } from "../../../data/shop/connected";
import { errorText } from "../../../data/shop/actions";
import { useShopTenant } from "../../../data/shop/store";
import { useLocale } from "../../../i18n";
import Button from "../../../ui/Button";
import { StatusBadge } from "../../../ui/Display";
import { TextInput } from "../../../ui/Form";
import { Dialog } from "../../../ui/Sheet";
import { useToast } from "../../../ui/Toast";
import { useCan } from "../../access";

export default function SenderName() {
  const { tr, date } = useLocale();
  const t = useShopTenant();
  const can = useCan();
  const toast = useToast();
  const [now, setNow] = useState<SenderNameView | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const see = can("billing.view");
  const load = useCallback(() => shopApi<BillingView>(t, "GET", "/billing").then(b => setNow(b.senderName), () => undefined), [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (see) void load(); }, [see, load]);
  const ask = async () => {
    setBusy(true);
    try {
      await shopApi(t, "PUT", "/billing/sender-name", { name: name!.trim() });
      toast(tr("Request sent. We'll tell you when it is ready.", "আবেদন পাঠানো হয়েছে। তৈরি হলে জানাব।"));
      setName(null);
      await load();
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const own = now?.status === "approved";
  const ok = /^(?=.*[A-Za-z])[A-Za-z0-9 ._-]{3,11}$/.test((name ?? "").trim());
  return (
    <div className="space-y-3 text-[13.5px]">
      <p className="text-neutral-700">{own ? tr("Your SMS show this name to customers:", "গ্রাহক এসএমএসে এই নাম দেখেন:") : tr("SMS go from the DevEngine shared number, with your shop's name in the text.", "এসএমএস DevEngine-এর শেয়ার্ড নম্বর থেকে যায়, লেখায় আপনার দোকানের নাম থাকে।")}</p>
      {now && (
        <div className="rounded-xl bg-neutral-100 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-[15px]">{now.name}</b><StatusBadge tone={own ? "success" : now.status === "rejected" ? "danger" : "brand"}>{own ? tr("In use", "চালু") : now.status === "rejected" ? tr("Not possible", "সম্ভব হয়নি") : tr("Being arranged", "ব্যবস্থা হচ্ছে")}</StatusBadge></div>
          <p className="mt-1 text-[12.5px] text-neutral-600">{now.status === "rejected" ? now.reason : own ? null : tr(`Asked on ${date(now.requestedAt)}. The SMS company needs some days.`, `আবেদন ${date(now.requestedAt)}। এসএমএস কোম্পানির কয়েক দিন লাগে।`)}</p>
        </div>
      )}
      {can("billing.manage") && <Button variant="secondary" onClick={() => setName(now?.name ?? "")}>{now ? tr("Ask for another name", "অন্য নাম চান") : tr("Use my own name", "নিজের নাম ব্যবহার করুন")}</Button>}
      {name !== null && (
        <Dialog open onClose={() => setName(null)} title={tr("Your name on SMS", "এসএমএসে আপনার নাম")} size="sm" footer={<><Button variant="secondary" onClick={() => setName(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!ok} onClick={() => void ask()}>{tr("Send request", "আবেদন পাঠান")}</Button></>}>
          <div className="space-y-3">
            <TextInput label={tr("Name (3 to 11 English letters or numbers)", "নাম (৩ থেকে ১১টি ইংরেজি অক্ষর বা সংখ্যা)")} maxLength={11} value={name} onChange={e => setName(e.target.value)} placeholder="MYSHOP" />
            <p className="text-[12.5px] text-neutral-600">{own ? tr("Until the new name is ready, SMS go from the shared number again.", "নতুন নাম তৈরি না হওয়া পর্যন্ত এসএমএস আবার শেয়ার্ড নম্বর থেকে যাবে।") : tr("It must be the name of your own shop. Until it is ready, SMS go from the shared number.", "এটি আপনার নিজের দোকানের নাম হতে হবে। তৈরি না হওয়া পর্যন্ত শেয়ার্ড নম্বর থেকে যাবে।")}</p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
