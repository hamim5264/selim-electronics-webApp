// Register session dialogs (docs/phase-D §3.2): open with a counted float, cash in/out with a reason,
// close with the count, expected vs counted and the variance reason.
import { useState } from "react";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { CASH_REASONS, denomTotal } from "../../data/shop/money";
import { useTillActions } from "../../data/shop/tillActions";
import { figuresOf, useSession } from "../../data/shop/useSales";
import { useShop } from "../../data/shop/store";
import type { CashMoveReason, Denoms, RegisterSession } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Textarea } from "../kit";
import { AmountField, DenominationCounter, useNames } from "../money/shared";
import { useCan } from "../access";

export const MOVE_REASON: Record<CashMoveReason, [string, string]> = {
  bank_deposit: ["Bank deposit", "ব্যাংকে জমা"], petty_expense: ["Petty expense", "ছোট খরচ"], owner_withdrawal: ["Owner withdrawal", "মালিকের উত্তোলন"],
  change_float: ["Change / float top-up", "খুচরা / ফ্লোট যোগ"], other: ["Other", "অন্যান্য"],
};

export function OpenSessionDialog({ registerId, branchId, onClose, onOpened }: { registerId: string; branchId: string; onClose: () => void; onOpened?: (s: RegisterSession) => void }) {
  const { tr, money } = useLocale();
  const actions = useTillActions();
  const toast = useToast();
  const names = useNames();
  const last = useShop(d => d.sessions.find(s => s.registerId === registerId && s.status === "closed"));
  const [mode, setMode] = useState<"count" | "amount">("count");
  const [denoms, setDenoms] = useState<Denoms>({});
  const [amount, setAmount] = useState(0);
  const float = mode === "count" ? denomTotal(denoms) : amount;
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const session = await actions.openSession({ registerId, branchId, ...(mode === "count" ? { denoms } : { float: amount }) });
      toast(tr(`${names.register(registerId)} is open with ${money(session.float)}`, `${names.register(registerId)} খোলা হয়েছে, ফ্লোট ${money(session.float)}`), "success");
      onClose();
      onOpened?.(session);
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={tr(`Open ${names.register(registerId)}`, `${names.register(registerId)} খুলুন`)}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} onClick={() => void open()}>{tr("Open register", "রেজিস্টার খুলুন")} · {money(float)}</Button></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-neutral-600">{tr("Count the cash in the drawer before the first sale. This is the float.", "প্রথম বিক্রির আগে ড্রয়ারের টাকা গুনুন। এটাই ফ্লোট।")}{last?.counted != null ? ` ${tr(`Last close counted ${money(last.counted)}.`, `শেষ বন্ধে গণনা ছিল ${money(last.counted)}।`)}` : ""}</p>
        <SegmentedControl value={mode} onChange={setMode} options={[{ value: "count", label: tr("Count notes", "নোট গুনুন") }, { value: "amount", label: tr("Enter total", "মোট লিখুন") }]} />
        {mode === "count" ? <DenominationCounter value={denoms} onChange={setDenoms} /> : <AmountField autoFocus paisa={amount} onChange={setAmount} label={tr("Float", "ফ্লোট")} />}
      </div>
    </Dialog>
  );
}

export function CashMoveDialog({ session, kind, onClose }: { session: RegisterSession; kind: "cash_in" | "cash_out"; onClose: () => void }) {
  const { tr, bn, money } = useLocale();
  const actions = useTillActions();
  const toast = useToast();
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState<CashMoveReason>(kind === "cash_out" ? "bank_deposit" : "change_float");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await actions.moveCash({ sessionId: session.id, kind, reason, amount, note });
      toast(kind === "cash_in" ? tr(`${money(amount)} added to the drawer`, `ড্রয়ারে ${money(amount)} যোগ`) : tr(`${money(amount)} taken out`, `${money(amount)} বের করা হলো`), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={kind === "cash_in" ? tr("Cash in", "নগদ জমা") : tr("Cash out", "নগদ উত্তোলন")}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!(amount > 0)} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></>}>
      <div className="space-y-3">
        <AmountField autoFocus paisa={amount} onChange={setAmount} label={tr("Amount", "পরিমাণ")} />
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {CASH_REASONS.filter(r => (kind === "cash_in" ? r === "change_float" || r === "other" : r !== "change_float")).map(r => (
            <button key={r} role="radio" aria-checked={reason === r} onClick={() => setReason(r)} className={`h-10 rounded-xl border px-3 text-[13px] font-semibold ${reason === r ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700"}`}>{bn ? MOVE_REASON[r][1] : MOVE_REASON[r][0]}</button>
          ))}
        </div>
        <TextInput label={reason === "other" || reason === "petty_expense" ? tr("What was it for?", "কিসের জন্য?") : tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} placeholder={reason === "bank_deposit" ? tr("Deposit slip no.", "জমা স্লিপ নম্বর") : ""} />
      </div>
    </Dialog>
  );
}

