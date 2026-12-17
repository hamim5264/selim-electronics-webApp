// Money the buyer says they sent to the shop's own bKash or Nagad number: the shop looks in its own app, then says yes
// or no with one press.
import { useCallback, useEffect, useState } from "react";
import type { WalletPaymentView } from "@devengine/contracts/growth";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShopTenant } from "../../data/shop/store";
import type { Order } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm, usePrompt } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { useToast } from "../../ui/Toast";
import { Card, KV } from "../kit";

const NAME = { bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ"], rocket: ["Rocket", "রকেট"] } as const;
export default function WalletBox({ order, writable }: { order: Order; writable: boolean }) {
  const { tr, money, date } = useLocale();
  const t = useShopTenant(), actions = useOrderActions(), toast = useToast(), confirm = useConfirm(), ask = usePrompt();
  const [busy, saving] = useSaving();
  const [pays, setPays] = useState<WalletPaymentView[]>([]), [error, setError] = useState("");
  const load = useCallback(() => { setError(""); shopApi<WalletPaymentView[]>(t, "GET", `/wallet-payments?orderId=${order.id}`).then(setPays, e => setError(errorText(e))); }, [t.slug, order.id, order.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  if (error) return <Card title={tr("Payment to check", "পেমেন্ট দেখুন")}><p role="alert" className="text-[13px] text-red-600">{error}</p><Button size="sm" variant="secondary" onClick={load}>{tr("Try again", "আবার চেষ্টা")}</Button></Card>;
  if (!pays.length) return null;
  const yes = async (p: WalletPaymentView) => {
    if (!(await confirm({ title: tr(`Did ${money(p.amount)} arrive?`, `${money(p.amount)} এসেছে?`), body: tr(`Check ${p.number} for TrxID ${p.trxId} first. The amount is written down as received.`, `আগে ${p.number} নম্বরে TrxID ${p.trxId} দেখুন। টাকা পাওয়া হিসেবে লেখা হবে।`), confirmLabel: tr("Yes, it arrived", "হ্যাঁ, এসেছে") }))) return;
    void saving(async () => { await actions.walletPaid(p.id); toast(tr("Payment confirmed", "পেমেন্ট নিশ্চিত"), "success"); load(); });
  };
  const no = async (p: WalletPaymentView) => {
    const reason = await ask({ title: tr("The money isn't there?", "টাকা আসেনি?"), body: tr("The order stays, without this payment. The buyer sees that the payment wasn't found.", "অর্ডার থাকবে, এই পেমেন্ট ছাড়া। ক্রেতা দেখবেন পেমেন্ট পাওয়া যায়নি।"), label: tr("Note (optional)", "নোট (ঐচ্ছিক)"), maxLength: 300, confirmLabel: tr("Refuse the payment", "পেমেন্ট বাতিল") });
    if (reason === null) return;
    void saving(async () => { await actions.walletRefused(p.id, reason.trim()); toast(tr("Payment refused", "পেমেন্ট বাতিল হয়েছে"), "success"); load(); });
  };
  return (
    <Card title={tr("Sent to your own number", "আপনার নিজের নম্বরে পাঠানো")}>
      {pays.map(p => (
        <div key={p.id} className="space-y-1">
          <KV k={tr("Amount", "টাকা")} v={<b>{money(p.amount)}</b>} />
          <KV k={tr(NAME[p.method][0], NAME[p.method][1])} v={p.number} />
          <KV k="TrxID" v={<span className="font-mono font-semibold">{p.trxId}</span>} />
          <KV k={tr("Sender's number ends in", "প্রেরকের নম্বরের শেষে")} v={p.sender} />
          {p.status === "waiting" ? writable ? <div className="flex flex-wrap gap-2 pt-2"><Button icon="check" loading={busy} onClick={() => void yes(p)}>{tr("It arrived", "টাকা এসেছে")}</Button><Button variant="secondary" loading={busy} onClick={() => void no(p)}>{tr("Not there", "আসেনি")}</Button></div> : <StatusBadge tone="warning">{tr("Payment to check", "পেমেন্ট দেখুন")}</StatusBadge>
            : <div className="pt-1"><StatusBadge tone={p.status === "confirmed" ? "success" : "danger"}>{p.status === "confirmed" ? tr("Confirmed", "নিশ্চিত") : tr("Refused", "বাতিল")}</StatusBadge><p className="mt-1 text-[12.5px] text-neutral-500">{[p.by, p.decidedAt && date(p.decidedAt, true), p.reason].filter(Boolean).join(" · ")}</p></div>}
        </div>
      ))}
    </Card>
  );
}
