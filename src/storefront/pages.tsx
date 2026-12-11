// The public store's pages (docs/phase-F §3.1): home, catalogue, category, product, cart, checkout, confirmation,
// tracking, account, custom pages and policies. Every write goes through the shop's pure transactions via useStore().run.
import { useEffect, useMemo, useState } from "react";
import { DIVISIONS, DISTRICT_BN, UPAZILAS, divisionOf } from "../data/bdAddress";
import { mockNow } from "../data/mock/store";
import { errorText } from "../data/shop/actions";
import { chargeFor } from "../data/shop/couriers";
import { paymentResultTx } from "../data/shop/orders";
import { riskFor } from "../data/shop/risk";
import { normalizePhone } from "../data/shop/smartPaste";
import {
  accountOrders, checkoutRule, orderByToken, placeStoreOrderTx, productBySlug, publicTimeline, quoteCheckout, removeAddressTx, ruleMet,
  searchCatalog, stockInfo, storeLoginTx, storePrice, toggleWishlistTx, trackOrder, variantsOf, visibleProducts, type CatalogQuery, type PayChoice,
} from "../data/shop/storefront";
import type { AdvanceMethod, Order, PolicyKind, Product } from "../data/shop/types";
import { useEntitlement } from "../entitlements";
import { useLocale } from "../i18n";
import Icon from "../ui/Icon";
import { useToast } from "../ui/Toast";
import { A, Price, ProductCard, ProductImage, QtyStepper, StockBadge, pName } from "./components";
import { useStore } from "./context";
import { Section } from "./sections";