export function CloseSessionDialog({ session, onClose, onClosed }: { session: RegisterSession; onClose: () => void; onClosed?: (s: RegisterSession) => void }) {
  const { tr, money, num } = useLocale();
  const actions = useTillActions();
  const toast = useToast();
  const names = useNames();
  const db = useShop(d => d);
  useSession(session.id); // the latest figures, not those of when the page opened
  const sum = figuresOf(db, db.sessions.find(s => s.id === session.id) ?? session);
  // on the server held sales belong to the branch: they stay when a register closes
  const held = shopConnected ? [] : db.held.filter(h => h.registerId === session.registerId);
  const limit = db.settings.cash.varianceReasonOver;
  const [mode, setMode] = useState<"count" | "amount">("count");
  const [denoms, setDenoms] = useState<Denoms>({});
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [discard, setDiscard] = useState(false);
  const counted = mode === "count" ? denomTotal(denoms) : amount;
  const variance = counted - (sum?.expected ?? 0);
  // blind close: a cashier without "see expected cash" counts without seeing what the drawer should hold
  const blind = !useCan()("cash.view_expected");
  const waiting = shopConnected && !blind && !sum;
  const [busy, setBusy] = useState(false);
  const needNote = !blind && Math.abs(variance) > limit;
  const close = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const s = await actions.closeSession({ sessionId: session.id, ...(mode === "count" ? { denoms } : { counted: amount }), note: note.trim() || undefined, discardHeld: discard });
      toast(tr(`${s.number} closed`, `${s.number} বন্ধ হয়েছে`), "success");
      onClose();
      onClosed?.(s);
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={tr(`Close ${names.register(session.registerId)}`, `${names.register(session.registerId)} বন্ধ করুন`)}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={waiting || (held.length > 0 && !discard) || (needNote && note.trim().length < 5)} onClick={() => void close()}>{tr("Close and print Z-report", "বন্ধ ও জেড-রিপোর্ট")}</Button></>}>
      <div className="space-y-3">
        {held.length > 0 && (
          <label className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
            <input type="checkbox" checked={discard} onChange={e => setDiscard(e.target.checked)} className="mt-0.5 h-4 w-4 accent-black" />
            <span>{tr(`${held.length} held sale(s) on this register. Resume them in POS, or tick to discard them and close.`, `এই রেজিস্টারে ${num(held.length)}টি হোল্ড বিক্রি। POS-এ চালু করুন, অথবা বাতিল করে বন্ধ করতে টিক দিন।`)}</span>
          </label>
        )}
        <SegmentedControl value={mode} onChange={setMode} options={[{ value: "count", label: tr("Count notes", "নোট গুনুন") }, { value: "amount", label: tr("Enter total", "মোট লিখুন") }]} />
        {mode === "count" ? <DenominationCounter value={denoms} onChange={setDenoms} /> : <AmountField autoFocus paisa={amount} onChange={setAmount} label={tr("Counted cash", "গণনা করা নগদ")} />}
        {blind ? (
          <div className="rounded-2xl bg-neutral-50 p-3 text-center">
            <div className="text-[11.5px] text-neutral-500">{tr("Counted", "গণনা")}</div><div className="text-[16px] font-bold tabular-nums">{money(counted)}</div>
            <p className="mt-1 text-[12px] text-neutral-500">{tr("Blind close: a manager reviews the difference after you close.", "ব্লাইন্ড ক্লোজ: বন্ধ করার পর ম্যানেজার পার্থক্য দেখবেন।")}</p>
          </div>
        ) : (
        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-neutral-50 p-3 text-center">
          <div><div className="text-[11.5px] text-neutral-500">{tr("Expected", "প্রত্যাশিত")}</div><div className="text-[16px] font-bold tabular-nums">{sum ? money(sum.expected) : "…"}</div></div>
          <div><div className="text-[11.5px] text-neutral-500">{tr("Counted", "গণনা")}</div><div className="text-[16px] font-bold tabular-nums">{money(counted)}</div></div>
          <div><div className="text-[11.5px] text-neutral-500">{variance < 0 ? tr("Short", "কম") : variance > 0 ? tr("Over", "বেশি") : tr("Variance", "পার্থক্য")}</div><div className={`text-[16px] font-bold tabular-nums ${variance < 0 ? "text-red-600" : variance > 0 ? "text-amber-700" : "text-cyan-700"}`}>{money(Math.abs(variance))}</div></div>
        </div>
        )}
        {needNote && <Textarea label={tr(`Reason (over ${money(limit)} needs one)`, `কারণ (${money(limit)}-এর বেশি হলে লাগবে)`)} value={note} onChange={setNote} rows={2} />}
        {!needNote && <TextInput label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} />}
      </div>
    </Dialog>
  );
}
