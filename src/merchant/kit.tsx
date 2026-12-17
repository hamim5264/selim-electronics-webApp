// Shared building blocks for the phase-C merchant modules: navigation context, page frame, manager PIN,
// product picker, scanner hook, code lookup and printing. Generic layout pieces come from the workspace kit.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useEntitlement } from "../entitlements";
import { useLocale } from "../i18n";
import { toAsciiDigits } from "../i18n/format";
import { mockNow } from "../data/mock/store";
import { parseScaleBarcode } from "../data/shop/posMath";
import { sellable } from "../data/shop/stock";
import { useShop } from "../data/shop/store";
import { useShopRun } from "../data/shop/actions";
import { shopConnected } from "../data/shop/connected";
import type { Approved } from "../data/shop/outbox";
import { useTillActions } from "../data/shop/tillActions";
import { ApiError } from "../api/client";
import { logOverrideTx, pinApprover } from "../data/shop/team";
import type { Permission, Product, Serial, ShopDb } from "../data/shop/types";
import type { Branch } from "../data/types";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { ProductThumb } from "../ui/Avatar";
import { Dialog } from "../ui/Sheet";
import { WRITE_PERMISSION, useRoleAllows } from "./access";
import { useDevice } from "../hardware/device";
import { ScanReader, bareCode, beep, listen } from "../hardware/scanner";
import ScanButton from "./devices/ScanButton";

export { Card, FilterSelect, KV, SearchBox, Tabs, Textarea } from "../workspace/kit";
import { ExportMenu as BaseExportMenu } from "../workspace/kit";

/** The shared export menu with a Bangla/English default label. */
export function ExportMenu(props: React.ComponentProps<typeof BaseExportMenu>) {
  const { tr } = useLocale();
  return <BaseExportMenu {...props} label={props.label ?? tr("Export", "এক্সপোর্ট")} />;
}

// ── navigation ──────────────────────────────────────────────────────────────────
export type MerchantNavCtx = {
  /** path segments after the module id: /:shop/admin/products/new → ["new"] */
  sub: string[];
  /** go("products/p_1") */
  go: (path: string) => void;
  /** "all" or a branch id, from the top bar */
  branchId: string;
  setBranch: (id: string) => void;
  branches: Branch[];
  /** any branch by its id, closed ones too: for names on past records */
  branchOf: (id: string | null | undefined) => Branch | undefined;
  /** a concrete branch for actions that need one (the chosen branch, or the default) */
  activeBranch: Branch;
  /** the nav id on screen: decides which role permission allows writes */
  module?: string;
};
export const MerchantNav = createContext<MerchantNavCtx | null>(null);
export function useMerchantNav(): MerchantNavCtx {
  const v = useContext(MerchantNav);
  if (!v) throw new Error("useMerchantNav outside MerchantShell");
  return v;
}
/** Writes are allowed only in full mode (not read-only, not locked) and when the member's role may change this module. */
export function useWritable(): boolean {
  const full = useEntitlement().effective.mode === "full";
  const nav = useContext(MerchantNav);
  const allows = useRoleAllows();
  const need = nav?.module ? WRITE_PERMISSION[nav.module] : undefined;
  return full && (!need || need.some(allows));
}

export const branchLabel = (b: Branch | undefined, bn: boolean) => (b ? (bn ? b.nameBn : b.nameEn) : "");

// ── naming ──────────────────────────────────────────────────────────────────────
export function productName(db: Pick<ShopDb, "products">, p: Product | undefined, bn = false): string {
  if (!p) return "—";
  const parent = p.parentId ? db.products.find(x => x.id === p.parentId) : undefined;
  const base = bn ? (parent?.nameBn || p.nameBn || parent?.nameEn || p.nameEn) : (parent?.nameEn ?? p.nameEn);
  return p.attributes && parent ? `${base} · ${Object.values(p.attributes).join(" / ")}` : base;
}
export const unitName = (db: Pick<ShopDb, "units">, id: string, bn = false) => {
  const u = db.units.find(x => x.id === id);
  return u ? (bn ? u.nameBn : u.name) : "";
};
export function useProductName() {
  const { bn } = useLocale();
  const products = useShop(d => d.products);
  return (idOrP: string | Product | undefined) => productName({ products }, typeof idOrP === "string" ? products.find(p => p.id === idOrP) : idOrP, bn);
}

