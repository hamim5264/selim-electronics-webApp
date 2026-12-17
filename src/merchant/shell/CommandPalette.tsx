// ⌘K / Ctrl+K command palette: jump to any page, product or customer. Replaces the legacy GlobalSearch.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Avatar, { ProductThumb } from "../../ui/Avatar";
import { useShop } from "../../data/shop/store";
import { sellable } from "../../data/shop/stock";
import { mockNow } from "../../data/mock/store";
import { useSerialSearch } from "../inventory/useSerialSearch";
import { MERCHANT_NAV, type NavItem } from "./nav";

type Entry = { key: string; group: "actions" | "pages" | "products" | "customers" | "sales" | "orders" | "serials"; hay?: string; label: string; sub?: string; icon?: string; img?: string; avatar?: string | null; locked?: boolean; run: () => void };

/** Opens on ⌘K, Ctrl+K or "/" (when not typing in a field). */
export function useCommandHotkey(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.closest("input, textarea, select, [contenteditable]") !== null);
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); open(); }
      else if (e.key === "/" && !typing) { e.preventDefault(); open(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export default function CommandPalette({ open, onClose, onNavigate, isLocked, isHidden }: { open: boolean; onClose: () => void; onNavigate: (id: string) => void; isLocked: (item: NavItem) => boolean; isHidden?: (item: NavItem) => boolean }) {
  const { t, settings, money, num } = useLocale();
  const bn = settings.lang === "bn";
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setIndex(0);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setTimeout(() => inputRef.current?.focus(), 20);
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const go = (id: string) => { onNavigate(id); onClose(); };
  const db = useShop(d => d);

  const entries = useMemo<Entry[]>(() => {
    const actions: Entry[] = [
      { key: "a-sale", group: "actions", label: t("shell.newSale"), icon: "pos", run: () => go("pos") },
      { key: "a-product", group: "actions", label: t("cmd.addProduct"), icon: "plus", run: () => go("products/new") },
      { key: "a-customer", group: "actions", label: t("cmd.addCustomer"), icon: "userPlus", run: () => go("customers") },
    ];
    const pages: Entry[] = MERCHANT_NAV.flatMap(g => g.items.filter(i => !isHidden?.(i)).map(i => ({ key: `n-${i.id}`, group: "pages" as const, label: t(i.label), sub: t(g.label), icon: i.icon, locked: isLocked(i), run: () => go(i.id) })));
    const now = mockNow();
    const branch = db.branchIds[0];
    const products: Entry[] = db.products.filter(p => !p.archivedAt && !p.parentId).map(p => {
      const stock = p.kind === "variant_parent" ? db.products.filter(c => c.parentId === p.id && !c.archivedAt).reduce((a, c) => a + sellable(db, c, branch, now), 0) : sellable(db, p, branch, now);
      const kids = p.kind === "variant_parent" ? db.products.filter(c => c.parentId === p.id).map(c => `${c.sku} ${c.barcode ?? ""}`).join(" ") : "";
      return {
        key: `p-${p.id}`, group: "products" as const, label: bn && p.nameBn ? p.nameBn : p.nameEn,
        sub: `${p.sku} · ${money(p.price)} · ${stock === Infinity ? t("pos.inStock", { n: "∞" }) : stock <= 0 ? t("pos.out") : t("pos.inStock", { n: num(stock) })}`,
        hay: `${p.nameEn} ${p.nameBn ?? ""} ${p.barcode ?? ""} ${kids}`, img: p.img, run: () => go(`products/${p.id}`),
      };
    });
    const customers: Entry[] = db.customers.map(c => ({
      key: `c-${c.id}`, group: "customers" as const, label: bn && c.nameBn ? c.nameBn : c.nameEn,
      sub: `${c.phone.replace("+880", "0")}${c.due ? ` · ${t("pos.due", { amount: money(c.due) })}` : ""}`,
      hay: `${c.nameEn} ${c.nameBn ?? ""} ${c.phone.replace("+880", "0")}`, avatar: c.avatar, run: () => go(`customers/${c.id}`),
    }));
    const sales: Entry[] = db.sales.slice(0, 400).map(x => ({ key: `s-${x.id}`, group: "sales" as const, label: x.invoiceNo, sub: money(x.total), icon: "receipt", run: () => go(`sales/${x.id}`) }));
    const orders: Entry[] = db.orders.slice(0, 400).map(o => ({ key: `o-${o.id}`, group: "orders" as const, label: o.orderNo, sub: `${o.shipTo.name} · ${money(o.total)}`, hay: `${o.shipTo.phone.replace("+880", "0")} ${o.shipTo.phone}`, icon: "orders", run: () => go(`orders/${o.id}`) }));
    // search only what the member's role lets them open
    const off = (id: string) => !!isHidden?.({ id } as NavItem);
    return [...actions.filter(a => !off(a.key === "a-sale" ? "pos" : a.key === "a-product" ? "products" : "customers")), ...pages,
      ...(off("products") ? [] : products), ...(off("customers") ? [] : customers), ...(off("sales") ? [] : sales), ...(off("orders") ? [] : orders)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bn, t, money, num, isLocked, isHidden, db]);

  const serials = useSerialSearch(q, open);
  const found = useMemo(() => {
    const s = norm(q);
    if (!s) return entries.filter(e => e.group === "actions" || (e.group === "pages" && ["n-dashboard", "n-pos", "n-products", "n-customers", "n-khata", "n-reports"].includes(e.key)) || e.key === `p-${entries.find(x => x.group === "products")?.key.slice(2)}`);
    const words = s.split(" ");
    return entries.filter(e => {
      if ((e.group === "sales" || e.group === "orders") && s.length < 4) return false;
      const hay = norm(`${e.label} ${e.sub ?? ""} ${e.hay ?? ""}`);
      return words.every(w => hay.includes(w));
    }).slice(0, 30);
  }, [entries, q]);
  const results: Entry[] = [...found, ...serials.map(x => ({ key: `i-${x.id}`, group: "serials" as const, label: x.serial, sub: x.productName, icon: "barcode", run: () => go(`inventory/serials/${x.id}`) }))];

  useEffect(() => setIndex(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const groups: { id: Entry["group"]; label: string }[] = [
    { id: "actions", label: t("cmd.actions") },
    { id: "pages", label: t("cmd.pages") },
    { id: "products", label: t("cmd.products") },
    { id: "customers", label: t("cmd.customers") },
    { id: "sales", label: bn ? "বিক্রি" : "Invoices" },
    { id: "orders", label: bn ? "অর্ডার" : "Orders" },
    { id: "serials", label: bn ? "সিরিয়াল / IMEI" : "Serials / IMEI" },
  ];

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIndex(i => Math.min(results.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); results[index]?.run(); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  let running = -1;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[8vh] sm:pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="ui-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={t("shell.searchShort")} className="ui-pop relative flex max-h-[76vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-neutral-200 px-4">
          <Icon name="search" size={18} className="text-neutral-500" />
          <input
            ref={inputRef}
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={t("cmd.placeholder")}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-black outline-none placeholder:text-neutral-500"
            aria-label={t("cmd.placeholder")}
          />
          <button onClick={onClose} className="rounded-md border border-neutral-200 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 hover:border-black hover:text-black">Esc</button>
        </div>
        <div ref={listRef} className="flex-1 overflow-y-auto p-2">
          {results.length === 0 && <div className="px-3 py-10 text-center text-[13.5px] text-neutral-600">{t("cmd.empty", { q })}</div>}
          {groups.map(g => {
            const items = results.filter(r => r.group === g.id);
            if (!items.length) return null;
            return (
              <div key={g.id} className="pb-1">
                <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{g.label}</div>
                {items.map(r => {
                  running += 1;
                  const idx = running;
                  const active = idx === index;
                  return (
                    <button
                      key={r.key}
                      data-idx={idx}
                      onMouseMove={() => setIndex(idx)}
                      onClick={r.run}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${active ? "bg-neutral-100" : ""}`}
                    >
                      {r.img ? <ProductThumb src={r.img} name={r.label} size={36} className="rounded-lg" />
                        : r.avatar ? <Avatar src={r.avatar} name={r.label} size={36} />
                        : <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${r.group === "actions" ? "bg-black text-brand" : "bg-neutral-100 text-neutral-700"}`}><Icon name={r.icon ?? "info"} size={17} /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-black">{r.label}</span>
                        {r.sub && <span className="block truncate text-[12.5px] text-neutral-600">{r.sub}</span>}
                      </span>
                      {r.locked && <Icon name="lock" size={14} className="text-neutral-400" />}
                      {active && <Icon name="arrowRight" size={15} className="text-neutral-500" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="hidden shrink-0 items-center gap-4 border-t border-neutral-200 bg-neutral-50 px-4 py-2 text-[11.5px] text-neutral-600 sm:flex">
          <span><kbd className="rounded border border-neutral-300 bg-white px-1 font-mono">↑</kbd> <kbd className="rounded border border-neutral-300 bg-white px-1 font-mono">↓</kbd> {t("cmd.move")}</span>
          <span><kbd className="rounded border border-neutral-300 bg-white px-1 font-mono">↵</kbd> {t("cmd.open")}</span>
          <span className="ml-auto"><kbd className="rounded border border-neutral-300 bg-white px-1 font-mono">⌘K</kbd></span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
