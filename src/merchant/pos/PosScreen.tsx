// POS (docs/phase-C §3.2, §5.2): product grid + dark cart panel, scanner, shortcuts, split tender,
// hold/resume, manager PIN, returns (F9) and the receipt preview. Writes go through tillActions.ts: in connected
// mode to the server, or into the outbox when there is no connection.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import type { FeatureKey } from "../../entitlements/catalogue";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { errorText } from "../../data/shop/actions";
import { ApiError } from "../../api/client";
import { resumeCheck, ShopError } from "../../data/shop/core";
import { refreshAfter, shopConnected } from "../../data/shop/connected";
import type { Approved } from "../../data/shop/outbox";
import { takeForTill } from "../../data/shop/quoteTill";
import { holdSale, takeHeld, useHeld } from "../../data/shop/held";
import { useTillActions } from "../../data/shop/tillActions";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { currentSession } from "../../data/shop/money";
import { sellable } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { HeldSale, Permission, Product, Sale, SalePayment } from "../../data/shop/types";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import KistiStart from "../kisti/KistiStart";
import { useKistiFor } from "../service/SaleActions";
import { PinDialog, branchLabel, lookupCode, productName, unitName, simulateScan, useMerchantNav, useScanner, useWritable } from "../kit";
import ReturnFlow from "../sales/ReturnFlow";
import { ReceiptView, sellerName, usePrintReceipt } from "../sales/Receipt";
import { savedRegister, saveRegister, useDevice } from "../../hardware/device";
import { useCashDrawer, useReceiptPrinter } from "../print";
import ScanButton from "../devices/ScanButton";
import { LockTillButton } from "../shell/TillControls";
import CartPanel, { type LineEdit } from "./CartPanel";
import PaymentSheet from "./PaymentSheet";
import { CustomerPicker, DiscountDialog, HeldSales, HoldDialog, Keypad, SerialPicker, VariantPicker } from "./Pickers";
import { lineCount, packsOf, problemKey, stepPieces } from "./cartLines";
import { linesShown, payShown } from "./display/shown";
import { useDisplay } from "./display/useDisplay";
import { useLevelText } from "./levelText";
import { SameGeneric } from "./SameGeneric";
import { usePosCart } from "./usePosCart";
import { CouponDialog, SessionBanner } from "./PosExtras";
import { useSaleFeatures, useSmsLimit } from "../money/shared";
import { OpenSessionDialog } from "../cash/SessionDialogs";
import EntrySheet from "../customers/EntrySheet";

/** what the cart looked like when it was approved: a bigger discount asks again */
type Approval = Approved & { pct: number; floors: string[]; /** what didn't fit the dealer level */ levels: string[] };
type Modal = null | "hold" | "customer" | "discount" | "held" | "pay" | "pin" | "return" | "cart" | "coupon" | "open" | "collect";

