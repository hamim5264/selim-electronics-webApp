// POS dialogs: variant, serial/IMEI, customer, keypad, discount and held sales.
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { shopConnected } from "../../data/shop/connected";
import { resumeCheck } from "../../data/shop/core";
import { errorText } from "../../data/shop/actions";
import { removeHeld } from "../../data/shop/held";
import { useTillActions } from "../../data/shop/tillActions";
import { sellable } from "../../data/shop/stock";
import { useShop, useShopTenant } from "../../data/shop/store";
import { chartIdFor } from "@devengine/core/sizeCharts";
import { SizeTable } from "@devengine/storefront-ui/sizeChart";
import { useEntitlement } from "../../entitlements";
import type { Discount } from "../../data/shop/posMath";
import type { Customer, HeldSale, Product } from "../../data/shop/types";
import Avatar, { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useConfirm } from "../../ui/Confirm";
import { productName } from "../kit";

const SWATCH: Record<string, string> = { white: "#ffffff", black: "#0a0a0a", navy: "#1e2a4a", maroon: "#6b1d2a", teal: "#0f766e", red: "#dc2626", blue: "#2563eb", green: "#16a34a" };

// ── variants ────────────────────────────────────────────────────────────────────
export function VariantPicker({ parent, branchId, onClose, onPick }: { parent: Product | null; branchId: string; onClose: () => void; onPick: (child: Product) => void }) {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const [guide, setGuide] = useState(false);
  const db = useShop(d => d);
  const children = useMemo(() => (parent ? db.products.filter(p => p.parentId === parent.id && !p.archivedAt) : []), [db, parent]);
  const [sel, setSel] = useState<Record<string, string>>({});
  useEffect(() => { setSel({}); setGuide(false); }, [parent]);
  if (!parent) return null;
  const now = mockNow();
  const options = parent.options ?? [];
  const chartId = can("pack.fashion") ? chartIdFor(parent, id => db.products.find(p => p.id === id), id => db.categories.find(c => c.id === id)) : null;
  const chart = chartId ? db.sizeCharts?.find(c => c.id === chartId) : undefined;
  const match = children.find(c => options.every(o => c.attributes?.[o.name] === sel[o.name]));
  const stockOf = (attrs: Record<string, string>) => children.filter(c => Object.entries(attrs).every(([k, v]) => c.attributes?.[k] === v)).reduce((s, c) => s + sellable(db, c, branchId, now), 0);
  return (
    <Dialog open={!!parent} onClose={onClose} title={parent.nameEn} size="md"
      footer={<div className="flex items-center justify-between gap-3"><span className="text-[13px] text-neutral-600">{match ? `${money(match.price)} · ${num(sellable(db, match, branchId, now))} ${tr("in stock", "স্টকে")}` : tr("Choose all options", "সব অপশন বাছুন")}</span><Button disabled={!match || sellable(db, match, branchId, now) <= 0} onClick={() => { if (match) { onPick(match); onClose(); } }}>{tr("Add to cart", "কার্টে যোগ")}</Button></div>}>
      <div className="space-y-4">
        {chart && <div>
          <button type="button" aria-expanded={guide} onClick={() => setGuide(g => !g)} className="flex h-10 items-center gap-2 rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold hover:border-black"><Icon name="layers" size={15} />{tr("Size guide", "সাইজ গাইড")}</button>
          {guide && <div className="mt-3 text-[14px]"><div className="mb-2 font-semibold">{(bn && chart.nameBn) || chart.name}</div><SizeTable chart={chart} bn={bn} /></div>}
        </div>}
        {options.map(o => (
          <div key={o.name}>
            <div className="mb-2 text-[12.5px] font-semibold text-neutral-700">{o.name}</div>
            <div className="flex flex-wrap gap-2">
              {o.values.map(v => {
                const on = sel[o.name] === v;
                const left = stockOf({ ...sel, [o.name]: v });
                const sw = SWATCH[v.toLowerCase()];
                return (
                  <button key={v} onClick={() => setSel(s => ({ ...s, [o.name]: v }))} aria-pressed={on} disabled={left <= 0}
                    className={`flex min-h-11 min-w-14 items-center justify-center gap-2 rounded-xl border px-3.5 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 disabled:line-through ${on ? "border-black bg-black text-white" : "border-neutral-200 bg-white text-black hover:border-black"}`}>
                    {sw && <span className="h-4 w-4 rounded-full ring-1 ring-black/15" style={{ background: sw }} />}{v}
                    <span className={`text-[11px] font-medium ${on ? "text-neutral-400" : "text-neutral-500"}`}>{num(left)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

// ── serials / IMEI ──────────────────────────────────────────────────────────────
export function SerialPicker({ product, branchId, taken, onClose, onPick }: { product: Product | null; branchId: string; taken: string[]; onClose: () => void; onPick: (serialIds: string[]) => void }) {
  const { tr } = useLocale();
  const serials = useShop(d => d.serials);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { setQ(""); setPicked([]); }, [product]);
  if (!product) return null;
  const list = serials.filter(s => s.productId === product.id && s.branchId === branchId && s.status === "in_stock" && !taken.includes(s.id) && s.serial.includes(toAsciiDigits(q).trim()));
  return (
    <Dialog open={!!product} onClose={onClose} title={tr("Pick IMEI / serial", "IMEI / সিরিয়াল বাছুন")} size="md"
      footer={<div className="flex items-center justify-between gap-3"><span className="text-[13px] text-neutral-600">{tr("{n} selected", "{n}টি বাছাই", { n: picked.length })}</span><Button disabled={!picked.length} onClick={() => { onPick(picked); onClose(); }}>{tr("Add to cart", "কার্টে যোগ")}</Button></div>}>
      <div className="space-y-3">
        <p className="text-[13px] text-neutral-600">{product.nameEn} · {tr("each unit needs its own serial", "প্রতিটি ইউনিটের নিজস্ব সিরিয়াল")}</p>
        <input data-autofocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Type or scan the IMEI", "IMEI লিখুন বা স্ক্যান করুন")}
          onKeyDown={e => { if (e.key === "Enter" && list.length === 1) { onPick([...picked, list[0].id].filter((v, i, a) => a.indexOf(v) === i)); onClose(); } }}
          className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] focus:border-black focus:outline-none" />
        <ul className="max-h-[46dvh] space-y-1.5 overflow-y-auto">
          {list.length === 0 && <li className="rounded-xl bg-neutral-50 p-5 text-center text-[13px] text-neutral-500">{tr("No serials in stock at this branch", "এই শাখায় কোনো সিরিয়াল নেই")}</li>}
          {list.map(s => {
            const on = picked.includes(s.id);
            return (
              <li key={s.id}>
                <button onClick={() => setPicked(p => (on ? p.filter(x => x !== s.id) : [...p, s.id]))} aria-pressed={on}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left font-mono text-[14px] ${on ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${on ? "border-brand bg-brand text-black" : "border-neutral-300"}`}>{on && <Icon name="check" size={13} stroke={2.6} />}</span>
                  {s.serial}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}

// ── customers ───────────────────────────────────────────────────────────────────
export function CustomerPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (c: Customer) => void }) {
  const { tr, bn, money } = useLocale();
  const customers = useShop(d => d.customers);
  const priceLists = useShop(d => d.priceLists);
  const actions = useTillActions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => { if (open) { setQ(""); setAdding(false); } }, [open]);
  const s = toAsciiDigits(q).toLowerCase().replace(/^\+?88/, "");
  const list = customers.filter(c => !s || `${c.nameEn} ${c.nameBn ?? ""} ${c.phone.replace(/^\+?88/, "")}`.toLowerCase().includes(s)).slice(0, 40);
  const add = async () => {
    setBusy(true);
    try {
      const customer = await actions.saveCustomer({ nameEn: name, phone });
      toast(tr("Customer added", "গ্রাহক যোগ হয়েছে"));
      onPick(customer);
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Customer", "গ্রাহক")} size="md">
      {adding ? (
        <div className="space-y-3">
          <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Name", "নাম")}</span><input data-autofocus value={name} onChange={e => setName(e.target.value)} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 focus:border-black focus:outline-none" /></label>
          <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Mobile", "মোবাইল")}</span><input inputMode="tel" value={phone} onChange={e => setPhone(toAsciiDigits(e.target.value))} placeholder="01XXXXXXXXX" className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 focus:border-black focus:outline-none" /></label>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setAdding(false)}>{tr("Back", "ফিরে যান")}</Button><Button onClick={() => void add()} loading={busy} disabled={!name.trim() || phone.length < 11}>{tr("Add customer", "গ্রাহক যোগ")}</Button></div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-neutral-200 px-3 focus-within:border-black">
              <Icon name="search" size={16} className="text-neutral-400" />
              <input data-autofocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Name or mobile", "নাম বা মোবাইল")} className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
            </label>
            <Button variant="secondary" icon="userPlus" onClick={() => { setAdding(true); setName(/\d/.test(q) ? "" : q); setPhone(/\d/.test(q) ? toAsciiDigits(q) : ""); }}>{tr("New", "নতুন")}</Button>
          </div>
          <ul className="max-h-[50dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
            {list.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No customer found", "গ্রাহক পাওয়া যায়নি")}</li>}
            {list.map(c => {
              const pl = priceLists.find(l => l.id === c.priceListId);
              return (
                <li key={c.id}>
                  <button onClick={() => onPick(c)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50">
                    <Avatar src={c.avatar} name={c.nameEn} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{bn && c.nameBn ? c.nameBn : c.nameEn}</span>
                      <span className="block text-[12px] text-neutral-500">{c.phone.replace("+880", "0")}{pl ? ` · ${bn ? pl.nameBn : pl.name} ${tr("price", "দাম")}` : ""}</span>
                    </span>
                    {c.due > 0 && <span className="rounded-lg bg-amber-50 px-2 py-1 text-[12px] font-semibold text-amber-700">{tr("Due", "বাকি")} {money(c.due)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

// ── keypad (quantity / price) ─────────────────────────────────────────────────
export function Keypad({ open, title, initial, decimals, money: isMoney, onClose, onDone }: { open: boolean; title: string; initial: number; decimals: boolean; money?: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const { tr } = useLocale();
  const [v, setV] = useState("");
  useEffect(() => { if (open) setV(""); }, [open]);
  const shown = v || String(initial);
  const press = (k: string) => setV(prev => {
    if (k === "⌫") return prev.slice(0, -1);
    if (k === "." && (!decimals || prev.includes("."))) return prev;
    return (prev + k).replace(/^0+(\d)/, "$1").slice(0, 10);
  });
  const ok = () => { const n = Number(v || initial); if (n > 0) { onDone(n); onClose(); } };
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      const k = toAsciiDigits(e.key);
      if (/^[0-9.]$/.test(k)) { e.preventDefault(); press(k); }
      else if (e.key === "Backspace") { e.preventDefault(); press("⌫"); }
      else if (e.key === "Enter") { e.preventDefault(); ok(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  return (
    <Dialog open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-3">
        <div className="rounded-2xl bg-neutral-100 px-4 py-3 text-right font-mono text-[30px] font-semibold tabular-nums">{isMoney ? "৳" : ""}{shown}</div>
        <div className="grid grid-cols-3 gap-2">
          {["7", "8", "9", "4", "5", "6", "1", "2", "3", decimals ? "." : "00", "0", "⌫"].map(k => (
            <button key={k} onClick={() => (k === "00" ? (press("0"), press("0")) : press(k))} className="h-14 rounded-xl border border-neutral-200 text-[20px] font-semibold hover:border-black active:bg-neutral-100">{k}</button>
          ))}
        </div>
        <Button block size="lg" onClick={ok}>{tr("Done", "ঠিক আছে")}</Button>
      </div>
    </Dialog>
  );
}

// ── discount ────────────────────────────────────────────────────────────────────
export function DiscountDialog({ open, title, initial, capPct, onClose, onDone }: { open: boolean; title: string; initial: Discount; capPct: number; onClose: () => void; onDone: (d: Discount) => void }) {
  const { tr } = useLocale();
  const [kind, setKind] = useState<Discount["kind"]>(initial.kind);
  const [text, setText] = useState("");
  useEffect(() => { if (open) { setKind(initial.kind); setText(initial.value ? String(initial.kind === "fixed" ? initial.value / 100 : initial.value) : ""); } }, [open, initial]);
  const value = Number(text) || 0;
  const done = () => { onDone({ kind, value: kind === "fixed" ? Math.round(value * 100) : Math.min(100, value) }); onClose(); };
  return (
    <Dialog open={open} onClose={onClose} title={title} size="sm"
      footer={<div className="flex justify-between gap-2"><Button variant="ghost" onClick={() => { onDone({ kind: "fixed", value: 0 }); onClose(); }}>{tr("Remove", "সরান")}</Button><Button onClick={done}>{tr("Apply", "প্রয়োগ")}</Button></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(["pct", "fixed"] as const).map(k => <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`h-11 rounded-xl border text-[14px] font-semibold ${kind === k ? "border-black bg-black text-white" : "border-neutral-200"}`}>{k === "pct" ? "%" : "৳"}</button>)}
        </div>
        <input data-autofocus inputMode="decimal" value={text} onChange={e => setText(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, ""))} onKeyDown={e => e.key === "Enter" && done()}
          className="h-14 w-full rounded-xl border border-neutral-200 px-4 text-right font-mono text-[24px] focus:border-black focus:outline-none" placeholder="0" />
        <div className="flex flex-wrap gap-2">{(kind === "pct" ? [5, 10, 15] : [20, 50, 100, 500]).map(v => <button key={v} onClick={() => setText(String(v))} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-[13px] font-semibold hover:bg-neutral-200">{kind === "pct" ? `${v}%` : `৳${v}`}</button>)}</div>
        <p className="text-[12px] text-neutral-500">{tr("Over {n}% needs a manager PIN.", "{n}% এর বেশি হলে ম্যানেজার পিন লাগবে।", { n: capPct })}</p>
      </div>
    </Dialog>
  );
}

// ── held sales ──────────────────────────────────────────────────────────────────
/** Puts the cart aside under a name or a note, so the right one is found again. */
export function HoldDialog({ open, onClose, onHold }: { open: boolean; onClose: () => void; onHold: (note: string) => Promise<void> }) {
  const { tr } = useLocale();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setNote(""); }, [open]);
  const go = async () => { if (busy) return; setBusy(true); try { await onHold(note); } finally { setBusy(false); } };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Hold this sale", "বিক্রি হোল্ড করুন")} size="sm" footer={<Button block size="lg" icon="pause" loading={busy} onClick={() => void go()}>{tr("Hold", "হোল্ড")}</Button>}>
      <label className="block text-[13px] font-medium">{tr("Name or note (optional)", "নাম বা নোট (ঐচ্ছিক)")}
        <input data-autofocus value={note} maxLength={80} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); void go(); } }} placeholder={tr("Blue shirt, coming back", "নীল শার্ট, আবার আসবেন")}
          className="mt-1.5 h-12 w-full rounded-xl border border-neutral-200 px-3.5 text-[15px] focus:border-black focus:outline-none" />
      </label>
    </Dialog>
  );
}

export function HeldSales({ open, onClose, branchId, list, reload, onResume }: { open: boolean; onClose: () => void; branchId: string; list: HeldSale[]; reload: () => Promise<void>; onResume: (h: HeldSale) => Promise<void> }) {
  const { tr, bn, money, num, date } = useLocale();
  const db = useShop(d => d);
  const tenant = useShopTenant();
  const confirm = useConfirm();
  const toast = useToast();
  const now = mockNow();
  const [busy, setBusy] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  // another counter may have taken one since the last look
  useEffect(() => { if (open) { setWhy(""); reload().catch(e => setWhy(errorText(e))); } }, [open, reload]);
  const take = async (h: HeldSale) => { if (busy) return; setBusy(h.id); try { await onResume(h); } finally { setBusy(null); } };
  const drop = async (h: HeldSale) => {
    if (!(await confirm({ title: tr("Remove this held sale?", "এই হোল্ড বিক্রি মুছবেন?"), body: tr("It leaves every counter.", "সব কাউন্টার থেকে চলে যাবে।"), confirmLabel: tr("Remove", "মুছুন"), tone: "danger" }))) return;
    try { await removeHeld(tenant, h); } catch (e) { toast(errorText(e), "error"); void reload().catch(() => undefined); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Held sales", "হোল্ড করা বিক্রি")}>
      {why && <p role="alert" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{why}</p>}
      {list.length === 0 ? <p className="py-8 text-center text-[14px] text-neutral-600">{tr("No held sales", "কোনো হোল্ড নেই")}</p> : (
        <div className="space-y-2.5">
          {list.map(h => {
            const c = db.customers.find(x => x.id === h.customerId);
            const issues = resumeCheck(db, h, branchId, now).filter(x => x.problem);
            const total = h.total ?? h.lines.reduce((s, l) => s + (l.pack ? l.pack.price * l.pack.qty : l.unitPrice * l.qty), 0);
            return (
              <div key={h.id} className="flex items-center gap-3 rounded-2xl border border-neutral-200 p-3">
                <div className="flex -space-x-2">{h.lines.slice(0, 3).map(l => { const p = db.products.find(x => x.id === l.productId); return <ProductThumb key={l.key} src={p?.img} name={p?.nameEn ?? "?"} size={36} className="rounded-lg ring-2 ring-white" />; })}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold">{h.note || (c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in customer", "সাধারণ গ্রাহক"))}</div>
                  <div className="text-[12px] text-neutral-600">{tr(h.lines.length === 1 ? "{n} item" : "{n} items", "{n}টি পণ্য", { n: num(h.lines.length) })} · {date(h.at, true)}{h.by ? ` · ${h.by}` : ""}</div>
                  {h.note && c && <div className="text-[12px] text-neutral-500">{bn && c.nameBn ? c.nameBn : c.nameEn}</div>}
                  {shopConnected && !h.onServer && <div className="text-[12px] font-medium text-amber-700">{tr("Only on this device until the internet is back", "ইন্টারনেট না ফেরা পর্যন্ত শুধু এই ডিভাইসে")}</div>}
                  {issues.length > 0 && <div className="mt-0.5 text-[12px] font-medium text-amber-700">{issues.map(i => `${productName(db, db.products.find(p => p.id === i.line.productId), bn)}: ${i.problem}`).join(" · ")}</div>}
                  <div className="mt-0.5 text-[14px] font-semibold">{money(total)}</div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Button size="sm" loading={busy === h.id} onClick={() => void take(h)}>{tr("Resume", "চালু করুন")}</Button>
                  <button onClick={() => void drop(h)} aria-label={tr("Delete", "মুছুন")} className="flex h-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-red-50 hover:text-red-600"><Icon name="trash" size={15} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