// ── page frame ──────────────────────────────────────────────────────────────────
export function Page({ title, subtitle, back, actions, children, tabs, wide = true }: {
  title: string; subtitle?: React.ReactNode; back?: { label: string; to: string }; actions?: React.ReactNode; children: React.ReactNode; tabs?: React.ReactNode; wide?: boolean;
}) {
  const { go } = useMerchantNav();
  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`mx-auto space-y-4 p-4 pb-28 sm:p-6 sm:pb-10 lg:p-8 ${wide ? "max-w-[1400px]" : "max-w-3xl"}`}>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {back && (
              <button onClick={() => go(back.to)} className="mb-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-neutral-500 hover:text-black">
                <Icon name="chevronLeft" size={14} /> {back.label}
              </button>
            )}
            <h1 className="text-[22px] font-bold tracking-tight text-black sm:text-[26px]">{title}</h1>
            {subtitle && <div className="mt-1 text-[13.5px] text-neutral-500">{subtitle}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {tabs}
        {children}
      </div>
    </div>
  );
}

/** Small "locked by plan" note for an action inside a page. */
export function PlanNote({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2.5 py-1.5 text-[12px] font-medium text-neutral-600"><Icon name="lock" size={12} /> {children}</span>;
}

// ── manager PIN ─────────────────────────────────────────────────────────────────
/**
 * Ask someone with a higher permission to approve one action (discount over the cap, below-floor price, void, late return).
 * Any active member whose role has `permission` can type their PIN. It grants this action only; both people are logged.
 */
export function PinDialog({ open, onClose, reason, permission, onApprove }: { open: boolean; onClose: () => void; reason: string; permission: Permission; onApprove: (approver: string, approval: Approved) => void }) {
  const { tr } = useLocale();
  const { approve } = useTillActions();
  const db = useShop(d => d);
  const run = useShopRun();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setV(""); setErr(""); setBusy(false); } }, [open]);
  const wrong = tr("Wrong PIN, or this person can't approve this", "ভুল পিন, অথবা ইনি এটি অনুমোদন করতে পারেন না");
  const submit = async () => {
    if (busy) return;
    let given: Approved;
    if (shopConnected) {
      setBusy(true);
      try {
        given = await approve(permission, v, reason);
      } catch (e) {
        setErr(e instanceof ApiError && e.unreachable ? tr("An approval needs the internet: the PIN is checked by the server.", "অনুমোদনের জন্য ইন্টারনেট লাগবে: পিন সার্ভারে যাচাই হয়।") : e instanceof ApiError && e.status !== 401 ? e.message : wrong);
        setV("");
        setBusy(false);
        return;
      }
    } else {
      const who = pinApprover(db, v, permission);
      if (!who) { setErr(wrong); setV(""); return; }
      run((d, c) => logOverrideTx(d, who, permission, reason, c));
      given = { permission, by: who.name };
    }
    onApprove(given.by, given); onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Manager approval", "ম্যানেজারের অনুমোদন")} size="sm"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={v.length < 4} loading={busy} onClick={() => void submit()}>{tr("Approve", "অনুমোদন")}</Button></div>}>
      <div className="space-y-3">
        <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-[13px] text-neutral-800">{reason}</p>
        <label className="block">
          <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Approver's PIN", "অনুমোদনকারীর পিন")}</span>
          <input data-autofocus type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={v} aria-label={tr("Manager PIN", "ম্যানেজার পিন")}
            onChange={e => { setV(toAsciiDigits(e.target.value).replace(/\D/g, "")); setErr(""); }}
            onKeyDown={e => { if (e.key === "Enter" && v.length >= 4) { e.preventDefault(); e.stopPropagation(); void submit(); } }}
            className={`h-14 w-full rounded-xl border px-4 text-center font-mono text-[24px] tracking-[0.5em] focus:outline-none focus:ring-4 focus:ring-black/5 ${err ? "border-red-400" : "border-neutral-200 focus:border-black"}`} />
        </label>
        {err ? <p role="alert" className="text-[12.5px] text-red-600">{err}</p>
          : shopConnected ? <p className="text-[12px] text-neutral-500">{tr("Each person sets their own PIN in their menu, top right.", "প্রত্যেকে উপরে ডানের মেনু থেকে নিজের পিন দেন।")}</p>
          : <p className="text-[12px] text-neutral-500">{tr("Demo PINs: owner 1234 · manager 1357", "ডেমো পিন: মালিক ১২৩৪ · ম্যানেজার ১৩৫৭")}</p>}
      </div>
    </Dialog>
  );
}

