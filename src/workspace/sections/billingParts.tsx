// Pieces that Super Admin → Billing and a shop's Billing tab share: writing down a payment, changing an invoice,
// and the two desks that only the live service has (what shops say they paid, SMS names they ask for).
import { useState } from "react";
import type { PlatformInvoice, Tenant } from "../../data/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, KV, ReasonDialog, Textarea, useCan, useWs } from "../kit";
import { METHOD } from "../reports";
import { ShopPicture } from "./shopParts";
import { W, connected, errorText, useWsDb, type Payment } from "../wsData";

export const INV_TONE: Record<PlatformInvoice["status"], "success" | "warning" | "neutral" | "danger"> = { paid: "success", open: "warning", draft: "neutral", void: "neutral", uncollectible: "danger", refunded: "neutral" };
export const KIND: Record<NonNullable<PlatformInvoice["kind"]>, string> = { subscription: "Subscription", upgrade: "Upgrade", addon: "Add-on", sms: "SMS", change: "Plan change" };
const METHODS = (["bkash", "nagad", "rocket", "bank", "cash"] as const).map(value => ({ value, label: METHOD[value] }));
const REF = /^[A-Za-z0-9][A-Za-z0-9 ./_-]{3,59}$/;

/** What an open invoice still needs: credit of the shop pays part of it. */
export const toPay = (i: PlatformInvoice, t: Tenant | undefined) => Math.max(0, i.total - (connected ? t?.credit ?? 0 : 0));