export default function PosScreen() {
  const { tr, bn, money, num, date } = useLocale();
  const { tenant, can, plansWith } = useEntitlement();
  const { member: actor, role: actorRole } = useActor();
  const canDo = useCan();
  /** "Returns are on the Starter plan": names the cheapest plan that has the feature */
  const upsell = (f: FeatureKey, en: string, bnText: string) => {
    const pl = plansWith(f)[0];
    return tr(`${en} {plan} plan`, `${bnText} {plan} প্ল্যানে`, { plan: pl ? (bn ? pl.nameBn : pl.nameEn) : "" });
  };
  const { activeBranch, go } = useMerchantNav();
  const writable = useWritable();
  const toast = useToast();
  const actions = useTillActions();
  const { send } = useMoneyActions();
  const printReceipt = usePrintReceipt();
  const autoPrint = useDevice().autoPrint, printer = useReceiptPrinter(), cashDrawer = useCashDrawer();
  const db = useShop(d => d);
  const branchId = activeBranch.id;
  const listsOn = can("catalog.price_lists");
  const features = useSaleFeatures();
  const smsLimit = useSmsLimit();
  const cart = usePosCart(db, listsOn, branchId, features, can("pack.wholesale"));
  // a quotation handed over by its page
  useEffect(() => { const q = takeForTill(); if (q) cart.loadQuote(q); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const levelText = useLevelText();
  const now = mockNow();

  // register
  const registers = tenant.registers.filter(r => r.branchId === branchId);
  const [registerId, setRegisterId] = useState(() => savedRegister(tenant.id, branchId) ?? registers[0]?.id ?? `${branchId}-r1`);
  useEffect(() => {
    const saved = savedRegister(tenant.id, branchId);
    setRegisterId(saved && registers.some(r => r.id === saved) ? saved : registers[0]?.id ?? `${branchId}-r1`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, registers.map(r => r.id).join()]);
  const register = registers.find(r => r.id === registerId);
  // phase D: with register sessions on, a sale needs this register's session open (counted float)
  const session = currentSession(db, registerId);
  const needSession = !!features.requireSession && !session;

  // catalogue
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const searchRef = useRef<HTMLInputElement>(null);
  const stockCache = useMemo(() => new Map<string, number>(), [db, branchId]); // eslint-disable-line react-hooks/exhaustive-deps
  const stockOf = useCallback((p: Product): number => {
    if (stockCache.has(p.id)) return stockCache.get(p.id)!;
    const v = p.kind === "variant_parent" ? db.products.filter(c => c.parentId === p.id && !c.archivedAt).reduce((s, c) => s + sellable(db, c, branchId, now), 0) : sellable(db, p, branchId, now);
    stockCache.set(p.id, v);
    return v;
  }, [db, branchId, stockCache]); // eslint-disable-line react-hooks/exhaustive-deps
  const stockById = (id: string) => { const p = db.products.find(x => x.id === id); return p ? stockOf(p) : 0; };
  const inCartQty = (id: string) => cart.lines.filter(l => l.productId === id).reduce((s, l) => s + l.qty, 0);

  const cats = useMemo(() => db.categories.filter(c => !c.archivedAt).sort((a, b) => a.sort - b.sort), [db.categories]);
  const top = useMemo(() => db.products.filter(p => !p.archivedAt && !p.parentId), [db.products]);
  const shown = useMemo(() => {
    const s = toAsciiDigits(q).trim().toLowerCase();
    return top.filter(p => (cat === "all" || p.categoryId === cat) && (!s || `${p.nameEn} ${p.nameBn ?? ""} ${p.sku} ${p.barcode ?? ""} ${p.medicine?.generic ?? ""} ${p.medicine?.manufacturer ?? ""}`.toLowerCase().includes(s)
      || (p.kind === "variant_parent" && db.products.some(c => c.parentId === p.id && (c.barcode === s || c.sku.toLowerCase() === s)))));
  }, [top, q, cat, db.products]);

  // dialogs
  const [modal, setModal] = useState<Modal>(null);
  const [variantOf, setVariantOf] = useState<Product | null>(null);
  const [serialFor, setSerialFor] = useState<{ product: Product; lineKey?: string } | null>(null);
  const [keypad, setKeypad] = useState<{ key: string; what: "qty" | "price" } | null>(null);
  const [lineDisc, setLineDisc] = useState<string | null>(null);
  const [miss, setMiss] = useState<string | null>(null);
  const [done, setDone] = useState<Sale | null>(null);
  /** out of stock: the same medicine from others */
  const [sameAs, setSameAs] = useState<Product | null>(null);
  /** what is being chosen in the payment sheet */
  const [payNow, setPayingNow] = useState<{ payments: SalePayment[]; change: number } | null>(null);
  const [kisti, setKisti] = useState<string | null>(null), kistiFor = useKistiFor();
  const [busy, setBusy] = useState(false);
  const [texting, setTexting] = useState(false);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  /** the server asked for this one, although the cart looked fine here */
  const [asked, setAsked] = useState<Permission | null>(null);
  /** why the last PIN was asked for when the server side (credit limit) asked, not the cart */
  const [pinNote, setPinNote] = useState<string | null>(null);
  const anyOpen = modal !== null && modal !== "cart" || !!variantOf || !!serialFor || !!keypad || !!lineDisc || !!done || !!sameAs || !!kisti;

  // manager approval stays valid while the discount doesn't grow and no new below-floor line appears
  // the acting member's role sets their discount cap; roles with the special permissions approve themselves
  const cap = canDo("sales.discount.above_limit") ? 100 : (actorRole?.discountLimitPct ?? db.settings.cashierDiscountCapPct);
  const valid = approvals.filter(a => cart.discountPct <= a.pct + 1e-9 && cart.floorLines.every(l => a.floors.includes(l.key)) && cart.levelIssues.every(x => a.levels.includes(problemKey(x))));
  // on the server each approval is for one permission; in the demo one PIN covers the cart
  const given = (p: Permission) => canDo(p) || valid.some(a => a.permission === p || !shopConnected);
  const belowRules = cart.floorLines.length > 0 || cart.levelIssues.length > 0;
  // quoted prices were approved when the quotation was written
  const missing: Permission | null = cart.quote ? null : belowRules && !given("sales.price.below_min") ? "sales.price.below_min" : cart.discountPct > cap + 1e-9 && !given("sales.discount.above_limit") ? "sales.discount.above_limit" : null;
  const approvedBy = valid[0]?.by ?? (belowRules && !missing ? actor.name : null);
  const needsPin = !!missing;
  const pinPermission = asked ?? (pinNote ? "sales.discount.above_limit" : missing ?? "sales.discount.above_limit");
  const pinReason = pinNote ?? (pinPermission === "sales.price.below_min"
    ? [...(cart.floorLines.length ? [tr("{n} item(s) are below the minimum price.", "{n}টি পণ্য সর্বনিম্ন দামের নিচে।", { n: num(cart.floorLines.length) })] : []), ...cart.levelIssues.map(levelText)].join(" ")
    : tr("Discount of {pct}% is over the cashier limit of {cap}%.", "{pct}% ছাড় ক্যাশিয়ারের সীমা {cap}% এর বেশি।", { pct: cart.discountPct.toFixed(1), cap }));

  // ── adding items ──
  const addProduct = (p: Product, qty = 1, serialIds?: string[], unitId?: string) => {
    if (!writable) return;
    if (p.kind === "variant_parent") { setVariantOf(p); return; }
    if (p.tracking === "serial" && !serialIds) { setSerialFor({ product: p }); return; }
    const left = stockOf(p) - inCartQty(p.id);
    const pieces = qty * (packsOf(p).find(x => x.unitId === unitId)?.factor ?? 1);
    if (left < pieces - 1e-9 && !db.settings.allowNegativeStock) {
      if (left <= 0 && p.medicine?.generic) { setSameAs(p); return; }
      toast(left <= 0 ? tr("{name} is out of stock", "{name} স্টকে নেই", { name: productName(db, p, bn) }) : tr("Only {n} left", "মাত্র {n}টি আছে", { n: num(left) }), "error");
      return;
    }
    cart.add(p, qty, serialIds, unitId);
    setMiss(null);
  };
  const onCode = (code: string) => {
    if (!writable) return;
    const hit = lookupCode(db, code);
    if (!hit) { setMiss(toAsciiDigits(code).trim()); toast(tr("No product with code {c}", "{c} কোডের পণ্য নেই", { c: code }), "error"); return; }
    if (hit.serial) {
      if (hit.serial.status !== "in_stock" || hit.serial.branchId !== branchId) { toast(tr("IMEI {s} is not in stock here", "IMEI {s} এই শাখায় নেই", { s: hit.serial.serial }), "error"); return; }
      if (cart.lines.some(l => l.serialIds?.includes(hit.serial!.id))) { toast(tr("IMEI {s} is already in the cart", "IMEI {s} কার্টে আছে", { s: hit.serial.serial }), "error"); return; }
      addProduct(hit.product, 1, [hit.serial.id]);
      toast(`${hit.product.nameEn} · ${hit.serial.serial}`);
      return;
    }
    if (hit.qty !== undefined && hit.product.barcode !== toAsciiDigits(code).trim()) {
      if (!can("pos.scale_barcode")) { toast(upsell("pos.scale_barcode", "Scale barcodes are on the", "স্কেল বারকোড"), "error"); return; }
      addProduct(hit.product, hit.qty);
      return;
    }
    addProduct(hit.product, 1, undefined, hit.unitId);
    setQ("");
  };
  useScanner(code => { onCode(code); setQ(""); }, !anyOpen && writable);

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = q.trim();
      if (!code) return;
      if (lookupCode(db, code)) { onCode(code); setQ(""); return; }
      if (shown.length === 1) { addProduct(shown[0]); setQ(""); return; }
      if (!shown.length) setMiss(toAsciiDigits(code));
    } else if (e.key === "Escape") { setQ(""); }
  };

  // ── actions ──
  const held = useHeld(tenant, branchId, can("pos.hold_resume"));
  const askHold = () => {
    if (!cart.lines.length || !writable) return;
    if (!can("pos.hold_resume")) { toast(upsell("pos.hold_resume", "Hold & resume is on the", "হোল্ড"), "error"); return; }
    setModal("hold");
  };
  /** False when it couldn't be put aside: the cart stays. */
  const hold = async (note = ""): Promise<boolean> => {
    try {
      const shared = await holdSale(tenant, { id: crypto.randomUUID(), branchId, registerId, customerId: cart.customer?.id ?? null, lines: cart.lines, cartDiscount: cart.cartDiscount, note: note.trim(), total: cart.priced.total });
      cart.clear();
      setApprovals([]);
      toast(shared || !shopConnected ? tr("Sale held", "বিক্রি হোল্ড করা হয়েছে") : tr("Held on this device. Other counters see it when the internet is back.", "এই ডিভাইসে হোল্ড হয়েছে। ইন্টারনেট ফিরলে অন্য কাউন্টার দেখবে।"));
      return true;
    } catch (e) { toast(errorText(e), "error"); return false; }
  };
  const resume = async (from: HeldSale) => {
    if (cart.lines.length && !(await hold())) return;
    let h: HeldSale;
    try { h = await takeHeld(tenant, from, registerId); } catch (e) { toast(errorText(e), "error"); void held.reload().catch(() => undefined); return; }
    const issues = resumeCheck(db, h, branchId, now).filter(x => x.problem);
    const ok = h.lines.filter(l => !issues.some(i => i.line.key === l.key));
    cart.load(ok, h.customerId ?? null, h.cartDiscount);
    setModal(null);
    toast(issues.length ? tr("Resumed. {n} line(s) dropped: no longer in stock", "চালু হয়েছে। {n}টি লাইন বাদ: স্টক নেই", { n: issues.length }) : tr("Sale resumed", "বিক্রি চালু হয়েছে"), issues.length ? "info" : "success");
  };
  const pay = () => {
    if (!cart.lines.length || !writable) return;
    const missing = cart.lines.find(l => db.products.find(p => p.id === l.productId)?.tracking === "serial" && (l.serialIds?.length ?? 0) !== l.qty);
    if (missing) { const p = db.products.find(x => x.id === missing.productId)!; setSerialFor({ product: p, lineKey: missing.key }); toast(tr("Pick the IMEI first", "আগে IMEI বাছুন"), "info"); return; }
    if (!register && shopConnected) { toast(tr("This branch has no counter yet. Add one in Settings, Branches and registers.", "এই শাখায় কোনো কাউন্টার নেই। সেটিংস থেকে যোগ করুন।"), "error"); return; }
    if (needSession) { setModal("open"); toast(tr("Open the register first", "আগে রেজিস্টার খুলুন"), "info"); return; }
    if (cart.coupon && cart.priced.coupon && !cart.priced.coupon.valid) { setModal("coupon"); toast(cart.priced.coupon.reason ?? tr("The coupon is not valid", "কুপন বৈধ নয়"), "error"); return; }
    if (needsPin) { setPinNote(null); setAsked(null); setModal("pin"); return; }
    setModal("pay");
  };
  const paying = useRef(false);
  /** the payment that went over the credit limit: sent again once a manager agrees */
  const overLimit = useRef<SalePayment[] | null>(null);
  const complete = async (payments: SalePayment[]) => {
    if (paying.current) return; // a second Enter while the first is on its way
    paying.current = true;
    overLimit.current = null;
    setBusy(true);
    try {
      const sale = await actions.completeSale({
        id: cart.idemKey, branchId, registerId, sessionId: session?.id ?? null, customerId: cart.customer?.id ?? null, lines: cart.lines, cartDiscount: cart.cartDiscount, payments,
        total: cart.priced.total, approvals: valid.map(({ permission, by, id }) => ({ permission, by, id })), approvedBy, capPct: cap, couponCode: cart.quote ? null : cart.coupon || null, quotationId: cart.quote?.id, features, cashier: { id: actor.id, userId: actor.userId, name: actor.name },
      });
      const cash = payments.some(p => p.method === "cash");
      if (autoPrint) printReceipt(sale, { drawer: cash && printer.drawerKick }); else if (cash) cashDrawer();
      setDone(sale);
      setModal(null);
      cart.clear();
      setApprovals([]);
    } catch (e) {
      if (e instanceof ShopError && e.code === "approval") { setPinNote(e.message); setAsked(null); setModal("pin"); }
      if (e instanceof ApiError) {
        if (e.code === "approval_required" || e.code === "credit_limit") { // used up, too old, or a limit changed meanwhile
          const p = (e.details as { permission?: Permission } | undefined)?.permission ?? "sales.discount.above_limit";
          setApprovals(list => list.filter(a => a.permission !== p));
          setPinNote(e.message);
          setAsked(p);
          if (e.code === "credit_limit") overLimit.current = payments;
          setModal("pin");
          return; // the PIN box says why
        } else if (!e.unreachable) {
          // the shop changed under this cart: show it as it is now
          if (e.code === "price_changed" || e.code === "out_of_stock") setModal(null);
          void refreshAfter(tenant, ["setup", "products", "stock", "customers", "promotions", "settings", "sessions"]).then(() => { if (e.code === "price_changed") setTimeout(() => cartRef.current.refreshPrices(), 0); });
        }
      }
      toast(errorText(e), "error");
    } finally {
      paying.current = false;
      setBusy(false);
    }
  };
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const payRef = useRef(pay);
  payRef.current = pay;
  const completeRef = useRef(complete);
  completeRef.current = complete;
  /** after an approval: on to the payment, once this screen knows about it (a timer could run before the render) */
  const [payNext, setPayNext] = useState(false);
  useEffect(() => { if (payNext) { setPayNext(false); if (overLimit.current) void completeRef.current(overLimit.current); else payRef.current(); } }, [payNext]);
  const newSale = () => { setDone(null); setTimeout(() => searchRef.current?.focus(), 0); };
  const editLine = (key: string, what: LineEdit) => {
    const l = cart.lines.find(x => x.key === key);
    const p = l && db.products.find(x => x.id === l.productId);
    if (!l || !p) return;
    cart.setSelected(key);
    if (what === "serials") setSerialFor({ product: p, lineKey: key });
    else if (what === "discount") setLineDisc(key);
    else setKeypad({ key, what });
  };

  // ── keyboard shortcuts (desktop) ──
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key;
      if (/^F(1|2|3|4|6|8|9)$/.test(k)) e.preventDefault(); else if (anyOpen) return;
      if (anyOpen && k !== "Escape") return;
      const typing = e.target instanceof HTMLInputElement && e.target !== searchRef.current;
      switch (k) {
        case "F1": searchRef.current?.focus(); break;
        case "F2": setModal("customer"); break;
        case "F3": if (cart.lines.length) setModal("discount"); break;
        case "F4": askHold(); break;
        case "F6": setModal("held"); break;
        case "F8": pay(); break;
        case "F9": if (can("pos.returns")) setModal("return"); else toast(upsell("pos.returns", "Returns are on the", "রিটার্ন"), "error"); break;
        case "Escape": if (modal === "cart") setModal(null); else if (q) setQ(""); break;
        case "+": case "-": case "Delete": {
          if (typing || (e.target === searchRef.current && q && k !== "Delete")) return;
          const l = cart.lines.find(x => x.key === cart.selected) ?? cart.lines[cart.lines.length - 1];
          if (!l || !writable) return;
          const p = db.products.find(x => x.id === l.productId);
          e.preventDefault();
          if (k === "Delete") cart.remove(l.key);
          else if (p?.tracking === "serial") { if (k === "+") setSerialFor({ product: p, lineKey: l.key }); }
          else if (k === "+") { if (inCartQty(l.productId) + stepPieces(l) <= stockById(l.productId) || db.settings.allowNegativeStock) cart.setQty(l.key, lineCount(l) + 1); }
          else if (lineCount(l) > 1) cart.setQty(l.key, lineCount(l) - 1); else cart.remove(l.key);
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  // the search field keeps focus when nothing else is open (desktop scanner habit)
  useEffect(() => { if (!anyOpen && window.matchMedia("(min-width: 1024px)").matches) searchRef.current?.focus(); }, [anyOpen]);

  const keypadLine = keypad && cart.lines.find(l => l.key === keypad.key);
  const keypadProduct = keypadLine && db.products.find(p => p.id === keypadLine.productId);
  const discLine = lineDisc ? cart.lines.find(l => l.key === lineDisc) : null;
  const serialLine = serialFor?.lineKey ? cart.lines.find(l => l.key === serialFor.lineKey) : undefined;
  const branchName = branchLabel(activeBranch, bn);

  const shopName = (bn && db.settings.nameBn) || db.settings.nameEn;
  const changeShown = done ? done.payments.reduce((x, p) => x + (p.change ?? 0), 0) : payNow?.change ?? 0;
  const screen = useDisplay(tenant.slug, registerId, can("pos.customer_display"), {
    mode: done ? "done" : !cart.lines.length ? "idle" : modal === "pay" ? "pay" : "cart", shop: { name: shopName, logo: db.settings.logo || null }, digits: num(1) === "১" ? "bn" : "en",
    lines: linesShown(cart.lines, cart.priced, { nameOf: id => productName(db, db.products.find(p => p.id === id), bn), pieceOf: id => unitName(db, db.products.find(p => p.id === id)?.unitId ?? "", bn), bn, num: x => num(Number(x), x.includes(".") ? 3 : undefined) }),
    subtotal: cart.priced.subtotal, discount: cart.priced.discountTotal, offers: cart.priced.promos.map(p => ({ name: p.name, amount: p.amount })), total: done?.total ?? cart.priced.total,
    pay: modal === "pay" && payNow ? payShown(payNow.payments, db.settings) : [], change: changeShown, invoice: done?.invoiceNo,
  }, can("storefront.basic"));

  const header = (
    <div className="flex items-center gap-3">
      <Avatar src={actor.avatar} name={actor.name} size={36} className="ring-2 ring-white/15" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-[13.5px] font-semibold">{actor.name}</div>
        <div className="truncate text-[12px] text-neutral-400">{branchName}</div>
      </div>
      <label className="relative flex items-center">
        <span className="sr-only">{tr("Register", "রেজিস্টার")}</span>
        <select value={registerId} onChange={e => { setRegisterId(e.target.value); saveRegister(tenant.id, branchId, e.target.value); }}
          className="h-9 max-w-[150px] appearance-none truncate rounded-xl bg-white/[0.08] pl-3 pr-7 text-[12.5px] font-semibold text-white outline-none ring-1 ring-white/10 focus:ring-brand">
          {(registers.length ? registers : [{ id: registerId, name: shopConnected ? tr("No counter", "কাউন্টার নেই") : tr("Counter 1", "কাউন্টার ১") }]).map(r => <option key={r.id} value={r.id} className="text-black">{r.name}</option>)}
        </select>
        <Icon name="chevronDown" size={13} className="pointer-events-none absolute right-2 text-neutral-400" />
      </label>
      <button onClick={() => go("devices")} aria-label={tr("POS devices", "POS ডিভাইস")} title={tr("Printer, drawer and scanner", "প্রিন্টার, ড্রয়ার ও স্ক্যানার")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-white ring-1 ring-white/10 hover:bg-white/15"><Icon name="printer" size={16} /></button>
      {shopConnected && <LockTillButton slug={tenant.slug} />}
    </div>
  );
  const panel = (
    <CartPanel cart={cart} db={db} header={header} readOnly={!writable} canHold={can("pos.hold_resume")} holdNote={upsell("pos.hold_resume", "Hold & resume is on the", "হোল্ড")}
      onCustomer={() => setModal("customer")} onDiscount={() => setModal("discount")} onEdit={editLine} onHold={askHold} onPay={pay} levelNotes={cart.levelIssues.map(levelText)}
      onClear={() => { cart.clear(); setApprovals([]); toast(tr("Cart cleared", "কার্ট খালি"), "info"); }} stockOf={stockById}
      onCoupon={features.coupons ? () => setModal("coupon") : undefined} onCollect={can("khata.core") && canDo("khata.write") ? () => setModal("collect") : undefined} showPoints={features.loyalty} />
  );

  return (
    <div className="flex min-h-0 flex-1 bg-[#f4f4f5]">
      <SameGeneric of={sameAs} branchId={branchId} onClose={() => setSameAs(null)} onPick={p => { setSameAs(null); addProduct(p); }} />
      <HoldDialog open={modal === "hold"} onClose={() => setModal(null)} onHold={async note => { if (await hold(note)) setModal(null); }} />
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="shrink-0 space-y-3 px-3 pb-3 pt-3 sm:px-5 sm:pt-4">
          {needSession && <SessionBanner registerName={register?.name ?? tr("This register", "এই রেজিস্টার")} disabled={!writable} onOpen={() => setModal("open")} />}
          {cart.fromQuote && (
            <div className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-medium ${cart.quote ? "bg-cyan-50 text-cyan-800" : "bg-amber-50 text-amber-800"}`}>
              <span className="min-w-0 flex-1">{cart.quote ? tr("Quotation {n} for {c}: prices as quoted.", "কোটেশন {n}, {c}: কোটেশনের দামে।", { n: cart.fromQuote.number, c: cart.fromQuote.name }) : tr("The cart isn't what quotation {n} says any more. It is sold at today's prices.", "কার্ট আর কোটেশন {n}-এর মতো নেই। আজকের দামে বিক্রি হবে।", { n: cart.fromQuote.number })}</span>
              {!cart.quote && <button type="button" onClick={() => cart.loadQuote(cart.fromQuote!)} className="font-semibold underline">{tr("Take the quotation again", "কোটেশন আবার নিন")}</button>}
            </div>
          )}
          {!writable && <div className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-800">{tr("Read-only: the POS can't take new sales until the plan is renewed.", "শুধু দেখা যাবে: প্ল্যান নবায়ন না হওয়া পর্যন্ত নতুন বিক্রি হবে না।")}</div>}
          <div className="flex items-center gap-2">
            <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-neutral-200 transition-shadow focus-within:ring-2 focus-within:ring-black">
              <Icon name="search" size={18} className="shrink-0 text-neutral-500" />
              <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} onKeyDown={onSearchKey} aria-label={tr("Search or scan", "খুঁজুন বা স্ক্যান করুন")}
                placeholder={tr("Search name, SKU, barcode or IMEI", "নাম, SKU, বারকোড বা IMEI খুঁজুন")}
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-black outline-none placeholder:text-neutral-500" />
              {q ? <button onClick={() => setQ("")} aria-label={tr("Clear", "মুছুন")} className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-black"><Icon name="x" size={15} /></button>
                : <kbd className="hidden rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600 lg:block">F1</kbd>}
            </label>
            {!shopConnected && <button onClick={() => { const p = top.find(x => x.barcode && stockOf(x) > inCartQty(x.id)); if (p?.barcode) { searchRef.current?.focus(); simulateScan(p.barcode); } }} disabled={!writable}
              aria-label={tr("Scan (demo)", "স্ক্যান (ডেমো)")} title={tr("Simulate a barcode scan", "বারকোড স্ক্যান অনুকরণ")} className="flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-black px-4 text-[13.5px] font-semibold text-white hover:bg-neutral-800 disabled:opacity-40">
              <Icon name="barcode" size={18} className="text-brand" /> <span className="hidden xl:inline">{tr("Scan", "স্ক্যান")}</span>
            </button>}
            {writable && <ScanButton className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-black ring-1 ring-neutral-200 hover:ring-black" />}
            <button onClick={() => setModal("held")} title={tr("Held sales (F6)", "হোল্ড (F6)")} className="flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-white px-3.5 text-[13.5px] font-semibold text-black ring-1 ring-neutral-200 hover:ring-black">
              <Icon name="pause" size={16} /> <span className="hidden xl:inline">{tr("Held", "হোল্ড")}</span>
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-black px-1.5 text-[11px] font-bold text-brand">{num(held.list.length)}</span>
            </button>
            {screen.can && <button onClick={() => { if (!screen.open()) toast(tr("The browser blocked the window. Allow pop-ups for this site.", "ব্রাউজার উইন্ডো আটকে দিয়েছে। এই সাইটে পপ-আপ চালু করুন।"), "error"); }} title={tr("Open customer screen", "গ্রাহকের স্ক্রিন খুলুন")} aria-label={tr("Open customer screen", "গ্রাহকের স্ক্রিন খুলুন")}
              className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-black ring-1 ring-neutral-200 hover:ring-black md:flex"><Icon name="dashboard" size={18} /></button>}
            <button onClick={() => (can("pos.returns") ? setModal("return") : toast(upsell("pos.returns", "Returns are on the", "রিটার্ন"), "error"))} title={tr("Return / exchange (F9)", "রিটার্ন / এক্সচেঞ্জ (F9)")} aria-label={tr("Return / exchange", "রিটার্ন / এক্সচেঞ্জ")}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-black ring-1 ring-neutral-200 hover:ring-black"><Icon name="rotateCcw" size={18} /></button>
            <button onClick={() => go("sales")} aria-label={tr("Sales history", "বিক্রির ইতিহাস")} title={tr("Sales history", "বিক্রির ইতিহাস")} className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-black ring-1 ring-neutral-200 hover:ring-black lg:flex"><Icon name="receipt" size={18} /></button>
          </div>
          {miss && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px] ring-1 ring-neutral-200">
              <Icon name="alertCircle" size={15} className="text-amber-600" />
              <span className="min-w-0 flex-1">{tr("No product matches", "কোনো পণ্য মেলেনি")} <span className="font-mono font-semibold">{miss}</span></span>
              <Button size="sm" variant="secondary" icon="plus" onClick={() => { sessionStorage.setItem("devengine_new_barcode", miss); go("products/new"); }}>{tr("Create product", "পণ্য তৈরি")}</Button>
              <button onClick={() => setMiss(null)} aria-label={tr("Dismiss", "বন্ধ")} className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"><Icon name="x" size={14} /></button>
            </div>
          )}
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
            {[{ id: "all", label: tr("All", "সব"), icon: "grid", n: top.length }, ...cats.map(c => ({ id: c.id, label: bn ? c.nameBn : c.nameEn, icon: c.icon ?? "tag", n: top.filter(p => p.categoryId === c.id).length }))].filter(c => c.id === "all" || c.n > 0).map(c => {
              const on = cat === c.id;
              return (
                <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={on}
                  className={`flex h-10 shrink-0 items-center gap-2 rounded-xl pl-1.5 pr-3.5 text-[13px] font-medium transition-colors ${on ? "bg-black text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200 hover:text-black hover:ring-black"}`}>
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${on ? "bg-brand text-black" : "bg-neutral-100 text-neutral-700"}`}><Icon name={c.icon} size={14} /></span>
                  {c.label}<span className={`text-[11.5px] ${on ? "text-neutral-300" : "text-neutral-500"}`}>{num(c.n)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-28 sm:px-5 md:pb-6">
          {shown.length === 0 ? (
            <div className="mx-auto mt-10 max-w-sm text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-neutral-500 shadow-sm"><Icon name="search" size={20} /></span>
              <p className="mt-3 text-[14px] font-medium text-black">{q ? tr("Nothing matches \"{q}\"", "\"{q}\" এর সাথে কিছু মেলেনি", { q }) : tr("No products yet", "এখনও কোনো পণ্য নেই")}</p>
              {!q && <Button className="mt-3" icon="plus" onClick={() => go("products/new")}>{tr("Add a product", "পণ্য যোগ করুন")}</Button>}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:gap-3.5 lg:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">
              {shown.map(p => {
                const stock = stockOf(p);
                const inCart = p.kind === "variant_parent" ? cart.lines.filter(l => db.products.find(c => c.id === l.productId)?.parentId === p.id).reduce((s, l) => s + l.qty, 0) : inCartQty(p.id);
                const unlimited = stock === Infinity;
                const out = !unlimited && stock <= 0 && !db.settings.allowNegativeStock;
                const low = !unlimited && !out && stock <= Math.max(p.reorderLevel ?? 0, 2);
                const unit = db.units.find(u => u.id === p.unitId);
                const kindTag = p.medicine?.prescription ? tr("Rx", "প্রেসক্রিপশন") : p.kind === "variant_parent" ? tr("Options", "অপশন") : p.tracking === "serial" ? "IMEI" : p.tracking === "batch" ? tr("Batch", "ব্যাচ") : p.kind === "bundle" ? tr("Bundle", "বান্ডেল") : p.kind === "service" ? tr("Service", "সেবা") : null;
                return (
                  <div key={p.id} role="button" tabIndex={out || !writable ? -1 : 0} aria-disabled={out || !writable} aria-label={`${productName(db, p, bn)} · ${money(p.price)}`}
                    onClick={() => { if (!out) addProduct(p); else if (p.medicine?.generic && writable) setSameAs(p); }} onKeyDown={e => { if ((e.key === "Enter" || e.key === " ") && !out) { e.preventDefault(); e.stopPropagation(); addProduct(p); } }}
                    className={`group relative flex min-h-24 cursor-pointer flex-col rounded-[20px] bg-white p-2 text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-brand-deep ${out ? "cursor-not-allowed shadow-[0_0_0_1px_rgba(0,0,0,0.06)]" : inCart ? "shadow-[0_0_0_2px_#000,0_12px_28px_rgba(0,0,0,0.10)]" : "shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_18px_40px_-12px_rgba(0,0,0,0.22)]"}`}>
                    <div className="relative aspect-[4/3] overflow-hidden rounded-[14px] bg-gradient-to-b from-[#f7f7f8] to-[#ececee]">
                      {p.img ? <img src={p.img} alt="" loading="lazy" className={`h-full w-full object-cover mix-blend-multiply transition-transform duration-300 ${out ? "opacity-40 grayscale" : "group-hover:scale-[1.04]"}`} />
                        : <span className="flex h-full w-full items-center justify-center text-[22px] font-bold text-neutral-400">{p.nameEn.slice(0, 2).toUpperCase()}</span>}
                      {kindTag && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-[3px] text-[10.5px] font-semibold uppercase tracking-[0.06em] text-neutral-700 shadow-[0_1px_2px_rgba(0,0,0,0.08)]">{kindTag}</span>}
                      {inCart > 0 && <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-black px-2 text-[12.5px] font-bold text-brand shadow-lg">{num(inCart)}</span>}
                      {out && <span className="absolute inset-0 flex items-center justify-center"><span className="rounded-full bg-black px-3 py-1.5 text-[12px] font-semibold text-white">{tr("Out of stock", "স্টকে নেই")}</span></span>}
                    </div>
                    <div className="flex flex-1 flex-col px-1.5 pb-1 pt-2.5">
                      <div className={`line-clamp-2 min-h-[2.7em] text-[13.5px] font-medium leading-[1.35] ${out ? "text-neutral-400" : "text-black"}`}>{productName(db, p, bn)}</div>
                      {p.medicine?.generic && <div className="truncate text-[11.5px] text-neutral-500">{[p.medicine.generic, p.medicine.strength].filter(Boolean).join(" · ")}</div>}
                      {out && p.medicine?.generic && writable && <button type="button" onClick={e => { e.stopPropagation(); setSameAs(p); }} className="mt-1 w-fit text-[12px] font-semibold text-black underline underline-offset-2">{tr("Same generic", "একই জেনেরিক")}</button>}
                      <div className="mt-1 flex items-center gap-1.5 text-[11.5px] font-medium">
                        <span className={`h-1.5 w-1.5 rounded-full ${out ? "bg-red-500" : low ? "bg-amber-400" : "bg-brand"}`} />
                        <span className={out ? "text-red-600" : low ? "text-amber-700" : "text-neutral-500"}>{unlimited ? tr("Always available", "সবসময় পাওয়া যায়") : out ? tr("Out of stock", "স্টকে নেই") : tr("{n} in stock", "স্টকে {n}", { n: unit?.decimals === 3 ? num(stock, 3) : num(stock) })}</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className={`text-[16px] font-semibold tracking-tight ${out ? "text-neutral-400" : "text-black"}`}>{money(p.price)}{unit?.decimals === 3 && <span className="text-[11.5px] font-medium text-neutral-500">/{bn ? unit.nameBn : unit.name}</span>}</span>
                        {!out && writable && <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white transition-all group-hover:scale-110 group-hover:bg-brand group-hover:text-black"><Icon name="plus" size={16} stroke={2.4} /></span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* checkout pane: tablet 45% / laptop 390px / desktop 430px */}
      <aside className="hidden w-[44%] shrink-0 bg-[#0a0a0a] md:flex lg:w-[390px] xl:w-[430px]">{panel}</aside>

      {/* phone: bottom cart bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-3 pb-3 sm:bottom-0 sm:left-[76px] md:hidden">
        <button onClick={() => setModal("cart")} className="pointer-events-auto flex h-14 w-full items-center gap-3 rounded-2xl bg-black pl-2 pr-2 text-white shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
            <Icon name="shoppingCart" size={18} />
            {cart.count > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-black">{num(Math.ceil(cart.count))}</span>}
          </span>
          <span className="flex-1 text-left text-[14px] font-medium">{tr((cart.lines.length) === 1 ? "{n} item" : "{n} items", "{n}টি পণ্য", { n: num(cart.lines.length) })}</span>
          <span className="flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-[15px] font-semibold text-black">{money(cart.priced.total)} · {tr("Pay", "পেমেন্ট")} <Icon name="chevronRight" size={16} /></span>
        </button>
      </div>
      <Sheet open={modal === "cart"} onClose={() => setModal(null)} title={tr("Cart", "কার্ট")} width={440}>
        <div className="-mx-5 -my-4 flex h-full min-h-[calc(100dvh-64px)] bg-[#0a0a0a]">{panel}</div>
      </Sheet>

      {/* dialogs */}
      <CustomerPicker open={modal === "customer"} onClose={() => setModal(null)} onPick={c => { cart.setCustomer(c); setModal(null); }} />
      <DiscountDialog open={modal === "discount"} title={tr("Cart discount", "কার্টে ছাড়")} initial={cart.cartDiscount} capPct={cap} onClose={() => setModal(null)} onDone={d => cart.setCartDiscount(d)} />
      <DiscountDialog open={!!discLine} title={tr("Line discount", "লাইনে ছাড়")} initial={discLine?.discount ?? { kind: "fixed", value: 0 }} capPct={cap} onClose={() => setLineDisc(null)} onDone={d => lineDisc && cart.setLineDiscount(lineDisc, d)} />
      <Keypad open={!!keypad} title={keypad?.what === "price" ? tr("Unit price", "একক দাম") : tr("Quantity", "পরিমাণ")} money={keypad?.what === "price"}
        initial={keypadLine ? (keypad?.what === "price" ? (keypadLine.pack?.price ?? keypadLine.unitPrice) / 100 : lineCount(keypadLine)) : 0}
        decimals={keypad?.what === "price" || db.units.find(u => u.id === (keypadLine?.pack?.unitId ?? keypadProduct?.unitId))?.decimals === 3}
        onClose={() => setKeypad(null)}
        onDone={n => {
          if (!keypad || !keypadLine) return;
          if (keypad.what === "price") { cart.setPrice(keypad.key, Math.round(n * 100)); return; }
          const max = stockById(keypadLine.productId) - inCartQty(keypadLine.productId) + keypadLine.qty;
          if (n * stepPieces(keypadLine) > max + 1e-9 && !db.settings.allowNegativeStock) { toast(tr("Only {n} in stock", "স্টকে মাত্র {n}", { n: `${num(max, 3)} ${unitName(db, keypadProduct?.unitId ?? "", bn)}` }), "error"); return; }
          cart.setQty(keypad.key, n);
        }} />
      <VariantPicker parent={variantOf} branchId={branchId} onClose={() => setVariantOf(null)} onPick={c => addProduct(c)} />
      <SerialPicker product={serialFor?.product ?? null} branchId={branchId}
        taken={cart.lines.filter(l => l.key !== serialFor?.lineKey).flatMap(l => l.serialIds ?? []).concat(serialLine?.serialIds ?? [])}
        onClose={() => setSerialFor(null)}
        onPick={ids => {
          if (!serialFor) return;
          if (serialLine) cart.setSerials(serialLine.key, [...(serialLine.serialIds ?? []), ...ids]);
          else cart.add(serialFor.product, ids.length, ids);
        }} />
      <HeldSales open={modal === "held"} onClose={() => setModal(null)} branchId={branchId} list={held.list} reload={held.reload} onResume={resume} />
      <PinDialog open={modal === "pin"} onClose={() => setModal(null)} reason={pinReason} permission={pinPermission}
        onApprove={(_, a) => { setApprovals(list => [...list.filter(x => x.permission !== a.permission), { ...a, pct: cart.discountPct, floors: cart.floorLines.map(l => l.key), levels: cart.levelIssues.map(problemKey) }]); setPinNote(null); setAsked(null); setPayNext(true); }} />
      <PaymentSheet open={modal === "pay"} onClose={() => setModal(null)} total={cart.priced.total} hasCustomer={!!cart.customer} canSplit={can("pos.split_tender")} splitNote={upsell("pos.split_tender", "Split payments are on the", "ভাগ করে পেমেন্ট")} busy={busy} credit={!shopConnected || can("khata.core")} onComplete={complete} customer={cart.customer} features={features} onShow={setPayingNow} />
      <CouponDialog open={modal === "coupon"} cart={cart} onClose={() => setModal(null)} />
      {modal === "open" && <OpenSessionDialog registerId={registerId} branchId={branchId} onClose={() => setModal(null)} onOpened={() => setModal(null)} />}
      <EntrySheet open={modal === "collect" && !!cart.customer} onClose={() => setModal(null)} customerId={cart.customer?.id ?? null} kind="got" />
      <ReturnFlow open={modal === "return"} onClose={() => setModal(null)} saleId={null} onDone={() => setModal(null)} />

      {kisti && <KistiStart saleId={kisti} onClose={() => setKisti(null)} />}

      {/* receipt */}
      <Dialog open={!!done} onClose={newSale} title={tr("Sale complete", "বিক্রি সম্পন্ন")} size="md"
        footer={
          <div className="grid w-full grid-cols-3 gap-2">
            <Button className={shopConnected && done?.pending ? "col-span-3" : ""} variant="secondary" icon="printer" onClick={() => done && printReceipt(done)}>{tr("Print", "প্রিন্ট")}</Button>
            {/* a sale that waits here has no invoice number to send yet; the online receipt comes to the server with H6 */}
            {!(shopConnected && done?.pending) && <Button className={shopConnected ? "col-span-2" : ""} variant="secondary" icon="send" loading={texting} onClick={() => {
              const c = db.customers.find(x => x.id === done?.customerId);
              if (!c || !done) { toast(tr("Add a customer to send an SMS", "SMS পাঠাতে গ্রাহক যোগ করুন"), "info"); return; }
              const body = tr("{shop}: invoice {inv}, total {total}. Thank you!", "{shop}: চালান {inv}, মোট {total}। ধন্যবাদ!", { shop: db.settings.nameEn, inv: done.invoiceNo, total: money(done.total) })
                + (c.due > 0 && done.payments.some(p => p.method === "khata") ? tr(" Khata due {due}.", " খাতায় বাকি {due}।", { due: money(c.due) }) : "");
              setTexting(true);
              void send({ channel: "sms", to: c.phone, customerId: c.id, kind: "receipt", body }, smsLimit).then(({ status }) => {
                const went = status === "sent" || status === "queued";
                toast(went ? tr("Receipt SMS sent to {p}", "{p} নম্বরে রসিদ SMS গেছে", { p: c.phone.replace("+880", "0") })
                  : status === "held_dnd" ? tr("Receipt SMS queued: quiet hours", "রসিদ SMS অপেক্ষায়: নীরব সময়")
                  : status === "blocked_opt_out" ? tr("This customer opted out of SMS", "এই গ্রাহক এসএমএস বন্ধ রেখেছেন")
                  : status === "blocked_limit" ? tr("This month's SMS credits are used up", "এ মাসের এসএমএস ক্রেডিট শেষ") : tr("The SMS couldn't be sent", "এসএমএস পাঠানো যায়নি"), went || status === "held_dnd" ? "success" : "error");
              }, e => toast(errorText(e), "error")).finally(() => setTexting(false));
            }}>SMS</Button>}
            {!shopConnected && <Button variant="secondary" icon="external" onClick={() => {
              const url = `${location.origin}/${tenant.slug}/r/${done?.invoiceNo ?? ""}`;
              navigator.clipboard?.writeText(url).catch(() => {});
              toast(tr("Receipt link copied", "রসিদের লিংক কপি হয়েছে"));
            }}>{tr("Share", "শেয়ার")}</Button>}
            {kistiFor(done) && <Button className="col-span-3" variant="secondary" icon="calendar" onClick={() => { const id = done!.id; newSale(); setKisti(id); }}>{tr("Pay by kisti", "কিস্তিতে পরিশোধ")}</Button>}
            <Button className="col-span-3" size="lg" icon="plus" data-autofocus onClick={newSale}>{tr("New sale", "নতুন বিক্রি")}</Button>
          </div>
        }>
        {done && (
          <div>
            <div className="flex items-center gap-3 rounded-2xl bg-black p-4 text-white">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-black"><Icon name="check" size={22} stroke={2.6} /></span>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[15px] font-semibold">{done.invoiceNo}</div>
                <div className="text-[12.5px] text-neutral-400">{date(done.createdAt, true)} · {register?.name ?? registerId}</div>
              </div>
              <div className="text-right">
                <div className="text-[22px] font-bold tabular-nums">{money(done.total)}</div>
                {done.payments.some(p => p.change) && <div className="text-[12.5px] font-semibold text-brand">{tr("Change", "ফেরত")} {money(done.payments.reduce((s, p) => s + (p.change ?? 0), 0))}</div>}
              </div>
            </div>
            {done.pending && <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900"><Icon name="wifiOff" size={15} className="mt-0.5 shrink-0" />{tr("No connection: the sale is saved on this device and is sent when the internet is back. It gets its invoice number then.", "সংযোগ নেই: বিক্রি এই ডিভাইসে রাখা আছে, ইন্টারনেট ফিরলে পাঠানো হবে। তখন চালান নম্বর পাবে।")}</p>}
            <div className="mt-4 flex justify-center rounded-2xl bg-neutral-100 p-4">
              <div className="origin-top scale-[0.92] bg-white shadow-sm">
                <ReceiptView sale={done} db={db} settings={db.settings} branchName={branchName} cashier={sellerName(done, db)} />
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