// ── code lookup (barcode, SKU, IMEI, scale label) ────────────────────────────────
export type LookupHit = { product: Product; serial?: Serial; qty?: number; price?: number; /** the barcode of a carton: sold in this unit */ unitId?: string };
export function lookupCode(db: ShopDb, raw: string): LookupHit | null {
  const code = toAsciiDigits(raw).trim();
  if (!code) return null;
  const live = db.products.filter(p => !p.archivedAt);
  const lc = code.toLowerCase();
  const p = live.find(x => x.barcode === code) ?? live.find(x => x.sku.toLowerCase() === lc);
  if (p) return { product: p };
  for (const x of live) {
    const pack = x.packs?.find(k => k.barcode === code);
    if (pack) return { product: x, unitId: pack.unitId };
  }
  const s = db.serials.find(x => x.serial === code);
  if (s) { const sp = live.find(x => x.id === s.productId); if (sp) return { product: sp, serial: s }; }
  const scale = parseScaleBarcode(code, db.settings.scale);
  if (scale) {
    const sp = live.find(x => x.barcode === scale.item);
    if (sp) return "qty" in scale ? { product: sp, qty: scale.qty } : { product: sp, price: scale.price, qty: scale.price && sp.price ? Math.round((scale.price / sp.price) * 1000) / 1000 : 1 };
  }
  return null;
}

/**
 * Scanner: letters that come faster than a person types, ending the way this device's scanner is set up to (docs §3.2,
 * POS devices → Barcode scanner). Works whether or not an input has focus. A code from the camera arrives here too.
 */
