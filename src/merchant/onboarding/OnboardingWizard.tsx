// First sign-in setup wizard (docs/phase-C §3.1): 7 steps, full screen, phone friendly.
// The draft survives a refresh (localStorage); Finish writes everything in one shop transaction.
import { useEffect, useMemo, useRef, useState } from "react";
import { inviteMemberTx } from "../../data/shop/team";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { DIVISIONS, UPAZILAS } from "../../data/bdAddress";
import { mockNow, mockStore } from "../../data/mock/store";
import type { Vertical } from "../../data/types";
import { errorText, useShopRun } from "../../data/shop/actions";
import { saveProductTx, slugify, type ProductInput } from "../../data/shop/core";
import { addCatalog, sampleCatalog } from "../../data/shop/seed";
import { useShop } from "../../data/shop/store";
import type { Sale, ShopDb, ShopSettings } from "../../data/shop/types";
import { DevEngineLogo } from "../../marketing/brand";
import Button from "../../ui/Button";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { downloadCsv } from "../../workspace/export";
import { parseCsv } from "../products/csv";
import { ReceiptView } from "../sales/Receipt";

type QuickRow = { name: string; price: string; stock: string };
type Invite = { phone: string; role: "manager" | "cashier" | "stock" };
type Draft = {
  step: number; vertical: Vertical; settings: ShopSettings;
  products: "quick" | "import" | "sample"; quick: QuickRow[]; imported: QuickRow[]; invites: Invite[];
};

const VERTICALS: { id: Vertical; en: string; bn: string; icon: string; hintEn: string; hintBn: string }[] = [
  { id: "electronics", en: "Electronics & mobile", bn: "ইলেকট্রনিক্স ও মোবাইল", icon: "phone", hintEn: "IMEI/serials, warranty", hintBn: "IMEI/সিরিয়াল, ওয়ারেন্টি" },
  { id: "fashion", en: "Fashion & clothing", bn: "ফ্যাশন ও পোশাক", icon: "tag", hintEn: "Sizes and colours", hintBn: "সাইজ ও রং" },
  { id: "pharmacy", en: "Pharmacy", bn: "ফার্মেসি", icon: "shield", hintEn: "Batches and expiry", hintBn: "ব্যাচ ও মেয়াদ" },
  { id: "grocery", en: "Grocery / super shop", bn: "মুদি / সুপার শপ", icon: "shoppingCart", hintEn: "Weighed items, fast checkout", hintBn: "ওজনের পণ্য, দ্রুত বিক্রি" },
  { id: "wholesale", en: "Wholesale", bn: "পাইকারি", icon: "truck", hintEn: "Dealer prices, credit", hintBn: "ডিলার দাম, বাকি" },
  { id: "general", en: "General store", bn: "সাধারণ দোকান", icon: "store", hintEn: "Anything else", hintBn: "অন্যান্য" },
];
const STEPS: [string, string][] = [["Business type", "ব্যবসার ধরন"], ["Store", "দোকান"], ["Tax", "ভ্যাট"], ["First products", "প্রথম পণ্য"], ["Team", "টিম"], ["Payments", "পেমেন্ট"], ["Receipt", "রসিদ"]];
const tk = (s: string) => Math.round((Number(toAsciiDigits(s).replace(/[^0-9.]/g, "")) || 0) * 100);
const BD_PHONE = /^(\+?880|0)1[3-9]\d{8}$/;

