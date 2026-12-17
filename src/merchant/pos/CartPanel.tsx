// Dark checkout panel: customer bar, cart lines, totals and the Pay button (docs/phase-C §3.2).
import { useLocale } from "../../i18n";
import type { ShopDb } from "../../data/shop/types";
import Avatar, { ProductThumb } from "../../ui/Avatar";
import Icon from "../../ui/Icon";
import { productName, unitName } from "../kit";
import { lineCount, packsOf, stepPieces } from "./cartLines";
import type { PosCart } from "./usePosCart";
import { PromoLines } from "./PosExtras";

export type LineEdit = "qty" | "price" | "discount" | "serials";

export default function CartPanel({ cart, db, header, readOnly, canHold, holdNote, onCustomer, onDiscount, onEdit, onHold, onPay, onClear, stockOf, onCoupon, onCollect, showPoints, levelNotes = [] }: {
  cart: PosCart; db: ShopDb; header: React.ReactNode; readOnly: boolean; canHold: boolean; holdNote: string;
  onCustomer: () => void; onDiscount: () => void; onEdit: (key: string, what: LineEdit) => void; onHold: () => void; onPay: () => void; onClear: () => void;
  stockOf: (productId: string) => number;
  /** phase D: coupon entry (promo.coupons), collect a due into the drawer (khata), show loyalty points */
  onCoupon?: () => void; onCollect?: () => void; showPoints?: boolean;
  /** what the customer's dealer level still asks for */ levelNotes?: string[];
}) {
  const { tr, bn, money, num } = useLocale();
  const c = cart.customer;
  const pl = c?.priceListId ? db.priceLists.find(l => l.id === c.priceListId) : undefined;
  const t = cart.priced;
  const floorKeys = new Set(cart.floorLines.map(l => l.key));
  const kbd = (k: string) => <kbd className="ml-1.5 hidden rounded bg-white/10 px-1 font-mono text-[10px] font-medium text-neutral-300 lg:inline">{k}</kbd>;

  return (
    <div className="flex min-h-0 w-full flex-col text-white">
      <div className="shrink-0 border-b border-white/10 px-4 py-3.5">{header}</div>

      {/* customer */}
      <div className="shrink-0 px-4 pt-3.5">
        <button onClick={onCustomer} disabled={readOnly} className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.06] p-2.5 text-left ring-1 ring-white/10 transition-colors hover:bg-white/[0.1] disabled:opacity-60">
          {c ? <Avatar src={c.avatar} name={c.nameEn} size={40} /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-neutral-300"><Icon name="user" size={18} /></span>}
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[12px] text-neutral-400">{tr("Customer", "গ্রাহক")}{kbd("F2")}</span>
            <span className="block truncate text-[14px] font-semibold">{c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in customer", "সাধারণ গ্রাহক")}</span>
            {(c?.due ?? 0) > 0 && <span className="block text-[12px] font-medium text-amber-300">{tr("Due {amount}", "বাকি {amount}", { amount: money(c!.due) })}</span>}
            {pl && <span className="block text-[12px] font-medium text-brand">{bn ? pl.nameBn : pl.name} {tr("prices", "দাম")}</span>}
            {showPoints && c && c.loyaltyPoints > 0 && <span className="block text-[12px] font-medium text-neutral-300">{tr("{n} points", "{n} পয়েন্ট", { n: num(c.loyaltyPoints) })}</span>}
          </span>
          {c ? (
            <span role="button" tabIndex={0} onClick={e => { e.stopPropagation(); cart.setCustomer(null); }} onKeyDown={e => { if (e.key === "Enter") { e.stopPropagation(); cart.setCustomer(null); } }} aria-label={tr("Remove customer", "গ্রাহক সরান")} className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"><Icon name="x" size={15} /></span>
          ) : (
            <span className="rounded-lg bg-white/10 px-2.5 py-1 text-[12.5px] font-semibold text-brand">{tr("Choose", "বাছুন")}</span>
          )}
        </button>
        {c && c.due > 0 && onCollect && !readOnly && (
          <button onClick={onCollect} className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400/15 text-[12.5px] font-semibold text-amber-200 hover:bg-amber-400/25">
            <Icon name="banknote" size={14} />{tr("Collect due ({amount})", "বাকি আদায় ({amount})", { amount: money(c.due) })}
          </button>
        )}
      </div>

      {/* lines */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {cart.lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.06] text-neutral-400"><Icon name="shoppingCart" size={22} /></span>
            <div className="mt-3 text-[15px] font-semibold">{tr("The cart is empty", "কার্ট খালি")}</div>
            <div className="mt-1 max-w-[240px] text-[13px] text-neutral-400">{tr("Scan a barcode or tap a product to add it.", "বারকোড স্ক্যান করুন বা পণ্যে ট্যাপ করুন।")}</div>
          </div>
        ) : (
          <ul className="space-y-2">
            {cart.lines.map((l, i) => {
              const p = db.products.find(x => x.id === l.productId);
              const r = t.lines[i];
              const sel = cart.selected === l.key;
              const serial = p?.tracking === "serial";
              const decimals = db.units.find(u => u.id === (l.pack?.unitId ?? p?.unitId))?.decimals === 3;
              const packs = packsOf(p), count = lineCount(l);
              const max = stockOf(l.productId);
              const list = l.priceListId ? db.priceLists.find(x => x.id === l.priceListId) : undefined;
              const sns = (l.serialIds ?? []).map(id => db.serials.find(s => s.id === id)?.serial).filter(Boolean);
              return (
                <li key={l.key} onClick={() => cart.setSelected(l.key)} aria-selected={sel}
                  className={`flex gap-3 rounded-2xl p-2.5 transition-colors ${sel ? "bg-white/[0.1] ring-1 ring-brand/60" : "bg-white/[0.04]"}`}>
                  <ProductThumb src={p?.img} name={p?.nameEn ?? "?"} size={52} className="rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1 text-[13.5px] font-medium leading-snug">{productName(db, p, bn)}</div>
                      {!readOnly && <button onClick={e => { e.stopPropagation(); cart.remove(l.key); }} aria-label={tr("Remove", "সরান")} className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-red-500/15 hover:text-red-400"><Icon name="trash" size={14} /></button>}
                    </div>
                    <button disabled={readOnly} onClick={e => { e.stopPropagation(); onEdit(l.key, "price"); }} className="text-left text-[12px] text-neutral-400 hover:text-white">
                      {l.pack ? `${money(l.pack.price)}/${(bn && l.pack.nameBn) || l.pack.name}` : money(l.unitPrice)}{decimals && !l.pack ? `/${(bn ? db.units.find(u => u.id === p?.unitId)?.nameBn : db.units.find(u => u.id === p?.unitId)?.name) ?? ""}` : ""}
                      {list && <span className="ml-1.5 font-medium text-brand">· {bn ? list.nameBn : list.name}</span>}
                      {l.priceOverride && <span className="ml-1.5 font-medium text-amber-300">· {tr("edited", "পরিবর্তিত")}</span>}
                    </button>
                    {packs.length > 0 && (
                      <div role="group" aria-label={tr("Unit", "একক")} className="mt-1.5 flex flex-wrap gap-1">
                        {[{ id: null as string | null, name: unitName(db, p!.unitId, bn) }, ...packs.map(k => ({ id: k.unitId as string | null, name: `${unitName(db, k.unitId, bn)} (${num(k.factor)})` }))].map(u => {
                          const on = (l.pack?.unitId ?? null) === u.id;
                          return <button key={u.id ?? ""} disabled={readOnly || on} aria-pressed={on} onClick={e => { e.stopPropagation(); cart.setUnit(l.key, u.id); }} className={`min-h-8 rounded-lg px-2.5 text-[12px] font-semibold ${on ? "bg-brand text-black" : "bg-white/10 text-neutral-200 hover:bg-white/20"}`}>{u.name}</button>;
                        })}
                      </div>
                    )}
                    {l.pack && <div className="mt-1 text-[12px] text-neutral-400">= {num(l.qty, Number.isInteger(l.qty) ? undefined : 3)} {unitName(db, p?.unitId ?? "", bn)}</div>}
                    {r && r.lineDiscount > 0 && <div className="text-[12px] font-medium text-brand">− {money(r.lineDiscount)} {tr("off", "ছাড়")}</div>}
                    {floorKeys.has(l.key) && <div className="text-[12px] font-medium text-amber-300">{tr("Below the minimum price: manager PIN at payment", "সর্বনিম্ন দামের নিচে: পেমেন্টে ম্যানেজার পিন লাগবে")}</div>}
                    {serial && (
                      <button disabled={readOnly} onClick={e => { e.stopPropagation(); onEdit(l.key, "serials"); }} className="mt-1 flex flex-wrap gap-1 text-left">
                        {sns.length ? sns.map(s => <span key={s} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-neutral-200">{s}</span>) : <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">{tr("Pick IMEI", "IMEI বাছুন")}</span>}
                      </button>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {serial ? <span className="text-[12.5px] text-neutral-400">× {num(l.qty)}</span> : (
                        <div className="flex h-8 items-center rounded-full bg-white/10">
                          <button disabled={readOnly} onClick={e => { e.stopPropagation(); if (count <= 1) cart.remove(l.key); else cart.setQty(l.key, count - 1); }} aria-label={tr("Less", "কমান")} className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-200 hover:bg-white/10"><Icon name="minus" size={14} /></button>
                          <button disabled={readOnly} onClick={e => { e.stopPropagation(); onEdit(l.key, "qty"); }} className="min-w-8 px-1 text-center text-[13.5px] font-semibold tabular-nums">{decimals ? num(count, 3) : num(count)}</button>
                          <button disabled={readOnly || l.qty + stepPieces(l) > max} onClick={e => { e.stopPropagation(); cart.setQty(l.key, count + 1); }} aria-label={tr("More", "বাড়ান")} className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black hover:bg-brand disabled:opacity-30"><Icon name="plus" size={14} stroke={2.2} /></button>
                        </div>
                      )}
                      <button disabled={readOnly} onClick={e => { e.stopPropagation(); onEdit(l.key, "discount"); }} className="ml-auto rounded-lg px-1.5 py-1 text-[11.5px] font-semibold text-neutral-400 hover:bg-white/10 hover:text-white">{tr("Discount", "ছাড়")}</button>
                      <span className="text-[14.5px] font-semibold tabular-nums">{money(r?.total ?? 0)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {levelNotes.length > 0 && (
        <div role="status" className="max-h-28 shrink-0 space-y-1 overflow-y-auto border-t border-white/10 bg-amber-400/10 px-4 py-2.5 text-[12.5px] font-medium text-amber-200">
          {levelNotes.map(x => <p key={x}>{x}</p>)}
          <p className="text-amber-200/80">{tr("A manager's PIN can allow it at payment.", "পেমেন্টে ম্যানেজারের পিন দিয়ে অনুমতি দেওয়া যাবে।")}</p>
        </div>
      )}

      {/* totals */}
      <div className="shrink-0 border-t border-white/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <dl className="space-y-1 text-[13px]">
          <Row label={tr("Subtotal", "সাবটোটাল")} value={money(t.subtotal)} />
          <div className="flex items-center justify-between">
            <dt><button disabled={readOnly || !cart.lines.length} onClick={onDiscount} className="font-medium text-neutral-400 underline decoration-white/20 underline-offset-4 hover:text-white disabled:no-underline">{tr("Discount", "ছাড়")}{cart.cartDiscount.value > 0 && cart.cartDiscount.kind === "pct" ? ` (${num(cart.cartDiscount.value)}%)` : ""}</button>{kbd("F3")}</dt>
            <dd className={t.discountTotal ? "font-medium text-brand" : "text-neutral-500"}>{t.discountTotal ? `− ${money(t.discountTotal)}` : money(0)}</dd>
          </div>
          <PromoLines promos={t.promos} />
          {onCoupon && (
            <div className="flex items-center justify-between">
              <dt><button disabled={readOnly || !cart.lines.length} onClick={onCoupon} className="font-medium text-neutral-400 underline decoration-white/20 underline-offset-4 hover:text-white disabled:no-underline">{tr("Coupon", "কুপন")}</button></dt>
              <dd className={`font-mono text-[12px] ${t.coupon ? (t.coupon.valid ? "text-brand" : "text-red-400 line-through") : "text-neutral-500"}`}>{cart.coupon || "—"}</dd>
            </div>
          )}
          {t.sdTotal > 0 && <Row label={tr("Supplementary duty", "সম্পূরক শুল্ক")} value={money(t.sdTotal)} />}
          {t.vatTotal > 0 && <Row label={tr("VAT (included)", "ভ্যাট (অন্তর্ভুক্ত)")} value={money(t.vatTotal)} muted />}
          {t.rounding !== 0 && <Row label={tr("Rounding", "রাউন্ডিং")} value={`${t.rounding > 0 ? "+" : "−"} ${money(Math.abs(t.rounding))}`} muted />}
        </dl>
        <div className="mt-2.5 flex items-end justify-between">
          <span className="text-[13px] font-medium text-neutral-400">{tr("Total", "মোট")} · {tr(cart.lines.length === 1 ? "{n} item" : "{n} items", "{n}টি পণ্য", { n: num(cart.lines.length) })}</span>
          <span className="text-[26px] font-bold leading-none tracking-tight tabular-nums">{money(t.total)}</span>
        </div>
        <div className="mt-3 grid grid-cols-[auto_auto_1fr] gap-2">
          <button onClick={onClear} disabled={readOnly || !cart.lines.length} aria-label={tr("Clear cart", "কার্ট খালি করুন")} title={tr("Clear cart", "কার্ট খালি করুন")} className="flex h-13 w-13 items-center justify-center rounded-2xl bg-white/[0.08] text-neutral-300 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30"><Icon name="trash" size={18} /></button>
          <button onClick={onHold} disabled={readOnly || !canHold || !cart.lines.length} title={canHold ? tr("Hold (F4)", "হোল্ড (F4)") : holdNote} className="flex h-13 items-center gap-1.5 rounded-2xl bg-white/[0.08] px-4 text-[13.5px] font-semibold hover:bg-white/[0.14] disabled:opacity-30">
            <Icon name="pause" size={16} /> {tr("Hold", "হোল্ড")}
          </button>
          <button onClick={onPay} disabled={readOnly || !cart.lines.length} className="flex h-13 items-center justify-center gap-2 rounded-2xl bg-brand px-4 text-[16px] font-bold text-black shadow-[0_8px_24px_rgba(0,212,240,0.25)] hover:bg-[#5ee5f8] disabled:bg-white/10 disabled:text-neutral-500 disabled:shadow-none">
            {tr("Pay", "পেমেন্ট")} {money(t.total)}<kbd className="hidden rounded bg-black/10 px-1 font-mono text-[10px] lg:inline">F8</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-neutral-400">{label}</dt>
      <dd className={muted ? "text-neutral-400" : "font-medium"}>{value}</dd>
    </div>
  );
}
