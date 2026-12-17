// Says when the shop works without a connection, how many sales wait on this device, and which ones the server refused.
import { useState } from "react";
import { useOnline } from "../../api/online";
import { useShopStatus } from "../../data/shop/connected";
import { dropFromOutbox, syncOutbox, useOutbox } from "../../data/shop/outbox";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useCan } from "../access";

export default function ConnectionBar() {
  const { tr, num, money, date } = useLocale();
  const t = useShopTenant();
  const online = useOnline();
  const data = useShopStatus(t);
  const { rows, sending } = useOutbox(t);
  const can = useCan();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const refused = rows.filter(r => r.error);
  const waiting = rows.length - refused.length;
  if (online && !rows.length) return null;

  const drop = async (id: string, no: string) => {
    if (!(await confirm({ title: tr("Remove {n}?", "{n} সরাবেন?", { n: no }), body: tr("This sale never reached the server. Removing it deletes it for good: no invoice, no stock change, no money in the books. Write down what was sold first.", "এই বিক্রি সার্ভারে পৌঁছায়নি। সরালে চিরতরে মুছে যাবে: চালান, স্টক বা টাকার হিসাব কিছুই থাকবে না। আগে কী বিক্রি হয়েছে লিখে রাখুন।"), confirmLabel: tr("Remove the sale", "বিক্রি সরান"), tone: "danger" }))) return;
    await dropFromOutbox(t, id);
    if (refused.length <= 1) setOpen(false);
  };
  const n = num(waiting);
  return (
    <>
      <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[12.5px] font-medium sm:px-5 ${!online ? "bg-neutral-900 text-white" : refused.length ? "bg-amber-100 text-amber-950" : "bg-neutral-100 text-neutral-800"}`}>
        <Icon name={online ? "arrowUp" : "wifiOff"} size={14} className="shrink-0" />
        <span className="min-w-0 flex-1">
          {!online && <>{tr("No connection. You can keep selling.", "সংযোগ নেই। বিক্রি চালিয়ে যেতে পারেন।")} {data.syncedAt ? tr("Stock and prices as of {t}.", "স্টক ও দাম {t} পর্যন্ত।", { t: date(new Date(data.syncedAt).toISOString(), true) }) : ""} </>}
          {waiting > 0 && (online ? (sending ? tr(waiting === 1 ? "Sending {n} sale…" : "Sending {n} sales…", "{n}টি বিক্রি পাঠানো হচ্ছে…", { n }) : tr(waiting === 1 ? "{n} sale waits to be sent." : "{n} sales wait to be sent.", "{n}টি বিক্রি পাঠানো বাকি।", { n })) : tr(waiting === 1 ? "{n} sale waits on this device." : "{n} sales wait on this device.", "এই ডিভাইসে {n}টি বিক্রি জমা আছে।", { n }))}
          {refused.length > 0 && <> {tr(refused.length === 1 ? "{n} sale was refused by the server." : "{n} sales were refused by the server.", "সার্ভার {n}টি বিক্রি নেয়নি।", { n: num(refused.length) })}</>}
        </span>
        {online && waiting > 0 && !sending && <button onClick={() => void syncOutbox(t).catch(() => undefined)} className="font-semibold underline underline-offset-2">{tr("Send now", "এখন পাঠান")}</button>}
        {refused.length > 0 && <button onClick={() => setOpen(true)} className="font-semibold underline underline-offset-2">{tr("See them", "দেখুন")}</button>}
      </div>
      <Dialog open={open && refused.length > 0} onClose={() => setOpen(false)} title={tr("Sales the server refused", "সার্ভার যেসব বিক্রি নেয়নি")}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>{tr("Close", "বন্ধ")}</Button><Button loading={sending} disabled={!online} onClick={() => void syncOutbox(t, true).catch(() => undefined)}>{tr("Try again", "আবার চেষ্টা")}</Button></div>}>
        <p className="mb-3 text-[13px] text-neutral-600">{tr("They stay on this device until they are sent. Fix the reason, then try again.", "পাঠানো না হওয়া পর্যন্ত এই ডিভাইসে থাকবে। কারণ ঠিক করে আবার চেষ্টা করুন।")}</p>
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
          {refused.map(r => (
            <li key={r.id} className="flex items-start gap-3 px-3.5 py-3">
              <span className="min-w-0 flex-1"><span className="block font-mono text-[13px] font-semibold">{r.sale.invoiceNo} · {money(r.sale.total)}</span><span className="block text-[12px] text-neutral-500">{date(r.at, true)} · {r.sale.cashierName}</span><span className="block text-[12.5px] text-red-700">{r.error}</span></span>
              {can("sales.void") && <Button size="sm" variant="ghost" onClick={() => void drop(r.id, r.sale.invoiceNo)}>{tr("Remove", "সরান")}</Button>}
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