export default function OnboardingWizard() {
  const { tr, bn, money, num } = useLocale();
  const { tenant, limit } = useEntitlement();
  const db = useShop(d => d);
  const run = useShopRun();
  const toast = useToast();
  const key = `devengine_onboarding_draft_${tenant.id}`;
  const [d, setD] = useState<Draft>(() => {
    try { const saved = localStorage.getItem(key); if (saved) return JSON.parse(saved) as Draft; } catch { /* ignore */ }
    return { step: Math.min(db.onboarding.step, 6), vertical: tenant.vertical, settings: db.settings, products: "sample", quick: [0, 1, 2].map(() => ({ name: "", price: "", stock: "" })), imported: [], invites: [{ phone: "", role: "cashier" }] };
  });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(d)); }, [d, key]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const s = d.settings;
  const set = (p: Partial<ShopSettings>) => setD(x => ({ ...x, settings: { ...x.settings, ...p } }));
  const sample = useMemo(() => sampleCatalog({ ...tenant, vertical: d.vertical }), [tenant, d.vertical]);
  const maxProducts = limit("limit.products");

  const validate = (step: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (step === 1) {
      if (!s.nameEn.trim()) e.nameEn = tr("Enter the shop name", "দোকানের নাম দিন");
      if (s.phone && !BD_PHONE.test(s.phone.replace(/[\s-]/g, ""))) e.phone = tr("Enter a Bangladesh mobile number", "বাংলাদেশি মোবাইল নম্বর দিন");
      if (!s.address.district) e.district = tr("Choose a district", "জেলা বাছুন");
    }
    if (step === 2 && s.vat.status === "vat" && !/^\d{9}(\d{4})?$/.test(s.vat.bin ?? "")) e.bin = tr("BIN is 9 or 13 digits", "BIN ৯ বা ১৩ সংখ্যার");
    if (step === 3 && d.products === "quick") {
      const filled = d.quick.filter(r => r.name.trim());
      if (!filled.length) e.quick = tr("Add at least one product, or pick another option", "অন্তত একটি পণ্য যোগ করুন");
      if (filled.some(r => tk(r.price) <= 0)) e.quick = tr("Each product needs a price", "প্রতিটি পণ্যের দাম দিন");
    }
    if (step === 3 && d.products === "import" && !d.imported.length) e.quick = tr("Choose a CSV file first", "আগে CSV ফাইল বাছুন");
    if (step === 4 && d.invites.some(i => i.phone && !BD_PHONE.test(i.phone))) e.invites = tr("Check the phone numbers", "ফোন নম্বর যাচাই করুন");
    if (step === 5 && (s.payments.bkash || s.payments.nagad || s.payments.rocket || s.payments.upay) && !BD_PHONE.test(s.payments.walletNumber)) e.wallet = tr("Enter the merchant wallet number", "মার্চেন্ট ওয়ালেট নম্বর দিন");
    return e;
  };
  const goTo = (n: number) => {
    setD(x => ({ ...x, step: n }));
    run(x => ({ ...x, onboarding: { ...x.onboarding, step: n } }));
    top.current?.scrollTo({ top: 0 });
  };
  const next = () => {
    const e = validate(d.step);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (d.step < 6) goTo(d.step + 1); else finish();
  };

  const finish = () => {
    setSaving(true);
    try {
      const t = { ...tenant, vertical: d.vertical };
      run((db0, ctx) => {
        let x: ShopDb = { ...db0, vertical: d.vertical };
        const rows = d.products === "quick" ? d.quick.filter(r => r.name.trim()) : d.products === "import" ? d.imported : [];
        if (d.products === "sample") x = addCatalog(x, t, sample, ctx.now);
        rows.forEach((r, i) => {
          const input: ProductInput = {
            kind: "standard", nameEn: r.name.trim(), sku: `P-${String(x.products.length + 1).padStart(4, "0")}`, unitId: "u_pc", trackStock: true, tracking: "none",
            vatRate: s.vat.defaultRate, sdRate: 0, priceIncludesVat: s.vat.pricesIncludeVat, cost: Math.round(tk(r.price) * 0.8), price: tk(r.price), reorderLevel: 3,
            online: { published: true, slug: slugify(r.name) },
          };
          const stock = Number(toAsciiDigits(r.stock)) || 0;
          x = saveProductTx(x, input, ctx, { maxProducts: maxProducts.unlimited ? undefined : maxProducts.max, opening: stock > 0 ? [{ branchId: x.branchIds[0], qty: stock }] : undefined }).db;
          void i;
        });
        // invited staff join the team as "invited" members (they set their PIN from the invite link)
        const ROLE = { manager: "role_manager", cashier: "role_cashier", stock: "role_inventory" } as const;
        for (const iv of d.invites.filter(i => i.phone)) {
          try { x = inviteMemberTx(x, { name: iv.phone, phone: iv.phone, roleId: ROLE[iv.role], branchIds: [] }, ctx, { maxStaff: -1 }); } catch { /* duplicate number: already on the team */ }
        }
        return {
          ...x, settings: { ...s, receipt: { ...s.receipt, showVatBreakdown: s.vat.status === "vat" } },
          invites: [...x.invites, ...d.invites.filter(i => i.phone).map(i => ({ ...i, at: ctx.now.toISOString() }))],
          onboarding: { ...x.onboarding, done: true, step: 7, firstProducts: d.products },
        };
      });
      mockStore.updateTenant(tenant.slug, tt => ({ ...tt, vertical: d.vertical, name: s.nameEn || tt.name, nameBn: s.nameBn || tt.nameBn }));
      localStorage.removeItem(key);
      toast(tr("Your shop is ready", "আপনার দোকান প্রস্তুত"));
    } catch (e) {
      toast(errorText(e), "error");
      setSaving(false);
    }
  };

  // receipt preview: two items from the chosen products
  const previewDb = useMemo(() => {
    const items = d.products === "sample" ? sample.defs.slice(0, 2).map(x => ({ name: x.nameEn, price: x.price })) : (d.products === "quick" ? d.quick : d.imported).filter(r => r.name.trim()).slice(0, 2).map(r => ({ name: r.name, price: tk(r.price) }));
    const lines = (items.length ? items : [{ name: tr("Sample item", "নমুনা পণ্য"), price: 25000 }]).map((it, i) => ({ productId: `pv${i}`, nameSnapshot: it.name, qty: i + 1, unitId: "u_pc", unitPrice: it.price, discount: 0, cartDiscount: 0, vatRate: s.vat.defaultRate, vatAmount: s.vat.status === "vat" ? Math.round((it.price * (i + 1) * s.vat.defaultRate) / (100 + s.vat.defaultRate)) : 0, sdAmount: 0, total: it.price * (i + 1), costSnapshot: 0 }));
    const total = lines.reduce((a, l) => a + l.total, 0);
    const sale: Sale = { id: "preview", invoiceNo: "BR1-2026-000001", branchId: tenant.branches[0]?.id ?? "", registerId: "r1", cashierId: "owner", customerId: null, lines, subtotal: total, discountTotal: 0, vatTotal: lines.reduce((a, l) => a + l.vatAmount, 0), sdTotal: 0, rounding: 0, total, payments: [{ method: "cash", amount: total, tendered: Math.ceil(total / 50000) * 50000, change: Math.ceil(total / 50000) * 50000 - total }], status: "completed", createdAt: mockNow().toISOString(), idempotencyKey: "preview" };
    return { sale, db: { products: [], customers: [], serials: [], units: db.units } };
  }, [d.products, d.quick, d.imported, sample, s.vat, tenant.branches, db.units, tr]);

  const stepTitle = STEPS[d.step];
  const pct = Math.round(((d.step + 1) / STEPS.length) * 100);

  return (
    <div className="flex h-[100dvh] bg-white text-black">
      {/* step rail (laptop+) */}
      <aside className="hidden w-[300px] shrink-0 flex-col bg-[#0a0a0a] p-7 text-white lg:flex">
        <DevEngineLogo tone="light" className="w-[150px]" />
        <div className="mt-10 text-[12px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{tr("Set up your shop", "দোকান সেটআপ")}</div>
        <ol className="mt-4 space-y-1">
          {STEPS.map(([en, bnl], i) => {
            const done = i < d.step, on = i === d.step;
            return (
              <li key={en}>
                <button onClick={() => i < d.step && goTo(i)} disabled={i > d.step} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] ${on ? "bg-white/10 font-semibold" : done ? "text-neutral-300 hover:bg-white/5" : "text-neutral-500"}`}>
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold ${done ? "bg-brand text-black" : on ? "bg-white text-black" : "bg-white/10"}`}>{done ? <Icon name="check" size={14} stroke={2.6} /> : num(i + 1)}</span>
                  {bn ? bnl : en}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-auto text-[12.5px] leading-relaxed text-neutral-500">{tr("You can change all of this later in Settings.", "পরে সেটিংসে সব পরিবর্তন করা যাবে।")}</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* phone/tablet progress */}
        <div className="shrink-0 border-b border-neutral-100 px-4 py-3 sm:px-8 lg:hidden">
          <div className="flex items-center justify-between text-[12.5px] font-semibold text-neutral-600">
            <DevEngineLogo tone="dark" className="w-[110px]" />
            <span>{tr("Step {n} of {t}", "ধাপ {n}/{t}", { n: num(d.step + 1), t: num(STEPS.length) })}</span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-black transition-all" style={{ width: `${pct}%` }} /></div>
        </div>

        <div ref={top} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-8 sm:py-10">
            <div className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">{tr("Step {n}", "ধাপ {n}", { n: num(d.step + 1) })}</div>
            <h1 className="mt-1 text-[26px] font-bold tracking-tight sm:text-[30px]">{bn ? stepTitle[1] : stepTitle[0]}</h1>

            {d.step === 0 && (
              <div className="mt-6">
                <p className="text-[14px] text-neutral-600">{tr("This sets the product fields you see first. You can sell anything in any type.", "এটি প্রথমে কোন পণ্যের ঘর দেখাবেন তা ঠিক করে।")}</p>
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {VERTICALS.map(v => {
                    const on = d.vertical === v.id;
                    return (
                      <button key={v.id} onClick={() => setD(x => ({ ...x, vertical: v.id }))} aria-pressed={on}
                        className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${on ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${on ? "bg-brand text-black" : "bg-neutral-100"}`}><Icon name={v.icon} size={20} /></span>
                        <span><span className="block text-[15px] font-semibold">{bn ? v.bn : v.en}</span><span className={`block text-[12.5px] ${on ? "text-neutral-400" : "text-neutral-500"}`}>{bn ? v.hintBn : v.hintEn}</span></span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {d.step === 1 && (
              <div className="mt-6 space-y-4">
                <div className="flex items-center gap-4">
                  <label className="flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 hover:border-black">
                    {s.logo ? <img src={s.logo} alt="" className="h-full w-full object-cover" /> : <Icon name="plus" size={20} className="text-neutral-500" />}
                    <input type="file" accept="image/*" className="sr-only" aria-label={tr("Logo", "লোগো")} onChange={e => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => set({ logo: String(r.result) }); r.readAsDataURL(f); }} />
                  </label>
                  <div className="text-[13px] text-neutral-600"><div className="font-semibold text-black">{tr("Shop logo", "দোকানের লোগো")}</div>{tr("Square image. Shown on receipts and the online store.", "বর্গাকার ছবি। রসিদ ও অনলাইন স্টোরে দেখাবে।")}</div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput label={tr("Shop name (English)", "দোকানের নাম (ইংরেজি)")} value={s.nameEn} onChange={e => set({ nameEn: e.target.value })} error={errors.nameEn} />
                  <TextInput label={tr("Shop name (Bangla)", "দোকানের নাম (বাংলা)")} value={s.nameBn} onChange={e => set({ nameBn: e.target.value })} />
                  <TextInput label={tr("Phone", "ফোন")} inputMode="tel" value={s.phone} onChange={e => set({ phone: toAsciiDigits(e.target.value) })} placeholder="01XXXXXXXXX" error={errors.phone} />
                  <TextInput label={tr("Opening hours", "খোলার সময়")} value={s.hours} onChange={e => set({ hours: e.target.value })} />
                  <Select label={tr("Division", "বিভাগ")} value={s.address.division} onChange={v => set({ address: { division: v, district: "", upazila: "", area: s.address.area } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...Object.keys(DIVISIONS).map(x => ({ value: x, label: x }))]} />
                  <div>
                    <Select label={tr("District", "জেলা")} value={s.address.district} onChange={v => set({ address: { ...s.address, district: v, upazila: "" } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...(DIVISIONS[s.address.division] ?? []).map(x => ({ value: x, label: x }))]} />
                    {errors.district && <p className="mt-1 text-[12.5px] text-red-600">{errors.district}</p>}
                  </div>
                  {UPAZILAS[s.address.district] ? (
                    <Select label={tr("Upazila / thana", "উপজেলা / থানা")} value={s.address.upazila} onChange={v => set({ address: { ...s.address, upazila: v } })} options={[{ value: "", label: tr("Choose…", "বাছুন…") }, ...UPAZILAS[s.address.district].map(x => ({ value: x, label: x }))]} />
                  ) : (
                    <TextInput label={tr("Upazila / thana", "উপজেলা / থানা")} value={s.address.upazila} onChange={e => set({ address: { ...s.address, upazila: e.target.value } })} />
                  )}
                  <TextInput label={tr("Area, road, market", "এলাকা, রোড, মার্কেট")} value={s.address.area} onChange={e => set({ address: { ...s.address, area: e.target.value } })} />
                </div>
              </div>
            )}

            {d.step === 2 && (
              <div className="mt-6 space-y-4">
                <p className="text-[14px] text-neutral-600">{tr("Not sure? Choose \"Not registered\" and change it later.", "নিশ্চিত না হলে \"নিবন্ধিত নয়\" বাছুন, পরে বদলানো যাবে।")}</p>
                <div className="space-y-2.5">
                  {([["none", "Not registered", "নিবন্ধিত নয়", "No VAT on receipts", "রসিদে ভ্যাট নেই", 0], ["turnover", "Turnover tax", "টার্নওভার কর", "4% on turnover, no VAT lines", "টার্নওভারে ৪%", 0], ["vat", "VAT registered (BIN)", "ভ্যাট নিবন্ধিত (BIN)", "15% VAT, Mushak-6.3 receipts", "১৫% ভ্যাট, মূসক-৬.৩ রসিদ", 15]] as const).map(([id, en, bnl, hEn, hBn, rate]) => {
                    const on = s.vat.status === id;
                    return (
                      <button key={id} onClick={() => set({ vat: { ...s.vat, status: id, defaultRate: rate } })} aria-pressed={on} className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left ${on ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-black"}`}>
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${on ? "border-black" : "border-neutral-300"}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-black" />}</span>
                        <span><span className="block text-[14.5px] font-semibold">{bn ? bnl : en}</span><span className="block text-[12.5px] text-neutral-500">{bn ? hBn : hEn}</span></span>
                      </button>
                    );
                  })}
                </div>
                {s.vat.status === "vat" && <TextInput label="BIN" inputMode="numeric" value={s.vat.bin ?? ""} onChange={e => set({ vat: { ...s.vat, bin: toAsciiDigits(e.target.value).replace(/\D/g, "").slice(0, 13) } })} placeholder="0000000000000" error={errors.bin} />}
                <Toggle checked={s.vat.pricesIncludeVat} onChange={v => set({ vat: { ...s.vat, pricesIncludeVat: v } })} label={tr("Prices include VAT", "দামে ভ্যাট অন্তর্ভুক্ত")} description={tr("Most shops in Bangladesh show the final price on the shelf.", "বেশিরভাগ দোকান তাকে চূড়ান্ত দাম দেখায়।")} />
              </div>
            )}

            {d.step === 3 && (
              <div className="mt-6 space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  {([["quick", "Add 3 quickly", "দ্রুত ৩টি", "plus"], ["import", "Import CSV", "CSV ইমপোর্ট", "arrowUp"], ["sample", "Sample catalogue", "নমুনা ক্যাটালগ", "sparkle"]] as const).map(([id, en, bnl, ic]) => {
                    const on = d.products === id;
                    return <button key={id} onClick={() => setD(x => ({ ...x, products: id }))} aria-pressed={on} className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3.5 text-center text-[13px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}><Icon name={ic} size={18} className={on ? "text-brand" : ""} />{bn ? bnl : en}</button>;
                  })}
                </div>
                {d.products === "quick" && (
                  <div className="space-y-2">
                    <div className="hidden grid-cols-[1fr_120px_90px] gap-2 px-1 text-[12px] font-semibold text-neutral-500 sm:grid"><span>{tr("Name", "নাম")}</span><span>{tr("Price (৳)", "দাম (৳)")}</span><span>{tr("Stock", "স্টক")}</span></div>
                    {d.quick.map((r, i) => (
                      <div key={i} className="grid grid-cols-[1fr_1fr] gap-2 rounded-2xl border border-neutral-200 p-2.5 sm:grid-cols-[1fr_120px_90px] sm:border-0 sm:p-0">
                        <input aria-label={tr("Name", "নাম")} placeholder={tr("Product name", "পণ্যের নাম")} value={r.name} onChange={e => setD(x => ({ ...x, quick: x.quick.map((q, j) => (j === i ? { ...q, name: e.target.value } : q)) }))} className="col-span-2 h-11 rounded-xl border border-neutral-200 px-3 text-[14px] focus:border-black focus:outline-none sm:col-span-1" />
                        <input aria-label={tr("Price", "দাম")} inputMode="decimal" placeholder="৳" value={r.price} onChange={e => setD(x => ({ ...x, quick: x.quick.map((q, j) => (j === i ? { ...q, price: toAsciiDigits(e.target.value) } : q)) }))} className="h-11 rounded-xl border border-neutral-200 px-3 text-[14px] focus:border-black focus:outline-none" />
                        <input aria-label={tr("Stock", "স্টক")} inputMode="numeric" placeholder="0" value={r.stock} onChange={e => setD(x => ({ ...x, quick: x.quick.map((q, j) => (j === i ? { ...q, stock: toAsciiDigits(e.target.value).replace(/\D/g, "") } : q)) }))} className="h-11 rounded-xl border border-neutral-200 px-3 text-[14px] focus:border-black focus:outline-none" />
                      </div>
                    ))}
                    {d.quick.length < 6 && <button onClick={() => setD(x => ({ ...x, quick: [...x.quick, { name: "", price: "", stock: "" }] }))} className="text-[13px] font-semibold underline underline-offset-4">{tr("+ Add another", "+ আরেকটি")}</button>}
                  </div>
                )}
                {d.products === "import" && (
                  <div className="space-y-3 rounded-2xl border border-neutral-200 p-4">
                    <p className="text-[13.5px] text-neutral-600">{tr("Columns: name, price, stock. The full importer (with column mapping) is in Products → Import.", "কলাম: name, price, stock। পূর্ণ ইমপোর্টার পণ্য → ইমপোর্টে।")}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" icon="arrowDown" onClick={() => downloadCsv("products-template.csv", [["name", "price", "stock"], ["Example item", 250, 10]])}>{tr("Download template", "টেমপ্লেট ডাউনলোড")}</Button>
                      <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-black px-4 text-[13.5px] font-semibold text-white hover:bg-neutral-800">
                        <Icon name="arrowUp" size={15} />{tr("Choose CSV", "CSV বাছুন")}
                        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async e => {
                          const f = e.target.files?.[0]; if (!f) return;
                          const rows = parseCsv(await f.text());
                          const head = rows[0]?.map(h => h.trim().toLowerCase()) ?? [];
                          const ni = head.indexOf("name"), pi = head.indexOf("price"), si = head.indexOf("stock");
                          const list = rows.slice(1).filter(r => r[ni >= 0 ? ni : 0]?.trim()).map(r => ({ name: r[ni >= 0 ? ni : 0].trim(), price: r[pi >= 0 ? pi : 1] ?? "", stock: r[si >= 0 ? si : 2] ?? "" }));
                          setD(x => ({ ...x, imported: list }));
                          toast(tr("{n} products read", "{n}টি পণ্য পড়া হয়েছে", { n: list.length }));
                        }} />
                      </label>
                    </div>
                    {d.imported.length > 0 && (
                      <ul className="max-h-48 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 text-[13px]">
                        {d.imported.map((r, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span className="truncate">{r.name}</span><span className="shrink-0 tabular-nums text-neutral-600">{money(tk(r.price))} · {num(Number(r.stock) || 0)}</span></li>)}
                      </ul>
                    )}
                  </div>
                )}
                {d.products === "sample" && (
                  <div className="rounded-2xl border border-neutral-200 p-4">
                    <div className="text-[14px] font-semibold">{tr("{n} sample products with stock", "স্টকসহ {n}টি নমুনা পণ্য", { n: num(sample.defs.length) })}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">{sample.categories.map(c => <span key={c.id} className="rounded-full bg-neutral-100 px-2.5 py-1 text-[12px] font-medium">{bn ? c.nameBn : c.nameEn}</span>)}</div>
                    <ul className="mt-3 grid gap-1 text-[13px] text-neutral-600 sm:grid-cols-2">{sample.defs.slice(0, 8).map(x => <li key={x.nameEn} className="flex justify-between gap-2"><span className="truncate">{x.nameEn}</span><span className="tabular-nums">{money(x.price)}</span></li>)}</ul>
                    <p className="mt-3 text-[12.5px] text-neutral-500">{tr("Edit or delete them any time. Good for learning the POS.", "যেকোনো সময় বদলান বা মুছুন। POS শেখার জন্য ভালো।")}</p>
                  </div>
                )}
                {!maxProducts.unlimited && <p className="text-[12.5px] text-neutral-500">{tr("Your plan allows {n} products.", "আপনার প্ল্যানে {n}টি পণ্য।", { n: num(maxProducts.max) })}</p>}
                {errors.quick && <p className="text-[13px] font-medium text-red-600">{errors.quick}</p>}
              </div>
            )}

            {d.step === 4 && (
              <div className="mt-6 space-y-3">
                <p className="text-[14px] text-neutral-600">{tr("They get an SMS with a sign-in link. You can skip this.", "তারা সাইন-ইন লিংকসহ SMS পাবেন। এড়িয়ে যেতে পারেন।")}</p>
                {d.invites.map((iv, i) => (
                  <div key={i} className="flex gap-2">
                    <input aria-label={tr("Phone", "ফোন")} inputMode="tel" placeholder="01XXXXXXXXX" value={iv.phone} onChange={e => setD(x => ({ ...x, invites: x.invites.map((q, j) => (j === i ? { ...q, phone: toAsciiDigits(e.target.value).replace(/[^\d+]/g, "") } : q)) }))} className="h-11 min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 text-[14px] focus:border-black focus:outline-none" />
                    <select aria-label={tr("Role", "ভূমিকা")} value={iv.role} onChange={e => setD(x => ({ ...x, invites: x.invites.map((q, j) => (j === i ? { ...q, role: e.target.value as Invite["role"] } : q)) }))} className="h-11 rounded-xl border border-neutral-200 px-3 text-[14px]">
                      <option value="manager">{tr("Manager", "ম্যানেজার")}</option><option value="cashier">{tr("Cashier", "ক্যাশিয়ার")}</option><option value="stock">{tr("Stock keeper", "স্টক কিপার")}</option>
                    </select>
                  </div>
                ))}
                <button onClick={() => setD(x => ({ ...x, invites: [...x.invites, { phone: "", role: "cashier" }] }))} className="text-[13px] font-semibold underline underline-offset-4">{tr("+ Invite another", "+ আরেকজন")}</button>
                {errors.invites && <p className="text-[13px] font-medium text-red-600">{errors.invites}</p>}
              </div>
            )}

            {d.step === 5 && (
              <div className="mt-6">
                <div className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 px-4">
                  {(["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr"] as const).map(m => (
                    <Toggle key={m} checked={s.payments[m]} disabled={m === "cash"} onChange={v => set({ payments: { ...s.payments, [m]: v } })}
                      label={{ cash: tr("Cash", "নগদ"), bkash: "bKash", nagad: "Nagad", rocket: "Rocket", upay: "Upay", card: tr("Card", "কার্ড"), bangla_qr: "Bangla QR" }[m]}
                      description={m === "cash" ? tr("Always on", "সবসময় চালু") : m === "card" ? tr("Card machine from your bank", "ব্যাংকের কার্ড মেশিন") : undefined} />
                  ))}
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <TextInput label={tr("Merchant wallet number", "মার্চেন্ট ওয়ালেট নম্বর")} inputMode="tel" value={s.payments.walletNumber} onChange={e => set({ payments: { ...s.payments, walletNumber: toAsciiDigits(e.target.value) } })} error={errors.wallet} />
                  <div>
                    <div className="mb-1.5 text-[12.5px] font-semibold">{tr("QR image (optional)", "QR ছবি (ঐচ্ছিক)")}</div>
                    <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-neutral-300 px-3 text-[13px] text-neutral-600 hover:border-black">
                      {s.payments.qrImage ? <img src={s.payments.qrImage} alt="" className="h-8 w-8 rounded object-cover" /> : <Icon name="grid" size={16} />}
                      {s.payments.qrImage ? tr("Change image", "ছবি বদলান") : tr("Upload the QR you show customers", "গ্রাহককে দেখানো QR আপলোড")}
                      <input type="file" accept="image/*" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => set({ payments: { ...s.payments, qrImage: String(r.result) } }); r.readAsDataURL(f); }} />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {d.step === 6 && (
              <div className="mt-6 grid gap-5 md:grid-cols-[1fr_auto]">
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 text-[12.5px] font-semibold">{tr("Paper width", "কাগজের প্রস্থ")}</div>
                    <div className="grid grid-cols-2 gap-2">{([58, 80] as const).map(w => <button key={w} onClick={() => set({ receipt: { ...s.receipt, width: w } })} aria-pressed={s.receipt.width === w} className={`h-11 rounded-xl border text-[14px] font-semibold ${s.receipt.width === w ? "border-black bg-black text-white" : "border-neutral-200"}`}>{num(w)} mm</button>)}</div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[12.5px] font-semibold">{tr("Language", "ভাষা")}</div>
                    <div className="grid grid-cols-3 gap-2">{([["en", "English"], ["bn", "বাংলা"], ["both", tr("Both", "দুটোই")]] as const).map(([v, l]) => <button key={v} onClick={() => set({ receipt: { ...s.receipt, lang: v } })} aria-pressed={s.receipt.lang === v} className={`h-11 rounded-xl border text-[14px] font-semibold ${s.receipt.lang === v ? "border-black bg-black text-white" : "border-neutral-200"}`}>{l}</button>)}</div>
                  </div>
                  <TextInput label={tr("Footer message", "নিচের বার্তা")} value={s.receipt.footer} onChange={e => set({ receipt: { ...s.receipt, footer: e.target.value } })} />
                </div>
                <div className="flex justify-center overflow-x-auto rounded-2xl bg-neutral-100 p-4">
                  <div className="h-fit shadow-sm"><ReceiptView sale={previewDb.sale} db={previewDb.db} settings={s} branchName={bn ? tenant.branches[0]?.nameBn ?? "" : tenant.branches[0]?.nameEn ?? ""} cashier={tenant.ownerName} /></div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* footer */}
        <div className="shrink-0 border-t border-neutral-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            {d.step > 0 && <Button variant="ghost" icon="chevronLeft" onClick={() => goTo(d.step - 1)}>{tr("Back", "পিছনে")}</Button>}
            <span className="flex-1" />
            {(d.step === 2 || d.step === 4) && <Button variant="secondary" onClick={() => { setErrors({}); if (d.step === 4) setD(x => ({ ...x, invites: [] })); goTo(d.step + 1); }}>{tr("Skip", "এড়িয়ে যান")}</Button>}
            <Button size="lg" iconRight={d.step < 6 ? "chevronRight" : undefined} icon={d.step === 6 ? "check" : undefined} loading={saving} onClick={next}>{d.step < 6 ? tr("Continue", "পরবর্তী") : tr("Finish setup", "সেটআপ শেষ")}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