export function useScanner(onScan: (code: string) => void, enabled = true) {
  const setup = useDevice().scanner;
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => (enabled ? listen(cb) : undefined), [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const reader = new ScanReader(setup);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (raw: string, target: EventTarget | null) => {
      if (target instanceof HTMLInputElement && target.value.endsWith(raw)) {
        // the burst landed in a text field: take it back out
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, target.value.slice(0, -raw.length));
        target.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (setup.beep) beep();
      cb.current(bareCode(raw, setup));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      clearTimeout(timer);
      const raw = reader.key({ key: e.key, at: performance.now(), repeat: e.repeat });
      if (raw) {
        e.preventDefault();
        e.stopPropagation();
        done(raw, e.target);
      } else if (setup.endKey === "none") {
        timer = setTimeout(() => { const code = reader.idle(); if (code) done(code, e.target); }, setup.gapMs + 60);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => { clearTimeout(timer); window.removeEventListener("keydown", onKey, true); };
  }, [enabled, setup]);
}

/** Simulate a scanner in the demo: types the code as a fast burst followed by Enter. */
export function simulateScan(code: string) {
  const target = (document.activeElement as HTMLElement) ?? document.body;
  for (const ch of code) target.dispatchEvent(new KeyboardEvent("keydown", { key: ch, bubbles: true }));
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

// ── product picker ──────────────────────────────────────────────────────────────
/** Search-or-scan dialog that returns a product. Used by purchases, transfers, adjustments, bundles and labels. */
export function ProductPicker({ open, onClose, onPick, filter, branchId, title, showStock = true }: {
  open: boolean; onClose: () => void; onPick: (p: Product) => void; filter?: (p: Product) => boolean; branchId?: string; title?: string; showStock?: boolean;
}) {
  const { tr, bn, money, num } = useLocale();
  const db = useShop(d => d);
  const [q, setQ] = useState("");
  useEffect(() => { if (open) setQ(""); }, [open]);
  const list = useMemo(() => {
    const s = toAsciiDigits(q).toLowerCase().trim();
    return db.products
      .filter(p => !p.archivedAt && p.kind !== "variant_parent" && (!filter || filter(p)))
      .filter(p => !s || `${productName(db, p)} ${p.nameBn ?? ""} ${p.sku} ${p.barcode ?? ""} ${p.medicine?.generic ?? ""} ${p.medicine?.manufacturer ?? ""}`.toLowerCase().includes(s))
      .slice(0, 60);
  }, [db, q, filter]);
  const now = mockNow();
  return (
    <Dialog open={open} onClose={onClose} title={title ?? tr("Add product", "পণ্য যোগ করুন")} size="md">
      <div className="space-y-3">
        <label className="flex h-11 items-center gap-2 rounded-xl border border-neutral-200 px-3 focus-within:border-black">
          <Icon name="search" size={16} className="text-neutral-400" />
          <input data-autofocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Name, SKU or scan a barcode", "নাম, SKU বা বারকোড")}
            onKeyDown={e => { if (e.key === "Enter") { const hit = lookupCode(db, q); const p = hit?.product ?? (list.length === 1 ? list[0] : null); if (p && (!filter || filter(p))) { onPick(p); onClose(); } } }}
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
          <ScanButton small onCode={code => { const p = lookupCode(db, code)?.product; if (p && (!filter || filter(p))) { onPick(p); onClose(); } else setQ(code); }} />
        </label>
        <ul className="max-h-[52dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
          {list.length === 0 && <li className="p-6 text-center text-[13px] text-neutral-500">{tr("No matching products", "কোনো পণ্য নেই")}</li>}
          {list.map(p => (
            <li key={p.id}>
              <button onClick={() => { onPick(p); onClose(); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50">
                <ProductThumb src={p.img} name={p.nameEn} size={36} className="rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span>
                  <span className="block truncate text-[12px] text-neutral-500">{p.sku}{p.tracking !== "none" ? ` · ${p.tracking === "serial" ? "IMEI/serial" : tr("batch", "ব্যাচ")}` : ""}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[13px] font-semibold">{money(p.price)}</span>
                  {showStock && branchId && p.trackStock && p.kind !== "service" && <span className="block text-[11.5px] text-neutral-500">{num(sellable(db, p, branchId, now))} {tr("in stock", "স্টকে")}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

// ── quantity input ──────────────────────────────────────────────────────────────
export function QtyInput({ value, onChange, decimals = 0, min = 0, max, label = "Quantity", size = "md" }: { value: number; onChange: (n: number) => void; decimals?: number; min?: number; max?: number; label?: string; size?: "sm" | "md" }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const clamp = (n: number) => Math.max(min, max !== undefined ? Math.min(max, n) : n);
  const step = (d: number) => onChange(clamp(Math.round((value + d) * 1000) / 1000));
  const h = size === "sm" ? "h-8" : "h-10";
  return (
    <span className={`inline-flex ${h} items-center rounded-xl border border-neutral-200 bg-white`}>
      <button type="button" aria-label={`Less ${label}`} onClick={() => step(-1)} className={`flex ${h} w-8 items-center justify-center text-neutral-600 hover:text-black`}><Icon name="minus" size={14} /></button>
      <input aria-label={label} inputMode={decimals ? "decimal" : "numeric"} value={text}
        onChange={e => { const v = toAsciiDigits(e.target.value).replace(decimals ? /[^0-9.]/g : /\D/g, ""); setText(v); const n = Number(v); if (v !== "" && !Number.isNaN(n)) onChange(clamp(n)); }}
        onBlur={() => setText(String(value))}
        className="w-14 bg-transparent text-center text-[14px] font-semibold tabular-nums outline-none" />
      <button type="button" aria-label={`More ${label}`} onClick={() => step(1)} className={`flex ${h} w-8 items-center justify-center text-neutral-600 hover:text-black`}><Icon name="plus" size={14} /></button>
    </span>
  );
}

// ── printing ────────────────────────────────────────────────────────────────────
export { PrintHost, printNode } from "./print";