/** Money that arrived outside the payment page. With an invoice it pays it; without one it becomes the shop's credit. */
export function PaymentDialog({ tenant, invoice, onClose }: { tenant: Tenant; invoice?: PlatformInvoice; onClose: () => void }) {
  const { money } = useLocale();
  const toast = useToast();
  const [key] = useState(() => crypto.randomUUID()); // the same form sent twice books once
  const need = invoice ? toPay(invoice, tenant) : 0;
  const [amount, setAmount] = useState(need);
  const [method, setMethod] = useState<Payment["method"]>("bkash");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = amount > 0 && REF.test(ref.trim()) && (!invoice || amount >= need);
  const save = async () => {
    setBusy(true);
    try {
      const booked = await W.recordPayment(invoice ? { invoiceId: invoice.id } : { tenantId: tenant.id }, { key, method, ref: ref.trim(), amount, note: note.trim() });
      toast(booked === "invoice" ? `${invoice?.number ?? "The open bill"} is paid` : `${money(amount)} added to ${tenant.name}'s credit`);
      onClose();
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={invoice ? `Payment for ${invoice.number}` : "Record a payment"} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={busy} disabled={!ok} onClick={() => void save()}>{invoice ? "Mark paid" : "Record"}</Button>
    </>}>
      <div className="space-y-4">
        <p className="text-[13px] text-neutral-600">{invoice ? `${tenant.name} has to pay ${money(need)}${need < invoice.total ? ` (${money(invoice.total)} less ${money(invoice.total - need)} credit)` : ""}. Anything above it becomes the shop's credit.` : `The money becomes credit of ${tenant.name}. If it covers the open bill, the bill is paid with it.`}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput label="Amount received" paisa={amount} onChange={setAmount} hint={invoice && amount > 0 && amount < need ? `At least ${money(need)}` : undefined} />
          <Select label="Method" value={method} onChange={v => setMethod(v as Payment["method"])} options={METHODS} />
        </div>
        <TextInput label="Transaction number" value={ref} onChange={e => setRef(e.target.value.toUpperCase())} placeholder="e.g. 9XK2A7B1C" hint="From the bKash, Nagad or bank message. For cash: your receipt number." />
        <TextInput label="Note (optional)" value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** Adds to or takes from a shop's credit without money (API mode). */
export function CreditDialog({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const { money } = useLocale();
  const toast = useToast();
  const [key] = useState(() => crypto.randomUUID());
  const [way, setWay] = useState("give");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await W.giveCredit(tenant.id, key, way === "give" ? amount : -amount, reason.trim()); toast("Credit changed"); onClose(); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="Change credit" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={amount <= 0 || reason.trim().length < 3} onClick={() => void save()}>Save</Button></>}>
      <div className="space-y-4">
        <p className="text-[13px] text-neutral-600">{tenant.name} has {money(tenant.credit ?? 0)} credit. Use this for goodwill or a correction, not for money that arrived.</p>
        <Select label="What to do" value={way} onChange={setWay} options={[{ value: "give", label: "Give credit" }, { value: "take", label: "Take credit back" }]} />
        <MoneyInput label="Amount" paisa={amount} onChange={setAmount} />
        <Textarea label="Reason" value={reason} onChange={setReason} rows={2} />
      </div>
    </Dialog>
  );
}

export type InvoiceAct = "void" | "refunded" | "uncollectible";
export function InvoiceActDialog({ invoice, act, onClose }: { invoice: PlatformInvoice | null; act: InvoiceAct | null; onClose: () => void }) {
  const toast = useToast();
  const [give, setGive] = useState<"money" | "credit">("money");
  const body = act === "void" ? (connected && invoice?.kind === "subscription" ? "The shop doesn't have to pay this invoice. A new one is made from its plan, prices and VAT as they are today." : "The shop doesn't have to pay this invoice, and what it was for doesn't happen.")
    : act === "refunded" ? connected ? "What the shop bought stays on, except SMS it hasn't used. Change its plan or status yourself if it should end. Whatever was paid from credit goes back to its credit." : "What the shop bought stays on. Change its plan or status yourself if it should end."
    : "Use this when the money won't come. The shop stays as it is and can start again with a new bill.";
  return (
    <ReasonDialog open={!!act && !!invoice} onClose={onClose} danger={act !== "void"} title={act === "void" ? "Void invoice" : act === "refunded" ? "Refund invoice" : "Write off invoice"} body={body} confirmLabel={act === "refunded" ? "Refund" : "Confirm"}
      onConfirm={r => { if (invoice && act) W.setInvoice(invoice.id, act, r, give).then(() => toast(`${invoice.number}: ${act === "uncollectible" ? "written off" : act === "void" ? "voided" : act}`), e => toast(errorText(e), "error")); }}>
      {act === "refunded" && connected && <Select label="Give back" value={give} onChange={v => setGive(v as "money" | "credit")} options={[{ value: "money", label: "Money (you send it yourself)" }, { value: "credit", label: "Credit for its next bills" }]} />}
    </ReasonDialog>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => <li className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px] sm:px-5">{children}</li>;

/** Shops that wrote "I have paid": somebody looks for the money and says yes or no. */
export function Claims({ tenantId }: { tenantId?: string }) {
  const claims = useWsDb(d => d.platform.desk?.claims)?.filter(c => !tenantId || c.tenantId === tenantId) ?? [];
  const tenants = useWsDb(d => d.tenants);
  const invoices = useWsDb(d => d.platform.invoices);
  const { money, date } = useLocale();
  const { go } = useWs();
  const can = useCan();
  const toast = useToast();
  const [yes, setYes] = useState<string | null>(null);
  const [no, setNo] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [busy, setBusy] = useState(false);
  const open = claims.filter(c => c.status === "open"), done = claims.filter(c => c.status !== "open");
  const of = (id: string) => tenants.find(t => t.id === id), name = (id: string) => of(id)?.name ?? "Shop", number = (id: string) => invoices.find(i => i.id === id)?.number ?? "";
  const c = claims.find(x => x.id === yes);
  const accept = async () => {
    setBusy(true);
    try { await W.decideClaim(c!.id, { ok: true, amount }); toast("Payment booked"); setYes(null); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  if (tenantId && !open.length) return null;
  return (
    <div className="space-y-4">
      <Card title="Waiting for you" subtitle="Look for the transaction number in your bKash, Nagad or bank account. The shop isn't locked for three days meanwhile." pad={false}>
        <ul className="divide-y divide-neutral-100">
          {open.map(x => (
            <Row key={x.id}>
              {!tenantId && <ShopPicture t={of(x.tenantId)} size={34} />}
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{tenantId ? number(x.invoiceId) : <button className="underline-offset-2 hover:underline" onClick={() => go(`/shops/${x.tenantId}/billing`)}>{name(x.tenantId)}</button>} · {money(x.amount)}</div>
                <div className="text-neutral-600">{METHOD[x.method as "bkash"] ?? x.method} <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-[12.5px] font-semibold text-black">{x.ref}</code>{!tenantId && ` · ${number(x.invoiceId)}`}</div>
                <div className="text-[12px] text-neutral-500">{x.by} · {date(x.at, true)}{x.note && ` · ${x.note}`}</div>
              </div>
              {can("billing.manage") && <div className="flex gap-2"><Button size="sm" onClick={() => { setAmount(x.amount); setYes(x.id); }}>Money is there</Button><Button size="sm" variant="secondary" onClick={() => setNo(x.id)}>Not found</Button></div>}
            </Row>
          ))}
          {!open.length && <li className="p-5 text-[13px] text-neutral-500">Nothing to check.</li>}
        </ul>
      </Card>
      {!tenantId && done.length > 0 && (
        <Card title="Earlier" pad={false}>
          <ul className="divide-y divide-neutral-100">
            {done.slice(0, 50).map(x => (
              <Row key={x.id}>
                <div className="min-w-0 flex-1"><b>{name(x.tenantId)}</b> · {money(x.amount)} · <code>{x.ref}</code>{x.reason && <div className="text-neutral-500">{x.reason}</div>}</div>
                <span className="text-neutral-500">{date(x.at)}</span>
                <StatusBadge tone={x.status === "paid" ? "success" : x.status === "late" ? "brand" : "danger"}>{x.status === "late" ? "became credit" : x.status}</StatusBadge>
              </Row>
            ))}
          </ul>
        </Card>
      )}
      {c && (
        <Dialog open onClose={() => setYes(null)} title={`${name(c.tenantId)} paid`} size="sm" footer={<><Button variant="secondary" onClick={() => setYes(null)}>Cancel</Button><Button loading={busy} disabled={amount <= 0} onClick={() => void accept()}>Book payment</Button></>}>
          <div className="space-y-3">
            <KV k="Transaction" v={<code>{c.ref}</code>} />
            <KV k="Should be" v={money(c.amount)} />
            <MoneyInput label="What really arrived" paisa={amount} onChange={setAmount} hint={amount < c.amount ? "Less than the bill: it becomes credit, and the bill stays open." : undefined} />
          </div>
        </Dialog>
      )}
      <ReasonDialog open={!!no} onClose={() => setNo(null)} title="Payment not found" minLength={3} confirmLabel="Tell the owner" body="The owner sees this text and can send another transaction number." onConfirm={r => { if (no) W.decideClaim(no, { ok: false, reason: r }).then(() => toast("The owner was told"), e => toast(errorText(e), "error")); }} />
    </div>
  );
}

/** SMS sender names shops asked for. The provider registers them; here its answer is written down. */
export function SenderNames() {
  const senders = useWsDb(d => d.platform.desk?.senders) ?? [];
  const sms = useWsDb(d => d.platform.desk?.sms);
  const tenants = useWsDb(d => d.tenants);
  const { date } = useLocale();
  const can = useCan();
  const toast = useToast();
  const [yes, setYes] = useState<string | null>(null);
  const [no, setNo] = useState<string | null>(null);
  const [id, setId] = useState("");
  const name = (t: string) => tenants.find(x => x.id === t)?.name ?? "Shop";
  const list = [...senders].sort((a, b) => Number(b.status === "requested") - Number(a.status === "requested"));
  const row = senders.find(s => s.tenantId === yes);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-neutral-500">Register the name with your SMS provider{sms?.live ? ` (${sms.provider})` : ""} first. When it is approved there, enter its sender ID here and the shop's messages use it.</p>
      <Card pad={false}>
        <ul className="divide-y divide-neutral-100">
          {list.map(s => (
            <Row key={s.tenantId}>
              <div className="min-w-0 flex-1"><b className="font-mono">{s.name}</b> · {name(s.tenantId)}<div className="text-[12px] text-neutral-500">asked {date(s.requestedAt)}{s.providerId && ` · sender ID ${s.providerId}`}{s.reason && ` · ${s.reason}`}</div></div>
              <StatusBadge tone={s.status === "approved" ? "success" : s.status === "rejected" ? "danger" : "warning"}>{s.status === "requested" ? "waiting" : s.status}</StatusBadge>
              {can("billing.manage") && <div className="flex gap-2"><Button size="sm" variant={s.status === "requested" ? "primary" : "secondary"} onClick={() => { setId(s.providerId ?? s.name); setYes(s.tenantId); }}>{s.status === "approved" ? "Change ID" : "Approve"}</Button>{s.status !== "rejected" && <Button size="sm" variant="secondary" onClick={() => setNo(s.tenantId)}>Reject</Button>}</div>}
            </Row>
          ))}
          {!list.length && <li><EmptyState icon="send" title="No sender names asked for" /></li>}
        </ul>
      </Card>
      {row && (
        <Dialog open onClose={() => setYes(null)} title={`Approve ${row.name}`} size="sm" footer={<><Button variant="secondary" onClick={() => setYes(null)}>Cancel</Button><Button disabled={id.trim().length < 2} onClick={() => { W.decideSender(row.tenantId, { ok: true, providerId: id.trim() }).then(() => toast(`${row.name} is on`), e => toast(errorText(e), "error")); setYes(null); }}>Approve</Button></>}>
          <TextInput label="Sender ID at the provider" value={id} onChange={e => setId(e.target.value)} hint="Exactly as the provider gave it, or sending fails" />
        </Dialog>
      )}
      <ReasonDialog open={!!no} onClose={() => setNo(null)} title="Reject sender name" minLength={3} confirmLabel="Reject" body="The owner sees this text." onConfirm={r => { if (no) W.decideSender(no, { ok: false, reason: r }).then(() => toast("Rejected"), e => toast(errorText(e), "error")); }} />
    </div>
  );
}
