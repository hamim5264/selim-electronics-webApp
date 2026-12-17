// Got / Gave sheet (docs/phase-D §3.1): one-handed, under 5 seconds. Kind → amount → Save.
import { useMemo, useState } from "react";
import { mockNow } from "../../data/mock/store";
import { drawerSession } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { PayMethod } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { SearchBox, useMerchantNav } from "../kit";
import { AmountField, BalanceText, MethodChips, NEEDS_REF, dhakaToday, useNames } from "../money/shared";

export type EntryKind = "got" | "gave";

/** Downscale a photo to ≤ 900px JPEG so it fits in local storage. */
export async function photoToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } finally { URL.revokeObjectURL(url); }
}

export default function EntrySheet({ open, onClose, customerId, kind: initialKind }: { open: boolean; onClose: () => void; customerId?: string | null; kind: EntryKind }) {
  const { tr, bn, money } = useLocale();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const names = useNames();
  const { activeBranch } = useMerchantNav();
  const customers = useShop(d => d.customers);
  const sessions = useShop(d => d.sessions);
  const [seen, setSeen] = useState(false);
  const [kind, setKind] = useState<EntryKind>(initialKind);
  const [cid, setCid] = useState<string | null>(customerId ?? null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PayMethod>("cash");
  const [trx, setTrx] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(dhakaToday(mockNow()));
  const [photo, setPhoto] = useState<string | undefined>();
  const [more, setMore] = useState(false);
  const [q, setQ] = useState("");
  if (open !== seen) {
    setSeen(open);
    if (open) { setKind(initialKind); setCid(customerId ?? null); setAmount(0); setMethod("cash"); setTrx(""); setNote(""); setDate(dhakaToday(mockNow())); setPhoto(undefined); setMore(false); setQ(""); }
  }
  const c = customers.find(x => x.id === cid);
  const drawer = kind === "got" && method === "cash" ? drawerSession({ sessions }, activeBranch.id) : undefined;
  const after = c ? c.due + (kind === "gave" ? amount : -amount) : 0;
  const s = toAsciiDigits(q).trim().toLowerCase();
  const list = useMemo(() => customers.filter(x => !s || `${x.nameEn} ${x.nameBn ?? ""} ${x.phone}`.toLowerCase().includes(s)).sort((a, b) => b.due - a.due).slice(0, 30), [customers, s]);
  const needRef = kind === "got" && NEEDS_REF.includes(method);
  const valid = !!c && amount > 0 && (!needRef || trx.trim().length >= 4);

  const save = () => {
    if (!c) return;
    void saving(async () => {
      await actions.addKhata({
        customerId: c.id, kind, amount, note: note.trim() || undefined, photo, date,
        method: kind === "got" ? method : null, trxId: needRef ? trx.trim() : undefined, branchId: activeBranch.id, sessionId: drawer?.id ?? null,
      });
      toast(kind === "got" ? tr(`Got ${money(amount)} from ${c.nameEn}`, `${bn && c.nameBn ? c.nameBn : c.nameEn}-এর কাছ থেকে ${money(amount)} পেলেন`) : tr(`Gave ${money(amount)} to ${c.nameEn}`, `${bn && c.nameBn ? c.nameBn : c.nameEn}-কে ${money(amount)} দিলেন`), "success");
      onClose();
    });
  };

  return (
    <Sheet open={open} onClose={onClose} title={c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Pick a customer", "গ্রাহক বাছুন")}
      footer={c ? (
        <Button block size="lg" loading={busy} disabled={!valid} onClick={save} className={kind === "got" ? "!bg-cyan-700 hover:!bg-cyan-800" : ""}>
          {kind === "got" ? tr("Save: Got", "সংরক্ষণ: পেলাম") : tr("Save: Gave", "সংরক্ষণ: দিলাম")} {amount > 0 ? money(amount) : ""}
        </Button>
      ) : undefined}>
      {!c ? (
        <div className="space-y-3">
          <SearchBox value={q} onChange={setQ} placeholder={tr("Name or phone", "নাম বা ফোন")} />
          <ul className="divide-y divide-neutral-100">
            {list.map(x => (
              <li key={x.id}>
                <button onClick={() => setCid(x.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-neutral-50">
                  <Avatar src={x.avatar} name={x.nameEn} size={36} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-black">{bn && x.nameBn ? x.nameBn : x.nameEn}</span><span className="block text-[12px] text-neutral-500">{x.phone}</span></span>
                  <BalanceText paisa={x.due} className="text-[13px]" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {(["got", "gave"] as const).map(k => (
              <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className={`h-12 rounded-2xl border-2 text-[15px] font-bold ${kind === k ? (k === "got" ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-red-500 bg-red-50 text-red-700") : "border-neutral-200 text-neutral-500"}`}>
                {k === "got" ? tr("Got (received)", "পেলাম (জমা)") : tr("Gave (credit)", "দিলাম (বাকি)")}
              </button>
            ))}
          </div>
          <AmountField autoFocus paisa={amount} onChange={setAmount} label={tr("Amount", "পরিমাণ")} tone={kind}
            quick={kind === "got" && c.due > 0 ? [c.due, ...[50000, 100000, 200000].filter(v => v < c.due)] : [50000, 100000, 200000, 500000]} />
          <div className="flex items-center justify-between rounded-xl bg-neutral-50 px-3.5 py-2.5 text-[13px]">
            <span className="text-neutral-600">{tr("Balance after", "এরপর ব্যালান্স")}</span>
            <BalanceText paisa={after} />
          </div>
          {kind === "got" && (
            <div className="space-y-2">
              <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Paid by", "পরিশোধের মাধ্যম")}</span>
              <MethodChips value={method} onChange={setMethod} options={["cash", "bkash", "nagad", "rocket", "bank", "card"]} />
              {needRef && <TextInput label={tr("Transaction ID / reference", "ট্রানজেকশন আইডি / রেফারেন্স")} value={trx} onChange={e => setTrx(e.target.value)} placeholder="8N7A6D5K" />}
              {drawer && <p className="flex items-center gap-1.5 text-[12px] text-neutral-500"><Icon name="pos" size={13} /> {tr(`Goes into the ${names.register(drawer.registerId)} drawer (${drawer.number})`, `${names.register(drawer.registerId)} ড্রয়ারে যাবে (${drawer.number})`)}</p>}
            </div>
          )}
          <TextInput label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder={kind === "gave" ? tr("e.g. 2 bulbs, 1 fan", "যেমন ২টি বাল্ব, ১টি ফ্যান") : ""} />
          {!more ? (
            <button onClick={() => setMore(true)} className="text-[13px] font-semibold text-neutral-600 hover:text-black">+ {tr("Date or photo", "তারিখ বা ছবি")}</button>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput type="date" label={tr("Date", "তারিখ")} value={date} max={dhakaToday(mockNow())} onChange={e => setDate(e.target.value)} />
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Photo (bill / slip)", "ছবি (বিল / স্লিপ)")}</span>
                <input type="file" accept="image/*" capture="environment" className="block w-full text-[12.5px]"
                  onChange={async e => { const f = e.target.files?.[0]; if (f) setPhoto(await photoToDataUrl(f)); }} />
              </label>
              {photo && <img src={photo} alt="" className="h-24 w-auto rounded-xl border border-neutral-200 object-cover" />}
            </div>
          )}
          {!customerId && <button onClick={() => setCid(null)} className="block text-[12.5px] font-semibold text-neutral-500 hover:text-black">← {tr("Another customer", "অন্য গ্রাহক")}</button>}
        </div>
      )}
    </Sheet>
  );
}