const field = "w-full rounded-[var(--sf-radius)] border border-black/10 bg-white px-3 py-2.5 text-[0.92em] outline-none focus:border-[var(--sf-primary)]";
const btn = "sf-btn sf-btn-fill rounded-[var(--sf-radius)] bg-[var(--sf-primary)] px-5 py-3 text-[0.92em] font-semibold text-white disabled:opacity-40";
const btn2 = "sf-btn rounded-[var(--sf-radius)] border border-black/15 bg-white px-5 py-3 text-[0.92em] font-semibold disabled:opacity-40";
const Shell = ({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) => <main className={`mx-auto px-4 py-6 sm:py-10 ${narrow ? "max-w-[720px]" : "max-w-[1240px]"}`}>{children}</main>;
const H1 = ({ children }: { children: React.ReactNode }) => <h1 className="text-[1.6em] font-bold tracking-tight">{children}</h1>;
const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[0.8em] font-semibold text-neutral-600">{children}</span>;
const params = () => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
const mockOtp = () => String(100000 + Math.floor(Math.random() * 900000));

// ── home ────────────────────────────────────────────────────────────────────────
export function HomePage() {
  const { theme } = useStore();
  return <>{theme.home.filter(s => s.type !== "announcement").map(s => <Section key={s.id} s={s} />)}</>;
}

// ── catalogue / category ────────────────────────────────────────────────────────
export function CataloguePage({ categoryId }: { categoryId?: string }) {
  const { db, go } = useStore();
  const { tr, bn, num } = useLocale();
  const p = params();
  const qy: CatalogQuery = {
    q: p.get("q") ?? undefined, cat: categoryId ?? p.get("cat") ?? undefined, brand: p.get("brand") ?? undefined,
    min: p.get("min") ? Number(p.get("min")) * 100 : undefined, max: p.get("max") ? Number(p.get("max")) * 100 : undefined,
    sort: (p.get("sort") as CatalogQuery["sort"]) ?? "popular", inStock: p.get("stock") === "1",
  };
  const [filters, setFilters] = useState(false);
  const [q, setQ] = useState(qy.q ?? "");
  const list = searchCatalog(db, qy, mockNow());
  const cat = db.categories.find(c => c.id === qy.cat);
  const used = new Set(visibleProducts(db).map(x => x.categoryId));
  const usedB = new Set(visibleProducts(db).map(x => x.brandId));
  const base = categoryId ? `c/${categoryId}` : "products";
  const set = (k: string, v: string | null) => {
    const n = params();
    if (v) n.set(k, v); else n.delete(k);
    const s = n.toString();
    go(`${base}${s ? `?${s}` : ""}`);
  };
  const Filters = (
    <div className="space-y-5 text-[0.9em]">
      {!categoryId && (
        <div><Label>{tr("Category", "ক্যাটাগরি")}</Label>
          <select className={field} value={qy.cat ?? ""} onChange={e => set("cat", e.target.value || null)}>
            <option value="">{tr("All", "সব")}</option>
            {db.categories.filter(c => used.has(c.id) && !c.archivedAt).map(c => <option key={c.id} value={c.id}>{bn ? c.nameBn : c.nameEn}</option>)}
          </select>
        </div>
      )}
      <div><Label>{tr("Brand", "ব্র্যান্ড")}</Label>
        <select className={field} value={qy.brand ?? ""} onChange={e => set("brand", e.target.value || null)}>
          <option value="">{tr("All", "সব")}</option>
          {db.brands.filter(b => usedB.has(b.id)).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      <div><Label>{tr("Price (৳)", "দাম (৳)")}</Label>
        <div className="flex gap-2">
          <input className={field} inputMode="numeric" placeholder={tr("Min", "কম")} defaultValue={p.get("min") ?? ""} onBlur={e => set("min", e.target.value.replace(/\D/g, "") || null)} />
          <input className={field} inputMode="numeric" placeholder={tr("Max", "বেশি")} defaultValue={p.get("max") ?? ""} onBlur={e => set("max", e.target.value.replace(/\D/g, "") || null)} />
        </div>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!qy.inStock} onChange={e => set("stock", e.target.checked ? "1" : null)} />{tr("In stock only", "শুধু স্টকে থাকা")}</label>
    </div>
  );
  return (
    <Shell>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><H1>{cat ? (bn ? cat.nameBn : cat.nameEn) : qy.q ? tr(`Results for “${qy.q}”`, `“${qy.q}”-এর ফলাফল`) : tr("All products", "সব পণ্য")}</H1><p className="mt-1 text-[0.85em] text-neutral-500">{tr(`${list.length} products`, `${num(list.length)}টি পণ্য`)}</p></div>
        <form className="flex w-full gap-2 sm:w-auto" onSubmit={e => { e.preventDefault(); set("q", q.trim() || null); }}>
          <input className={`${field} sm:w-64`} value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Search products", "পণ্য খুঁজুন")} />
          <button className={btn} aria-label={tr("Search", "খুঁজুন")}><Icon name="search" size={16} /></button>
        </form>
      </div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <button className={`${btn2} py-2 lg:hidden`} onClick={() => setFilters(true)}><span className="flex items-center gap-2"><Icon name="sliders" size={15} />{tr("Filters", "ফিল্টার")}</span></button>
        <select aria-label={tr("Sort", "সাজান")} className={`${field} ml-auto w-auto`} value={qy.sort} onChange={e => set("sort", e.target.value)}>
          <option value="popular">{tr("Popular", "জনপ্রিয়")}</option><option value="new">{tr("Newest", "নতুন")}</option>
          <option value="price_asc">{tr("Price: low to high", "দাম: কম থেকে বেশি")}</option><option value="price_desc">{tr("Price: high to low", "দাম: বেশি থেকে কম")}</option>
        </select>
      </div>
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">{Filters}</aside>
        {list.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">{list.map(x => <ProductCard key={x.id} p={x} />)}</div>
        ) : <p className="rounded-[var(--sf-radius)] bg-white p-10 text-center text-neutral-500">{tr("No products match. Try fewer filters.", "কোনো পণ্য মেলেনি। ফিল্টার কমিয়ে দেখুন।")}</p>}
      </div>
      {filters && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden" onClick={() => setFilters(false)}>
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><span className="font-bold">{tr("Filters", "ফিল্টার")}</span><button aria-label={tr("Close", "বন্ধ")} onClick={() => setFilters(false)}><Icon name="x" size={20} /></button></div>
            {Filters}
            <button className={`${btn} mt-6 w-full`} onClick={() => setFilters(false)}>{tr(`Show ${list.length} products`, `${num(list.length)}টি পণ্য দেখুন`)}</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ── product ─────────────────────────────────────────────────────────────────────
export function ProductPage({ slug }: { slug: string }) {
  const { db, addToCart, session, run } = useStore();
  const { tr, bn, money, num } = useLocale();
  const toast = useToast();
  const p = productBySlug(db, slug);
  const vars = p ? variantsOf(db, p) : [];
  const [pick, setPick] = useState<Record<string, string>>(() => (vars[0]?.attributes ? { ...vars[0].attributes } : {}));
  const [qty, setQty] = useState(1);
  const [district, setDistrict] = useState("Dhaka");
  useEffect(() => { setPick(vars[0]?.attributes ? { ...vars[0].attributes } : {}); setQty(1); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <NotFound />;
  const variant = vars.length ? vars.find(v => Object.entries(pick).every(([k, val]) => v.attributes?.[k] === val)) ?? null : null;
  const sellable: Product | null = vars.length ? variant : p;
  const st = sellable ? stockInfo(db, sellable, mockNow()) : { qty: 0, state: "out" as const };
  const price = sellable ? storePrice(db, sellable) : 0;
  const mrp = sellable?.mrp && sellable.mrp > price ? sellable.mrp : undefined;
  const brand = db.brands.find(b => b.id === p.brandId)?.name;
  const cat = db.categories.find(c => c.id === p.categoryId);
  const ship = db.zones.length ? chargeFor(db, { district, upazila: "" }, 0.5, price) : null;
  const wa = db.store.settings.whatsapp;
  const acc = session ? db.store.customers.find(c => c.phone === session) : null;
  const wished = !!acc?.wishlist.includes(p.id);
  const related = visibleProducts(db).filter(x => x.categoryId === p.categoryId && x.id !== p.id).slice(0, 4);
  const options = p.options ?? [];
  return (
    <Shell>
      <nav className="mb-4 flex flex-wrap gap-1 text-[0.8em] text-neutral-500"><A to="" className="hover:underline">{tr("Home", "হোম")}</A>/{cat ? <A to={`c/${cat.id}`} className="hover:underline">{bn ? cat.nameBn : cat.nameEn}</A> : <A to="products" className="hover:underline">{tr("Products", "পণ্য")}</A>}</nav>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <div className="aspect-square overflow-hidden rounded-[calc(var(--sf-radius)*1.5)] bg-white"><ProductImage p={variant?.img ? variant : p} /></div>
          {vars.some(v => v.img) && <div className="mt-3 flex gap-2 overflow-x-auto">{vars.filter(v => v.img).map(v => <button key={v.id} onClick={() => setPick({ ...(v.attributes ?? {}) })} className={`h-16 w-16 shrink-0 overflow-hidden rounded-[var(--sf-radius)] border-2 ${v.id === variant?.id ? "border-[var(--sf-primary)]" : "border-transparent"}`}><ProductImage p={v} /></button>)}</div>}
        </div>
        <div className="min-w-0">
          {brand && <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-400">{brand}</div>}
          <H1>{pName(p, bn)}</H1>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
            <span className="text-[1.7em] font-bold">{money(price)}</span>
            {mrp && <><span className="text-neutral-400 line-through">{money(mrp)}</span><span className="text-[0.9em] font-semibold text-[var(--sf-accent-ink)]">−{Math.round((1 - price / mrp) * 100)}%</span></>}
          </div>
          <div className="mt-2"><StockBadge {...st} /></div>
          {options.map(o => (
            <div key={o.name} className="mt-5"><Label>{o.name}</Label>
              <div className="flex flex-wrap gap-2">{o.values.map(v => {
                const has = vars.some(x => x.attributes?.[o.name] === v && Object.entries(pick).every(([k, val]) => k === o.name || x.attributes?.[k] === val));
                return <button key={v} onClick={() => setPick({ ...pick, [o.name]: v })} className={`rounded-[var(--sf-radius)] border px-3.5 py-2 text-[0.88em] font-medium ${pick[o.name] === v ? "border-[var(--sf-primary)] bg-[var(--sf-primary)] text-white" : "border-black/15 bg-white"} ${has ? "" : "opacity-40 line-through"}`}>{v}</button>;
              })}</div>
            </div>
          ))}
          {vars.length > 0 && !variant && <p className="mt-3 text-[0.85em] text-neutral-500">{tr("That combination isn't available.", "এই কম্বিনেশন পাওয়া যায় না।")}</p>}
          {st.state !== "out" && sellable ? (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <QtyStepper value={qty} max={st.qty} onChange={setQty} />
              <button className={`${btn} flex-1`} onClick={() => addToCart(sellable.id, qty)}>{tr("Add to cart", "কার্টে যোগ করুন")}</button>
            </div>
          ) : (
            <button className={`${btn2} mt-6 w-full`} onClick={() => toast(tr("We'll SMS you when it's back.", "স্টকে এলে আমরা এসএমএস দেব।"), "info")}>{tr("Notify me when it's back", "স্টকে এলে জানান")}</button>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {wa && <a className={`${btn2} flex-1 text-center`} target="_blank" rel="noreferrer" href={`https://wa.me/88${wa}?text=${encodeURIComponent(`${tr("I want to order", "অর্ডার করতে চাই")}: ${p.nameEn}${variant?.attributes ? ` (${Object.values(variant.attributes).join(" / ")})` : ""} × ${qty}`)}`}>{tr("Order on WhatsApp", "হোয়াটসঅ্যাপে অর্ডার")}</a>}
            {db.store.settings.accounts && <button className={btn2} aria-label={tr("Wishlist", "পছন্দের তালিকা")} onClick={() => { if (!session) { toast(tr("Sign in to save items", "সেভ করতে সাইন ইন করুন"), "info"); return; } run(d => toggleWishlistTx(d, session, p.id)); }}><Icon name="star" size={16} className={wished ? "text-[var(--sf-accent-ink)]" : ""} /></button>}
          </div>
          <div className="mt-6 space-y-3 rounded-[var(--sf-radius)] bg-white p-4 text-[0.88em]">
            {p.warrantyMonths ? <div className="flex items-center gap-2"><Icon name="shield" size={16} />{tr(`${p.warrantyMonths} months warranty`, `${num(p.warrantyMonths)} মাস ওয়ারেন্টি`)}</div> : null}
            <div className="flex flex-wrap items-center gap-2"><Icon name="truck" size={16} />{tr("Delivery to", "ডেলিভারি")}
              <select aria-label={tr("District", "জেলা")} className="rounded border border-black/10 bg-white px-1.5 py-1" value={district} onChange={e => setDistrict(e.target.value)}>{Object.values(DIVISIONS).flat().sort().map(d => <option key={d} value={d}>{bn ? DISTRICT_BN[d] ?? d : d}</option>)}</select>
              {ship && <span className="text-neutral-600">{money(ship.charge)} · {ship.zone.etaText}</span>}
            </div>
            {db.store.settings.checkout.cod && <div className="flex items-center gap-2"><Icon name="banknote" size={16} />{tr("Cash on delivery available", "ক্যাশ অন ডেলিভারি আছে")}</div>}
          </div>
          {p.online.description && <div className="mt-6"><h2 className="mb-2 font-bold">{tr("Description", "বিবরণ")}</h2><p className="whitespace-pre-line text-[0.92em] leading-relaxed text-neutral-700">{p.online.description}</p></div>}
        </div>
      </div>
      {related.length > 0 && <section className="mt-12"><h2 className="mb-4 text-[1.3em] font-bold">{tr("You may also like", "আরও দেখুন")}</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{related.map(x => <ProductCard key={x.id} p={x} />)}</div></section>}
    </Shell>
  );
}

// ── cart ────────────────────────────────────────────────────────────────────────
export function CartPage() {
  const { cartLines, setQty, go, db } = useStore();
  const { tr, bn, money } = useLocale();
  const subtotal = cartLines.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  if (!cartLines.length) return <Shell narrow><EmptyBox icon="shoppingCart" title={tr("Your cart is empty", "কার্ট খালি")} action={<A to="products" className={btn}>{tr("Start shopping", "কেনাকাটা শুরু করুন")}</A>} /></Shell>;
  return (
    <Shell>
      <H1>{tr("Your cart", "আপনার কার্ট")}</H1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <ul className="divide-y divide-black/5 rounded-[var(--sf-radius)] bg-white">
          {cartLines.map(l => {
            const parent = l.product?.parentId ? db.products.find(x => x.id === l.product!.parentId) : l.product;
            return (
              <li key={l.item.productId} className="flex gap-4 p-4">
                <span className="h-20 w-20 shrink-0 overflow-hidden rounded-[var(--sf-radius)]">{parent && <ProductImage p={parent} />}</span>
                <div className="min-w-0 flex-1">
                  {parent ? <A to={`p/${parent.online.slug}`} className="font-semibold hover:underline">{pName(parent, bn)}</A> : <span className="font-semibold">{tr("Removed item", "সরানো পণ্য")}</span>}
                  {l.product?.attributes && <div className="text-[0.82em] text-neutral-500">{Object.values(l.product.attributes).join(" / ")}</div>}
                  <div className="text-[0.9em]">{money(l.unitPrice)}{l.item.price !== l.unitPrice && <span className="ml-2 text-neutral-400 line-through">{money(l.item.price)}</span>}</div>
                  {l.issue && <div className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">{l.issue === "unavailable" ? tr("No longer available: remove it to continue", "আর পাওয়া যাচ্ছে না: সরিয়ে দিন") : l.issue === "reduced" ? tr(`Only ${l.max} left: quantity lowered`, `মাত্র ${l.max}টি আছে`) : tr("The price has changed", "দাম বদলেছে")}</div>}
                  <div className="mt-2 flex items-center gap-3"><QtyStepper value={Math.max(1, l.qty)} max={Math.max(1, l.max)} onChange={n => setQty(l.item.productId, n)} /><button className="text-[0.82em] text-neutral-500 underline" onClick={() => setQty(l.item.productId, 0)}>{tr("Remove", "সরান")}</button></div>
                </div>
                <div className="text-right font-semibold">{money(l.unitPrice * l.qty)}</div>
              </li>
            );
          })}
        </ul>
        <div className="h-fit space-y-3 rounded-[var(--sf-radius)] bg-white p-5">
          <div className="flex justify-between font-semibold"><span>{tr("Subtotal", "সাবটোটাল")}</span><span>{money(subtotal)}</span></div>
          <p className="text-[0.8em] text-neutral-500">{tr("Delivery and discounts are worked out at checkout.", "ডেলিভারি ও ছাড় চেকআউটে হিসাব হবে।")}</p>
          <button className={`${btn} w-full`} disabled={cartLines.some(l => l.issue === "unavailable")} onClick={() => go("checkout")}>{tr("Checkout", "চেকআউট")}</button>
          <A to="products" className="block text-center text-[0.85em] underline">{tr("Continue shopping", "আরও কিনুন")}</A>
        </div>
      </div>
    </Shell>
  );
}

// ── checkout ────────────────────────────────────────────────────────────────────
type Otp = { code: string; phone: string; verified: boolean } | null;
export function CheckoutPage() {
  const { db, cartLines, clearCart, go, run, session, tenant } = useStore();
  const { tr, bn, money } = useLocale();
  const { can, limit, planVersion } = useEntitlement();
  const toast = useToast();
  const s = db.store.settings;
  const acc = session ? db.store.customers.find(c => c.phone === session) : null;
  const saved = acc?.addresses[0];
  const [idem] = useState(() => `sf_${tenant.id}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`);
  const [name, setName] = useState(saved?.name ?? "");
  const [phone, setPhone] = useState(saved?.phone ?? session ?? "");
  const [district, setDistrict] = useState(saved?.district ?? "");
  const [upazila, setUpazila] = useState(saved?.upazila ?? "");
  const [line, setLine] = useState(saved?.line ?? "");
  const [note, setNote] = useState("");
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState("");
  const onlineOk = can("storefront.online_payment") && s.checkout.online;
  const [pay, setPay] = useState<PayChoice>(s.checkout.cod ? "cod" : "online");
  const [method, setMethod] = useState<AdvanceMethod>("bkash");
  const [otp, setOtp] = useState<Otp>(null);
  const [otpIn, setOtpIn] = useState("");
  const [busy, setBusy] = useState(false);
  const features = { promotions: can("promo.discount_rules"), coupons: can("promo.coupons"), groups: can("customers.groups"), loyalty: false };
  const quote = useMemo(() => quoteCheckout(db, { lines: cartLines, district, upazila, coupon: applied, features, pay, now: mockNow() }), [db, cartLines, district, upazila, applied, pay]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = normalizePhone(phone);
  const rule = checkoutRule(s, p ? riskFor(db, p, mockNow()) : null, pay);
  const verified = !!otp?.verified && otp.phone === p;
  const lim = limit("limit.orders_month");
  const paused = !lim.unlimited && lim.used >= lim.max && !(planVersion?.overageAllowed ?? false);
  const underMin = !!s.checkout.minOrder && quote.goods < s.checkout.minOrder;
  const valid = name.trim().length >= 2 && !!p && !!district && !!upazila && line.trim().length >= 5 && cartLines.length > 0;

  if (!cartLines.length) return <Shell narrow><EmptyBox icon="shoppingCart" title={tr("Your cart is empty", "কার্ট খালি")} action={<A to="products" className={btn}>{tr("Start shopping", "কেনাকাটা শুরু করুন")}</A>} /></Shell>;
  if (paused) return <Shell narrow><EmptyBox icon="pause" title={tr("Ordering is paused", "অর্ডার নেওয়া বন্ধ আছে")} text={tr("We can't take online orders right now. Message us on WhatsApp and we'll help.", "এই মুহূর্তে অনলাইন অর্ডার নেওয়া যাচ্ছে না। হোয়াটসঅ্যাপে লিখুন।")} action={s.whatsapp ? <a className={btn} href={`https://wa.me/88${s.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp</a> : undefined} /></Shell>;

  const sendOtp = () => {
    if (!p) { toast(tr("Enter a valid mobile number", "সঠিক মোবাইল নম্বর দিন"), "error"); return; }
    const code = mockOtp();
    setOtp({ code, phone: p, verified: false }); setOtpIn("");
    toast(tr(`Demo SMS: your code is ${code}`, `ডেমো এসএমএস: কোড ${code}`), "info");
  };
  const place = () => {
    if (!valid) return;
    setBusy(true);
    try {
      const r = run(d => placeStoreOrderTx(d, {
        idempotencyKey: idem, name: name.trim(), phone, shipTo: { division: divisionOf(district), district, upazila, line: line.trim() }, lines: cartLines, note: note.trim() || undefined,
        coupon: applied || undefined, pay, method: pay === "online" ? method : method === "card" ? "bkash" : method, otpVerified: verified, features, online: onlineOk,
      }, { now: mockNow(), by: "storefront" }, { max: lim.max, unlimited: lim.unlimited, overage: planVersion?.overageAllowed ?? false }));
      const o = r.order;
      if (o.status !== "pending_payment") clearCart();
      go(`order/${o.orderNo}?t=${o.trackToken}`);
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const upazilas = district ? UPAZILAS[district] ?? [] : [];

  return (
    <Shell>
      <H1>{tr("Checkout", "চেকআউট")}</H1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <fieldset className="space-y-3 rounded-[var(--sf-radius)] bg-white p-5">
            <legend className="sr-only">{tr("Contact", "যোগাযোগ")}</legend>
            <h2 className="font-bold">{tr("Your details", "আপনার তথ্য")}</h2>
            <label className="block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
            <label className="block"><Label>{tr("Full name", "পুরো নাম")}</Label><input className={field} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
          </fieldset>
          <fieldset className="space-y-3 rounded-[var(--sf-radius)] bg-white p-5">
            <legend className="sr-only">{tr("Address", "ঠিকানা")}</legend>
            <h2 className="font-bold">{tr("Delivery address", "ডেলিভারি ঠিকানা")}</h2>
            {acc && acc.addresses.length > 1 && (
              <select className={field} aria-label={tr("Saved addresses", "সেভ করা ঠিকানা")} onChange={e => { const a = acc.addresses[Number(e.target.value)]; if (a) { setName(a.name); setPhone(a.phone); setDistrict(a.district); setUpazila(a.upazila); setLine(a.line); } }}>
                {acc.addresses.map((a, i) => <option key={i} value={i}>{a.line}, {a.upazila}, {a.district}</option>)}
              </select>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><Label>{tr("District", "জেলা")}</Label>
                <select className={field} value={district} onChange={e => { setDistrict(e.target.value); setUpazila(""); }}>
                  <option value="">{tr("Choose", "বাছুন")}</option>
                  {Object.values(DIVISIONS).flat().sort().map(d => <option key={d} value={d}>{bn ? DISTRICT_BN[d] ?? d : d}</option>)}
                </select>
              </label>
              <label className="block"><Label>{tr("Upazila / area", "উপজেলা / এলাকা")}</Label>
                {upazilas.length ? (
                  <select className={field} value={upazila} onChange={e => setUpazila(e.target.value)} disabled={!district}>
                    <option value="">{tr("Choose", "বাছুন")}</option>{upazilas.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                ) : <input className={field} value={upazila} onChange={e => setUpazila(e.target.value)} disabled={!district} />}
              </label>
            </div>
            <label className="block"><Label>{tr("House, road, area", "বাসা, রোড, এলাকা")}</Label><input className={field} autoComplete="street-address" value={line} onChange={e => setLine(e.target.value)} /></label>
            {district && <p className="text-[0.82em] text-neutral-600"><Icon name="truck" size={14} className="mr-1 inline" />{bn ? quote.zone.nameBn : quote.zone.name}: {money(quote.deliveryCharge)} · {quote.zone.eta}</p>}
            <label className="block"><Label>{tr("Note for the shop (optional)", "দোকানের জন্য নোট (ঐচ্ছিক)")}</Label><input className={field} value={note} onChange={e => setNote(e.target.value)} /></label>
          </fieldset>
          <fieldset className="space-y-3 rounded-[var(--sf-radius)] bg-white p-5">
            <legend className="sr-only">{tr("Payment", "পেমেন্ট")}</legend>
            <h2 className="font-bold">{tr("Payment", "পেমেন্ট")}</h2>
            {s.checkout.cod && <PayOption on={pay === "cod"} onPick={() => setPay("cod")} title={tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")} sub={tr("Pay the rider when it arrives", "পণ্য হাতে পেয়ে টাকা দিন")} />}
            {s.checkout.cod && onlineOk && <PayOption on={pay === "cod_advance"} onPick={() => setPay("cod_advance")} title={tr("Pay delivery now, rest on delivery", "এখন ডেলিভারি চার্জ, বাকি পরে")} sub={tr(`${money(quote.deliveryCharge)} now by bKash or Nagad`, `এখন বিকাশ/নগদে ${money(quote.deliveryCharge)}`)} />}
            {onlineOk && <PayOption on={pay === "online"} onPick={() => setPay("online")} title={tr("Pay online now", "এখনই অনলাইনে পেমেন্ট")} sub="bKash · Nagad · Card" />}
            {pay !== "cod" && (
              <div className="flex flex-wrap gap-2">{(pay === "online" ? ["bkash", "nagad", "card"] : ["bkash", "nagad"] as AdvanceMethod[]).map(m => <button key={m} onClick={() => setMethod(m as AdvanceMethod)} className={`rounded-full border px-3 py-1.5 text-[0.82em] font-semibold capitalize ${method === m ? "border-[var(--sf-primary)] bg-[var(--sf-primary)] text-white" : "border-black/15"}`}>{m === "bkash" ? "bKash" : m}</button>)}</div>
            )}
            {(rule.otp || rule.advance) && !ruleMet(rule, verified, pay) && (
              <div className="rounded-[var(--sf-radius)] bg-[color-mix(in_srgb,var(--sf-accent)_12%,white)] p-3 text-[0.85em]">
                {rule.reason === "risk" ? tr("To confirm this order, verify your phone number or pay the delivery charge in advance.", "অর্ডারটি নিশ্চিত করতে ফোন যাচাই করুন বা ডেলিভারি চার্জ আগে দিন।")
                  : rule.advance ? tr("This shop asks for the delivery charge in advance.", "এই দোকান ডেলিভারি চার্জ আগে নেয়।") : tr("Verify your phone number to place the order.", "অর্ডার করতে ফোন নম্বর যাচাই করুন।")}
              </div>
            )}
            {rule.otp && !verified && (
              <div className="flex flex-wrap items-end gap-2">
                {otp && otp.phone === p ? (<>
                  <label className="block"><Label>{tr("Code from SMS", "এসএমএসের কোড")}</Label><input className={`${field} w-36 tracking-widest`} inputMode="numeric" maxLength={6} value={otpIn} onChange={e => setOtpIn(e.target.value.replace(/\D/g, ""))} /></label>
                  <button className={btn} onClick={() => { if (otpIn === otp.code) { setOtp({ ...otp, verified: true }); toast(tr("Phone verified", "ফোন যাচাই হয়েছে")); } else toast(tr("That code doesn't match", "কোড মেলেনি"), "error"); }}>{tr("Verify", "যাচাই")}</button>
                  <button className="text-[0.82em] underline" onClick={sendOtp}>{tr("Resend", "আবার পাঠান")}</button>
                </>) : <button className={btn2} disabled={!p} onClick={sendOtp}>{tr("Send code", "কোড পাঠান")}</button>}
              </div>
            )}
            {verified && <p className="flex items-center gap-1.5 text-[0.85em] font-semibold text-emerald-700"><Icon name="checkCircle" size={15} />{tr("Phone verified", "ফোন যাচাই হয়েছে")}</p>}
          </fieldset>
        </div>
        <aside className="h-fit space-y-3 rounded-[var(--sf-radius)] bg-white p-5 lg:sticky lg:top-20">
          <h2 className="font-bold">{tr("Order summary", "অর্ডার সারাংশ")}</h2>
          <ul className="space-y-2 text-[0.88em]">{quote.lines.map(l => <li key={l.productId} className="flex justify-between gap-3"><span className="min-w-0 truncate">{l.name} × {l.qty}</span><span>{money(l.total)}</span></li>)}</ul>
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setApplied(coupon.trim()); }}>
            <input className={field} value={coupon} onChange={e => setCoupon(e.target.value.toUpperCase())} placeholder={tr("Coupon code", "কুপন কোড")} />
            <button className={btn2}>{tr("Apply", "প্রয়োগ")}</button>
          </form>
          {quote.couponOk === false && <p className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">{tr("That coupon can't be used on this order.", "এই অর্ডারে কুপনটি চলবে না।")}</p>}
          <div className="space-y-1.5 border-t border-black/5 pt-3 text-[0.9em]">
            <Row k={tr("Subtotal", "সাবটোটাল")} v={money(quote.subtotal)} />
            {quote.promos.map(x => <Row key={x.id} k={x.name} v={`−${money(x.amount)}`} />)}
            {quote.discount > 0 && !quote.promos.length && <Row k={tr("Discount", "ছাড়")} v={`−${money(quote.discount)}`} />}
            {quote.vat > 0 && <Row k={tr("VAT (included)", "ভ্যাট (অন্তর্ভুক্ত)")} v={money(quote.vat)} />}
            <Row k={tr("Delivery", "ডেলিভারি")} v={district ? money(quote.deliveryCharge) : "—"} />
            <div className="flex justify-between border-t border-black/5 pt-2 text-[1.05em] font-bold"><span>{tr("Total", "মোট")}</span><span>{money(quote.total)}</span></div>
            {quote.payNow > 0 && <><Row k={tr("Pay now", "এখন দিন")} v={money(quote.payNow)} /><Row k={tr("On delivery", "ডেলিভারিতে")} v={money(quote.cod)} /></>}
          </div>
          {underMin && <p className="text-[0.82em] font-semibold text-[var(--sf-accent-ink)]">{tr(`The minimum order is ${money(s.checkout.minOrder!)}`, `সর্বনিম্ন অর্ডার ${money(s.checkout.minOrder!)}`)}</p>}
          <button className={`${btn} w-full`} disabled={!valid || busy || underMin || !ruleMet(rule, verified, pay)} onClick={place}>{quote.payNow > 0 ? tr(`Pay ${money(quote.payNow)}`, `${money(quote.payNow)} পেমেন্ট করুন`) : tr("Place order", "অর্ডার করুন")}</button>
          {!valid && <p className="text-center text-[0.78em] text-neutral-500">{tr("Fill in your name, phone and full address.", "নাম, ফোন ও পুরো ঠিকানা দিন।")}</p>}
        </aside>
      </div>
    </Shell>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="text-neutral-600">{k}</span><span>{v}</span></div>;
function PayOption({ on, onPick, title, sub }: { on: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <button type="button" onClick={onPick} className={`flex w-full items-center gap-3 rounded-[var(--sf-radius)] border p-3 text-left ${on ? "border-[var(--sf-primary)] ring-1 ring-[var(--sf-primary)]" : "border-black/10"}`}>
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[var(--sf-primary)]" : "border-black/20"}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-[var(--sf-primary)]" />}</span>
      <span><span className="block text-[0.92em] font-semibold">{title}</span><span className="block text-[0.8em] text-neutral-500">{sub}</span></span>
    </button>
  );
}

// ── order confirmation (+ the mock payment step) and tracking ──────────────────
export function OrderPage({ orderNo }: { orderNo: string }) {
  const { db, run, clearCart, go } = useStore();
  const { tr, money } = useLocale();
  const toast = useToast();
  const token = params().get("t") ?? "";
  const o = orderByToken(db, orderNo, token);
  if (!o) return <NotFound />;
  const pp = o.status === "pending_payment" ? o.pendingPayment : null;
  const result = (ok: boolean, reason?: string) => {
    try {
      const d = run(x => paymentResultTx(x, o.id, ok ? { ok, trxId: `MOCK${Date.now().toString().slice(-8)}` } : { ok, reason }, { now: mockNow(), by: "storefront" }));
      if (ok) { clearCart(); toast(tr("Payment received", "পেমেন্ট পাওয়া গেছে")); } else toast(tr("Payment didn't go through. Try again.", "পেমেন্ট হয়নি। আবার চেষ্টা করুন।"), "error");
      void d;
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Shell narrow>
      {pp ? (
        <div className="rounded-[var(--sf-radius)] bg-white p-6">
          <H1>{tr("Complete your payment", "পেমেন্ট সম্পন্ন করুন")}</H1>
          <p className="mt-2 text-[0.9em] text-neutral-600">{tr(`Order ${o.orderNo} is held for you until the payment goes through.`, `পেমেন্ট হওয়া পর্যন্ত অর্ডার ${o.orderNo} রাখা আছে।`)}</p>
          <div className="mt-5 rounded-[var(--sf-radius)] border border-dashed border-black/20 p-5 text-center">
            <div className="text-[0.75em] font-semibold uppercase tracking-wide text-neutral-500">{tr("Demo payment gateway", "ডেমো পেমেন্ট গেটওয়ে")} · {pp.method}</div>
            <div className="mt-1 text-[2em] font-black">{money(pp.amount)}</div>
            {pp.attempts > 0 && <p className="text-[0.8em] text-neutral-500">{tr(`${pp.attempts} failed attempt(s)`, `${pp.attempts} বার ব্যর্থ`)}</p>}
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <button className={btn} onClick={() => result(true)}>{tr("Pay (success)", "পেমেন্ট (সফল)")}</button>
              <button className={btn2} onClick={() => result(false, "Declined")}>{tr("Simulate failure", "ব্যর্থ করুন")}</button>
              <button className={btn2} onClick={() => go("cart")}>{tr("Cancel", "বাতিল")}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[var(--sf-radius)] bg-white p-6 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Icon name="checkCircle" size={28} /></span>
          <H1>{o.status === "cancelled" ? tr("Order cancelled", "অর্ডার বাতিল") : tr("Thank you! Your order is placed.", "ধন্যবাদ! অর্ডার হয়েছে।")}</H1>
          <p className="mt-2 text-neutral-600">{tr("Order number", "অর্ডার নম্বর")} <b>{o.orderNo}</b> · {money(o.total)}</p>
          <p className="mt-1 text-[0.85em] text-neutral-500">{tr("We'll call or SMS you to confirm.", "কনফার্ম করতে আমরা কল বা এসএমএস করব।")}</p>
        </div>
      )}
      <OrderDetail o={o} />
    </Shell>
  );
}
function OrderDetail({ o }: { o: Order }) {
  const { tr, bn, money, date } = useLocale();
  return (
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      <div className="rounded-[var(--sf-radius)] bg-white p-5">
        <h2 className="mb-3 font-bold">{tr("Status", "অবস্থা")}</h2>
        <ol className="space-y-3">{publicTimeline(o).map(s => <li key={s.key} className="flex gap-3"><span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${s.done ? "bg-[var(--sf-primary)]" : "border-2 border-black/15"}`} /><span><span className={`block text-[0.9em] ${s.done ? "font-semibold" : "text-neutral-500"}`}>{bn ? s.bn : s.en}</span>{s.at && <span className="block text-[0.75em] text-neutral-500">{date(s.at, true)}</span>}</span></li>)}</ol>
      </div>
      <div className="rounded-[var(--sf-radius)] bg-white p-5 text-[0.9em]">
        <h2 className="mb-3 font-bold">{tr("Items", "পণ্য")}</h2>
        <ul className="space-y-1.5">{o.items.map(l => <li key={l.productId} className="flex justify-between gap-3"><span className="min-w-0 truncate">{l.nameSnapshot} × {l.qty}</span><span>{money(l.total)}</span></li>)}</ul>
        <div className="mt-3 space-y-1 border-t border-black/5 pt-3"><Row k={tr("Delivery", "ডেলিভারি")} v={money(o.deliveryCharge)} /><div className="flex justify-between font-bold"><span>{tr("Total", "মোট")}</span><span>{money(o.total)}</span></div>{o.payment.advance > 0 && <Row k={tr("Paid", "পরিশোধিত")} v={money(o.payment.advance)} />}<Row k={tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")} v={money(o.payment.codAmount)} /></div>
        <p className="mt-3 text-neutral-600">{o.shipTo.name} · {o.shipTo.phone}<br />{o.shipTo.line}, {o.shipTo.upazila}, {o.shipTo.district}</p>
      </div>
    </div>
  );
}

export function TrackPage() {
  const { db } = useStore();
  const { tr } = useLocale();
  const [phone, setPhone] = useState("");
  const [no, setNo] = useState(params().get("o") ?? "");
  const [res, setRes] = useState<Order | null | undefined>(undefined);
  return (
    <Shell narrow>
      <H1>{tr("Track your order", "অর্ডার ট্র্যাক করুন")}</H1>
      <form className="mt-5 grid gap-3 rounded-[var(--sf-radius)] bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); setRes(trackOrder(db, phone, no)); }}>
        <label className="block"><Label>{tr("Order number", "অর্ডার নম্বর")}</Label><input className={field} value={no} onChange={e => setNo(e.target.value)} placeholder="ORD-…" /></label>
        <label className="block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
        <button className={btn}>{tr("Track", "ট্র্যাক")}</button>
      </form>
      {res === null && <p className="mt-4 rounded-[var(--sf-radius)] bg-white p-4 text-center text-[0.9em] text-neutral-600">{tr("We couldn't find an order with that number and phone.", "এই নম্বর ও ফোনে কোনো অর্ডার পাওয়া যায়নি।")}</p>}
      {res && <OrderDetail o={res} />}
    </Shell>
  );
}

// ── account ─────────────────────────────────────────────────────────────────────
export function AccountPage() {
  const { db, session, setSession, run } = useStore();
  const { tr, bn, money, date, num } = useLocale();
  const { can } = useEntitlement();
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState<Otp>(null);
  const [code, setCode] = useState("");
  const [tab, setTab] = useState<"orders" | "addresses" | "wishlist">("orders");
  if (!can("storefront.customer_accounts") || !db.store.settings.accounts) return <NotFound />;
  const acc = session ? db.store.customers.find(c => c.phone === session) : null;
  if (!acc) {
    const p = normalizePhone(phone);
    return (
      <Shell narrow>
        <div className="mx-auto max-w-sm rounded-[var(--sf-radius)] bg-white p-6">
          <H1>{tr("Sign in", "সাইন ইন")}</H1>
          <p className="mt-1 text-[0.88em] text-neutral-600">{tr("We'll send a code to your mobile. No password needed.", "আপনার মোবাইলে কোড পাঠাব। পাসওয়ার্ড লাগবে না।")}</p>
          <label className="mt-4 block"><Label>{tr("Mobile number", "মোবাইল নম্বর")}</Label><input className={field} inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></label>
          {otp && otp.phone === p ? (
            <>
              <label className="mt-3 block"><Label>{tr("Code from SMS", "এসএমএসের কোড")}</Label><input className={`${field} tracking-widest`} inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} /></label>
              <button className={`${btn} mt-4 w-full`} onClick={() => {
                if (code !== otp.code) { toast(tr("That code doesn't match", "কোড মেলেনি"), "error"); return; }
                try { run(d => storeLoginTx(d, otp.phone, { now: mockNow(), by: "storefront" })); setSession(otp.phone); } catch (e) { toast(errorText(e), "error"); }
              }}>{tr("Sign in", "সাইন ইন")}</button>
            </>
          ) : (
            <button className={`${btn} mt-4 w-full`} disabled={!p} onClick={() => { const c = mockOtp(); setOtp({ code: c, phone: p!, verified: false }); toast(tr(`Demo SMS: your code is ${c}`, `ডেমো এসএমএস: কোড ${c}`), "info"); }}>{tr("Send code", "কোড পাঠান")}</button>
          )}
        </div>
      </Shell>
    );
  }
  const orders = accountOrders(db, acc.phone);
  const cust = acc.customerId ? db.customers.find(c => c.id === acc.customerId) : null;
  const wish = acc.wishlist.map(id => visibleProducts(db).find(p => p.id === id)).filter(Boolean) as Product[];
  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><H1>{(cust ? (bn && cust.nameBn ? cust.nameBn : cust.nameEn) : null) ?? tr("My account", "আমার অ্যাকাউন্ট")}</H1><p className="text-[0.88em] text-neutral-500">{acc.phone}{cust && cust.loyaltyPoints > 0 ? ` · ${tr(`${num(cust.loyaltyPoints)} points`, `${num(cust.loyaltyPoints)} পয়েন্ট`)}` : ""}</p></div>
        <button className={btn2} onClick={() => setSession(null)}>{tr("Sign out", "সাইন আউট")}</button>
      </div>
      <div className="mt-5 flex gap-1 border-b border-black/10">{(["orders", "addresses", "wishlist"] as const).map(t => <button key={t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-3 py-2 text-[0.9em] font-semibold ${tab === t ? "border-[var(--sf-primary)]" : "border-transparent text-neutral-500"}`}>{t === "orders" ? tr("Orders", "অর্ডার") : t === "addresses" ? tr("Addresses", "ঠিকানা") : tr("Wishlist", "পছন্দ")}</button>)}</div>
      <div className="mt-5">
        {tab === "orders" && (orders.length ? (
          <ul className="divide-y divide-black/5 rounded-[var(--sf-radius)] bg-white">{orders.map(o => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span><span className="block font-semibold">{o.orderNo}</span><span className="text-[0.8em] text-neutral-500">{date(o.createdAt)} · {o.items.length} {tr("items", "পণ্য")}</span></span>
              <span className="text-right"><span className="block font-semibold">{money(o.total)}</span><span className="text-[0.8em] text-neutral-500">{(publicTimeline(o).filter(s => s.done).pop() ?? publicTimeline(o)[0])[bn ? "bn" : "en"]}</span></span>
              {o.trackToken && <A to={`order/${o.orderNo}?t=${o.trackToken}`} className="text-[0.85em] font-semibold underline">{tr("Details", "বিস্তারিত")}</A>}
            </li>
          ))}</ul>
        ) : <EmptyBox icon="orders" title={tr("No orders yet", "এখনো অর্ডার নেই")} action={<A to="products" className={btn}>{tr("Start shopping", "কেনাকাটা শুরু করুন")}</A>} />)}
        {tab === "addresses" && (acc.addresses.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">{acc.addresses.map((a, i) => <li key={i} className="flex justify-between gap-3 rounded-[var(--sf-radius)] bg-white p-4 text-[0.9em]"><span>{a.name} · {a.phone}<br />{a.line}, {a.upazila}, {a.district}</span><button aria-label={tr("Remove", "সরান")} onClick={() => run(d => removeAddressTx(d, acc.phone, i))}><Icon name="trash" size={16} /></button></li>)}</ul>
        ) : <EmptyBox icon="mapPin" title={tr("No saved addresses", "সেভ করা ঠিকানা নেই")} text={tr("Addresses you order to are saved here.", "যে ঠিকানায় অর্ডার করবেন তা এখানে থাকবে।")} />)}
        {tab === "wishlist" && (wish.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{wish.map(p => <ProductCard key={p.id} p={p} />)}</div> : <EmptyBox icon="star" title={tr("Your wishlist is empty", "পছন্দের তালিকা খালি")} />)}
      </div>
    </Shell>
  );
}

// ── custom pages, policies, closed and not-found ────────────────────────────────
export function CustomPage({ slug }: { slug: string }) {
  const { db } = useStore();
  const { bn } = useLocale();
  const pg = db.store.pages.find(p => p.slug === slug && p.published);
  if (!pg) return <NotFound />;
  return <Shell narrow><H1>{bn && pg.titleBn ? pg.titleBn : pg.title}</H1><div className="mt-5 whitespace-pre-line leading-relaxed text-neutral-700">{pg.body}</div></Shell>;
}
const POLICY_TITLE: Record<PolicyKind, [string, string]> = { shipping: ["Shipping policy", "ডেলিভারি নীতি"], returns: ["Returns & refunds", "ফেরত ও রিফান্ড"], privacy: ["Privacy policy", "গোপনীয়তা নীতি"], terms: ["Terms of service", "শর্তাবলি"] };
export function PolicyPage({ kind }: { kind: string }) {
  const { db } = useStore();
  const { tr } = useLocale();
  const k = kind as PolicyKind;
  if (!POLICY_TITLE[k]) return <NotFound />;
  return <Shell narrow><H1>{tr(...POLICY_TITLE[k])}</H1><div className="mt-5 whitespace-pre-line leading-relaxed text-neutral-700">{db.store.settings.policies[k] || tr("This policy hasn't been written yet.", "এই নীতি এখনো লেখা হয়নি।")}</div></Shell>;
}
export function NotFound() {
  const { tr } = useLocale();
  return <Shell narrow><EmptyBox icon="search" title={tr("Page not found", "পাতা পাওয়া যায়নি")} action={<A to="" className={btn}>{tr("Go to the home page", "হোমে যান")}</A>} /></Shell>;
}
export function EmptyBox({ icon, title, text, action }: { icon: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-[var(--sf-radius)] bg-white p-10 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name={icon} size={24} /></span>
      <h1 className="mt-4 text-[1.2em] font-bold">{title}</h1>
      {text && <p className="mx-auto mt-1 max-w-sm text-[0.9em] text-neutral-600">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
