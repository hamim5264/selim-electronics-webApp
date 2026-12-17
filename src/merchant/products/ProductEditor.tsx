// /products/new and /products/:id: the product form (general, pricing, variants, inventory, bundle, online, media)
// plus stock per branch, recent movements and archive for existing products.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { ApiError } from "../../api/client";
import { refreshAfter, shopConnected } from "../../data/shop/connected";
import { slugify, type ProductInput } from "../../data/shop/core";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { batchesFor, onHand } from "../../data/shop/stock";
import { shopStore, useShop, useShopTenant } from "../../data/shop/store";
import { memberBranches } from "../../data/shop/team";
import { useMovements } from "../../data/shop/useMovements";
import type { Product, ShopDb, Tracking } from "../../data/shop/types";
import { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useConfirm } from "../../ui/Confirm";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, Page, PlanNote, ProductPicker, QtyInput, Textarea, branchLabel, productName, unitName, useMerchantNav, useWritable } from "../kit";
import { useActor, useRoleAllows, useSeesCost } from "../access";
import PhotoCard from "./PhotoCard";
import { MedicineCard, PacksCard, SizeChartSelect, packsWrong } from "./ProductExtras";
import ScanButton from "../devices/ScanButton";
import { generateEan13 } from "./barcode";
import { KIND_LABEL, stockOf, suggestSku, tracksStock, useProductLimit } from "./shared";

type Opening = { qty: number; serials: string; batchNo: string; expiry: string };
type MatrixRow = { on: boolean; sku: string; barcode: string; price: number; cost: number; qty: number };
type OptionDraft = { name: string; text: string };

const splitValues = (s: string) => s.split(",").map(v => v.trim()).filter(Boolean);
const attrKey = (a: Record<string, string>) => JSON.stringify(a);

function blank(db: ShopDb): ProductInput {
  const unit = db.units.find(u => u.base) ?? db.units[0];
  // the POS "Create product" button hands over the code it couldn't find
  const scanned = sessionStorage.getItem("devengine_new_barcode") ?? "";
  if (scanned) setTimeout(() => sessionStorage.removeItem("devengine_new_barcode"), 0); // after StrictMode's second initializer call
  return {
    kind: "standard", nameEn: "", nameBn: "", sku: "", barcode: scanned, categoryId: null, brandId: null, unitId: unit?.id ?? "",
    trackStock: true, tracking: "none", vatRate: db.settings.vat.status === "vat" ? db.settings.vat.defaultRate : 0, sdRate: 0,
    priceIncludesVat: db.settings.vat.pricesIncludeVat, cost: 0, price: 0, online: { published: false, slug: "" },
  };
}

/** Combinations of the option values, in option order: [{Size:"M",Colour:"Red"}, …] */
function combos(opts: { name: string; values: string[] }[]): Record<string, string>[] {
  const valid = opts.filter(o => o.name.trim() && o.values.length);
  if (!valid.length) return [];
  return valid.reduce<Record<string, string>[]>((acc, o) => acc.flatMap(a => o.values.map(v => ({ ...a, [o.name.trim()]: v }))), [{}]);
}

export default function ProductEditor({ id }: { id?: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branches, activeBranch, branchOf } = useMerchantNav();
  const { can, effective } = useEntitlement();
  const full = effective.mode === "full";
  const allows = useRoleAllows();
  const writable = useWritable() && allows(id ? "products.edit" : "products.create");
  const seesCost = useSeesCost();
  const { member } = useActor();
  const toast = useToast();
  const confirm = useConfirm();
  const tenant = useShopTenant();
  const act = useShopActions();
  const [saving, saveOnce] = useSaving();
  const [uploading, setUploading] = useState(false);
  const db = useShop(d => d);
  const limit = useProductLimit();
  const existing = id ? db.products.find(p => p.id === id) : undefined;
  const isNew = !id;

  const [f, setF] = useState<ProductInput>(() => (existing ? { ...existing } : blank(db)));
  // the version this form started from: if someone saves in between, the server refuses instead of overwriting
  const [version, setVersion] = useState(existing?.version ?? 0);
  const [skuTouched, setSkuTouched] = useState(!!existing);
  const [slugTouched, setSlugTouched] = useState(!!existing);
  const [opening, setOpening] = useState<Record<string, Opening>>({});
  const [options, setOptions] = useState<OptionDraft[]>(() => (existing?.options ?? []).map(o => ({ name: o.name, text: o.values.join(", ") })));
  const [matrix, setMatrix] = useState<Record<string, Partial<MatrixRow>>>({});
  const [plPrices, setPlPrices] = useState<Record<string, string>>(() => Object.fromEntries(db.priceLists.map(pl => [pl.id, existing && pl.prices[existing.id] !== undefined ? String(pl.prices[existing.id] / 100) : ""])));
  const [picker, setPicker] = useState(false);
  const [tab, setTab] = useState<"stock" | "moves">("stock");

  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setF(p => ({ ...p, [k]: v }));
  const setName = (v: string) => setF(p => ({
    ...p, nameEn: v,
    sku: skuTouched ? p.sku : v.trim() ? suggestSku(db, v) : "",
    online: slugTouched ? p.online : { ...p.online, slug: slugify(v) },
  }));

  // child products of an existing variant parent
  const children = useMemo(() => (existing ? db.products.filter(c => c.parentId === existing.id) : []), [db.products, existing]);
  const optionValues = options.map(o => ({ name: o.name.trim(), values: splitValues(o.text) }));
  const newCombos = useMemo(() => {
    const have = new Set(children.map(c => attrKey(c.attributes ?? {})));
    return combos(optionValues).filter(a => !have.has(attrKey(a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(optionValues), children]);
  const rowFor = (a: Record<string, string>): MatrixRow => ({
    on: true, sku: `${f.sku || "VAR"}-${Object.values(a).map(v => v.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase() || "X").join("-")}`,
    barcode: "", price: f.price, cost: f.cost, qty: 0, ...matrix[attrKey(a)],
  });
  const setRow = (a: Record<string, string>, patch: Partial<MatrixRow>) => setMatrix(m => ({ ...m, [attrKey(a)]: { ...m[attrKey(a)], ...patch } }));

  const history = useMovements(existing && tab === "moves" ? { productId: existing.id, withVariants: true } : null);
  const moves = history.rows;

  if (id && !existing) {
    return <Page title={tr("Product not found", "পণ্য পাওয়া যায়নি")} back={{ label: tr("Products", "পণ্য"), to: "products" }}><EmptyState icon="products" title={tr("This product doesn't exist", "এই পণ্যটি নেই")} action={<Button onClick={() => go("products")}>{tr("Back to products", "পণ্য তালিকা")}</Button>} /></Page>;
  }

  const inScope = memberBranches(member, branches.map(b => b.id));
  const mine = branches.filter(b => inScope.includes(b.id));
  const blockedNew = isNew && limit.full;
  const readOnly = !writable;
  const exVat = f.priceIncludesVat && f.vatRate ? f.price / (1 + f.vatRate / 100) : f.price;
  const marginPct = exVat > 0 ? ((exVat - f.cost) / exVat) * 100 : 0;
  const trackingOpts: { value: Tracking; label: string }[] = [{ value: "none", label: tr("Quantity only", "শুধু পরিমাণ") }];
  if (can("pack.electronics") || f.tracking === "serial") trackingOpts.push({ value: "serial", label: tr("Serial / IMEI per unit", "প্রতিটি ইউনিটে সিরিয়াল / IMEI") });
  if (can("pack.pharmacy") || f.tracking === "batch") trackingOpts.push({ value: "batch", label: tr("Batch & expiry", "ব্যাচ ও মেয়াদ") });
  const kinds: { value: Product["kind"]; locked?: string }[] = [
    { value: "standard" }, { value: "variant_parent", locked: can("catalog.variants") ? undefined : "catalog.variants" },
    { value: "service" }, { value: "bundle", locked: can("catalog.bundles") ? undefined : "catalog.bundles" },
  ];
  const canPack = shopConnected && (f.kind === "standard" || f.kind === "variant_parent");
  const op = (bid: string): Opening => opening[bid] ?? { qty: 0, serials: "", batchNo: "", expiry: "" };
  const setOp = (bid: string, patch: Partial<Opening>) => setOpening(o => ({ ...o, [bid]: { ...op(bid), ...patch } }));

  const showSaved = (p: Product) => {
    setF({ ...p });
    setVersion(p.version);
    setMatrix({});
    setOptions((p.options ?? []).map(o => ({ name: o.name, text: o.values.join(", ") })));
  };

  const save = () => {
    if (readOnly || uploading) return;
    if (!f.nameEn.trim()) { toast(tr("Enter the product name", "পণ্যের নাম লিখুন"), "error"); return; }
    if (blockedNew) { toast(tr("Your plan allows {n} products", "আপনার প্ল্যানে {n}টি পণ্য", { n: num(limit.max ?? 0) }), "error"); return; }
    const wrong = canPack ? packsWrong(f.packs, { unitId: f.unitId, decimals: db.units.find(u => u.id === f.unitId)?.decimals ?? 0 }, f.barcode) : null;
    if (wrong) { toast(tr(...wrong), "error"); return; }
    const input: ProductInput = {
      ...f,
      nameEn: f.nameEn.trim(), nameBn: f.nameBn?.trim() || undefined, sku: f.sku.trim(), barcode: f.barcode?.trim() || undefined,
      mrp: f.mrp || undefined, minPrice: f.minPrice || undefined,
      trackStock: f.kind === "service" ? false : f.kind === "bundle" ? true : f.trackStock,
      tracking: f.kind === "standard" || f.kind === "variant_parent" ? f.tracking : "none",
      options: f.kind === "variant_parent" ? optionValues.filter(o => o.name && o.values.length) : undefined,
      bundleItems: f.kind === "bundle" ? f.bundleItems ?? [] : undefined,
    };
    const openingRows = isNew && f.kind === "standard" && input.trackStock
      ? mine.map(b => {
        const o = op(b.id);
        const serials = o.serials.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        return input.tracking === "serial" ? { branchId: b.id, qty: serials.length, serials }
          : input.tracking === "batch" ? { branchId: b.id, qty: o.qty, batchNo: o.batchNo.trim(), expiryDate: o.expiry ? new Date(o.expiry).toISOString() : undefined }
            : { branchId: b.id, qty: o.qty };
      }).filter(r => r.qty > 0)
      : undefined;
    const variantRows = f.kind === "variant_parent" ? newCombos.map(a => ({ a, r: rowFor(a) })).filter(x => x.r.on) : [];
    const listPrices = can("catalog.price_lists") && db.priceLists.length
      ? Object.fromEntries(db.priceLists.map(pl => {
        const raw = toAsciiDigits(plPrices[pl.id] ?? "").trim();
        return [pl.id, raw === "" || Number.isNaN(Number(raw)) ? null : Math.round(Number(raw) * 100)];
      }))
      : undefined;
    void saveOnce(async () => {
      try {
        const product = await act.saveProduct({
          existing: existing ? { ...existing, version } : undefined, input, opening: openingRows, listPrices, maxProducts: isNew ? limit.max : undefined,
          variants: variantRows.map(({ a, r }) => ({
            attributes: a, sku: r.sku.trim(), barcode: r.barcode.trim() || undefined, price: r.price, cost: r.cost,
            opening: input.trackStock && input.tracking === "none" && r.qty > 0 ? [{ branchId: activeBranch.id, qty: r.qty }] : [],
          })),
        });
        toast(isNew ? tr("Product added", "পণ্য যোগ হয়েছে") : tr("Changes saved", "পরিবর্তন সংরক্ষিত"));
        setMatrix({});
        if (isNew) go(`products/${product.id}`);
        else showSaved(product);
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "version_conflict" && existing)) throw e;
        await refreshAfter(tenant, ["products", "setup"]);
        if (await confirm({
          title: tr("Someone else changed this product", "অন্য কেউ পণ্যটি বদলেছেন"),
          body: tr("Your changes aren't saved. Load the latest version, then make your changes again.", "আপনার পরিবর্তন সংরক্ষিত হয়নি। সর্বশেষ সংস্করণ এনে আবার পরিবর্তন করুন।"),
          confirmLabel: tr("Load latest", "সর্বশেষটি আনুন"), cancelLabel: tr("Keep my form open", "আমার ফর্ম রাখুন"),
        })) {
          const d = shopStore.get(tenant);
          const latest = d.products.find(x => x.id === existing.id);
          if (latest) showSaved(latest);
          setPlPrices(Object.fromEntries(d.priceLists.map(pl => [pl.id, pl.prices[existing.id] !== undefined ? String(pl.prices[existing.id] / 100) : ""])));
        }
      }
    });
  };

  const toggleArchive = () => {
    if (!existing || readOnly) return;
    const archive = !existing.archivedAt;
    void saveOnce(async () => {
      await act.archiveProduct(existing.id, archive, limit.max);
      toast(archive ? tr("Product archived", "পণ্য আর্কাইভ হয়েছে") : tr("Product restored", "পণ্য ফিরিয়ে আনা হয়েছে"));
      const now = shopStore.get(tenant).products.find(x => x.id === existing.id);
      if (now) { setVersion(v => (v === existing.version ? now.version : v)); setF(p => ({ ...p, archivedAt: now.archivedAt })); }
    });
  };

  const catOpts = [{ value: "", label: tr("No category", "ক্যাটাগরি নেই") }, ...db.categories.filter(c => !c.archivedAt || c.id === f.categoryId).map(c => ({ value: c.id, label: (c.parentId ? "— " : "") + (bn ? c.nameBn : c.nameEn) }))];
  const brandOpts = [{ value: "", label: tr("No brand", "ব্র্যান্ড নেই") }, ...db.brands.filter(b => !b.archivedAt || b.id === f.brandId).map(b => ({ value: b.id, label: b.name }))];

  return (
    <Page
      title={isNew ? tr("New product", "নতুন পণ্য") : productName(db, existing, bn)}
      subtitle={existing ? <span className="flex flex-wrap items-center gap-2">{existing.sku}{existing.archivedAt && <StatusBadge tone="warning">{tr("Archived", "আর্কাইভ")}</StatusBadge>}<span>· {tr(KIND_LABEL[existing.kind][0], KIND_LABEL[existing.kind][1])}</span></span> : tr("Fill in what you know; you can change it later.", "যা জানেন তা লিখুন, পরে বদলাতে পারবেন।")}
      back={existing?.parentId ? { label: tr("Main product", "মূল পণ্য"), to: `products/${existing.parentId}` } : { label: tr("Products", "পণ্য"), to: "products" }}
      actions={<>
        {existing && !readOnly && <Button variant="secondary" icon={existing.archivedAt ? "rotateCcw" : "boxOpen"} onClick={toggleArchive}>{existing.archivedAt ? tr("Unarchive", "ফিরিয়ে আনুন") : tr("Archive", "আর্কাইভ")}</Button>}
        <Button icon="check" loading={saving} disabled={readOnly || blockedNew || uploading} onClick={save}>{isNew ? tr("Save product", "পণ্য সংরক্ষণ") : tr("Save changes", "সংরক্ষণ")}</Button>
      </>}
    >
      {readOnly && <PlanNote>{full ? tr("Your role can look at products but not change them.", "আপনার রোল পণ্য দেখতে পারে, বদলাতে পারে না।") : tr("Your shop is read-only right now. Renew to make changes.", "আপনার দোকান এখন শুধু দেখার জন্য। পরিবর্তন করতে নবায়ন করুন।")}</PlanNote>}
      {blockedNew && (
        <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-[13px] font-medium text-red-800">{tr("You've used all {n} products on your plan. Upgrade or archive old products to add more.", "প্ল্যানের {n}টি পণ্যই ব্যবহার হয়েছে। আরও যোগ করতে আপগ্রেড করুন বা পুরনো পণ্য আর্কাইভ করুন।", { n: num(limit.max ?? 0) })}</p>
          <Button icon="zap" onClick={() => go("billing")}>{tr("Upgrade plan", "প্ল্যান আপগ্রেড")}</Button>
        </div>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {/* General */}
          <Card title={tr("General", "সাধারণ")}>
            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Product type", "পণ্যের ধরন")}</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {kinds.map(k => {
                    const active = f.kind === k.value;
                    const disabled = !isNew || !!k.locked;
                    return (
                      <button key={k.value} type="button" disabled={disabled && !active} onClick={() => set("kind", k.value)} aria-pressed={active}
                        className={`min-w-0 rounded-xl border px-3 py-2.5 text-left text-[13px] font-semibold transition-colors ${active ? "border-black bg-black text-white" : "border-neutral-200 bg-white text-black hover:border-black disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-neutral-200"}`}>
                        <span className="flex items-center gap-1.5">{k.locked && <Icon name="lock" size={12} />}{tr(KIND_LABEL[k.value][0], KIND_LABEL[k.value][1])}</span>
                      </button>
                    );
                  })}
                </div>
                {isNew && kinds.some(k => k.locked) && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Locked types come with a higher plan.", "লক করা ধরনগুলো উচ্চতর প্ল্যানে পাওয়া যায়।")}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput label={tr("Name (English)", "নাম (ইংরেজি)")} value={f.nameEn} onChange={e => setName(e.target.value)} />
                <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={f.nameBn ?? ""} onChange={e => set("nameBn", e.target.value)} />
                <Select label={tr("Category", "ক্যাটাগরি")} value={f.categoryId ?? ""} onChange={v => set("categoryId", v || null)} options={catOpts} />
                <Select label={tr("Brand", "ব্র্যান্ড")} value={f.brandId ?? ""} onChange={v => set("brandId", v || null)} options={brandOpts} />
                <Select label={tr("Unit", "একক")} value={f.unitId} onChange={v => set("unitId", v)} options={db.units.map(u => ({ value: u.id, label: bn ? u.nameBn : u.name }))} />
                <TextInput label="SKU" value={f.sku} onChange={e => { setSkuTouched(true); set("sku", e.target.value.toUpperCase()); }} hint={!skuTouched && f.sku ? tr("Suggested from the name", "নাম থেকে প্রস্তাবিত") : undefined} />
                {shopConnected && !existing?.parentId && f.kind !== "service" && <SizeChartSelect value={f.sizeChartId} onChange={v => set("sizeChartId", v)} inherit={tr("Same as the category", "ক্যাটাগরির মতো")} />}
              </div>
              {f.kind !== "variant_parent" && (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1"><TextInput label={tr("Barcode", "বারকোড")} inputMode="numeric" value={f.barcode ?? ""} onChange={e => set("barcode", toAsciiDigits(e.target.value).trim())} placeholder={tr("Scan or type", "স্ক্যান বা টাইপ করুন")} /></div>
                  <ScanButton onCode={c => set("barcode", c)} />
                  <Button variant="secondary" icon="barcode" className="mb-px h-11" onClick={() => set("barcode", generateEan13())}>{tr("Generate", "তৈরি করুন")}</Button>
                </div>
              )}
            </div>
          </Card>

          {/* Pricing */}
          <Card title={tr("Pricing", "দাম")} subtitle={f.kind === "variant_parent" ? tr("Default for new variants", "নতুন ভ্যারিয়েন্টের ডিফল্ট") : undefined}>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <MoneyInput label={tr("Selling price", "বিক্রয়মূল্য")} paisa={f.price} onChange={v => set("price", v)} />
                {seesCost && <MoneyInput label={tr("Cost price", "ক্রয়মূল্য")} paisa={f.cost} onChange={v => set("cost", v)} />}
                <MoneyInput label={tr("MRP (optional)", "এমআরপি (ঐচ্ছিক)")} paisa={f.mrp ?? 0} onChange={v => set("mrp", v || undefined)} />
                <MoneyInput label={tr("Lowest price allowed", "সর্বনিম্ন দাম")} paisa={f.minPrice ?? 0} onChange={v => set("minPrice", v || undefined)} hint={tr("Selling below this needs a manager PIN", "এর নিচে বিক্রি করতে ম্যানেজার পিন লাগবে")} />
                <TextInput label={tr("VAT %", "ভ্যাট %")} inputMode="decimal" value={String(f.vatRate)} onChange={e => set("vatRate", Math.min(100, Number(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "")) || 0))} />
                <TextInput label={tr("SD % (supplementary duty)", "এসডি %")} inputMode="decimal" value={String(f.sdRate)} onChange={e => set("sdRate", Math.min(500, Number(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "")) || 0))} />
              </div>
              <Toggle checked={f.priceIncludesVat} onChange={v => set("priceIncludesVat", v)} label={tr("Price includes VAT", "দামে ভ্যাট অন্তর্ভুক্ত")} description={tr("Turn off if VAT is added on top at the counter", "কাউন্টারে ভ্যাট আলাদা যোগ হলে বন্ধ রাখুন")} />
              <div className={`grid gap-2 rounded-xl bg-neutral-50 p-3 text-center ${seesCost ? "grid-cols-3" : ""}`}>
                <div><div className="text-[11.5px] text-neutral-500">{tr("Price ex. VAT", "ভ্যাট ছাড়া")}</div><div className="text-[14px] font-bold tabular-nums">{money(Math.round(exVat))}</div></div>
                {seesCost && <>
                <div><div className="text-[11.5px] text-neutral-500">{tr("Profit / unit", "প্রতি ইউনিটে লাভ")}</div><div className={`text-[14px] font-bold tabular-nums ${exVat - f.cost < 0 ? "text-red-600" : ""}`}>{money(Math.round(exVat - f.cost))}</div></div>
                <div><div className="text-[11.5px] text-neutral-500">{tr("Margin", "মার্জিন")}</div><div className={`text-[14px] font-bold tabular-nums ${marginPct < 0 ? "text-red-600" : ""}`}>{num(Math.round(marginPct * 10) / 10, 1)}%</div></div>
                </>}
              </div>
              {f.minPrice !== undefined && f.minPrice > f.price && <p className="text-[12.5px] font-medium text-red-600">{tr("Lowest price is above the selling price.", "সর্বনিম্ন দাম বিক্রয়মূল্যের চেয়ে বেশি।")}</p>}
              {db.priceLists.length > 0 && (can("catalog.price_lists") ? (
                <div className="space-y-2">
                  <div className="text-[12.5px] font-semibold text-neutral-800">{tr("Price lists", "মূল্য তালিকা")}</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {db.priceLists.map(pl => (
                      <TextInput key={pl.id} label={`${bn ? pl.nameBn : pl.name}${pl.minQty ? ` (${tr("min", "ন্যূনতম")} ${num(pl.minQty)})` : ""}`} inputMode="decimal" placeholder={tr("Uses selling price", "বিক্রয়মূল্য প্রযোজ্য")}
                        value={plPrices[pl.id] ?? ""} onChange={e => setPlPrices(p => ({ ...p, [pl.id]: toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "") }))} />
                    ))}
                  </div>
                </div>
              ) : <PlanNote>{tr("Wholesale and dealer price lists come with a higher plan", "পাইকারি ও ডিলার মূল্য তালিকা উচ্চতর প্ল্যানে")}</PlanNote>)}
            </div>
          </Card>

          {canPack && <PacksCard key={`packs${version}`} f={f} variant={f.kind === "variant_parent"} disabled={readOnly} onChange={v => set("packs", v)} />}
          {canPack && !existing?.parentId && <MedicineCard value={f.medicine} disabled={readOnly} onChange={v => set("medicine", v)} />}

          {/* Variants */}
          {f.kind === "variant_parent" && (
            <Card title={tr("Variants", "ভ্যারিয়েন্ট")} subtitle={tr("Options like Size and Colour. Each combination is its own item with its own stock.", "সাইজ, রঙ ইত্যাদি। প্রতিটি সমন্বয় আলাদা আইটেম, আলাদা স্টক।")}>
              <div className="space-y-4">
                {options.map((o, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-end">
                    <TextInput label={tr("Option", "অপশন")} value={o.name} placeholder={i === 0 ? "Size" : "Colour"} onChange={e => setOptions(os => os.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <TextInput label={tr("Values (comma separated)", "মান (কমা দিয়ে)")} value={o.text} placeholder="S, M, L, XL" onChange={e => setOptions(os => os.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                    <Button variant="ghost" icon="trash" aria-label={tr("Remove option", "অপশন সরান")} className="h-11" onClick={() => setOptions(os => os.filter((_, j) => j !== i))} />
                  </div>
                ))}
                {options.length < 3 && <Button variant="secondary" size="sm" icon="plus" onClick={() => setOptions(os => [...os, { name: "", text: "" }])}>{tr("Add option", "অপশন যোগ")}</Button>}

                {newCombos.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-semibold text-neutral-800">{tr("{n} new variants will be created", "{n}টি নতুন ভ্যারিয়েন্ট তৈরি হবে", { n: num(newCombos.filter(a => rowFor(a).on).length) })}</div>
                    <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                      {newCombos.map(a => {
                        const r = rowFor(a);
                        return (
                          <div key={attrKey(a)} className={`grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_120px_120px_100px_100px] sm:items-center ${r.on ? "" : "opacity-50"}`}>
                            <label className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
                              <input type="checkbox" checked={r.on} onChange={e => setRow(a, { on: e.target.checked })} className="h-4 w-4 accent-black" />
                              <span className="truncate">{Object.values(a).join(" / ")}</span>
                            </label>
                            <input aria-label={tr("Variant SKU", "ভ্যারিয়েন্টের SKU")} value={r.sku} onChange={e => setRow(a, { sku: e.target.value.toUpperCase() })} className="h-9 min-w-0 rounded-lg border border-neutral-200 px-2 text-[12.5px]" />
                            <input aria-label={tr("Variant barcode", "ভ্যারিয়েন্টের বারকোড")} value={r.barcode} placeholder={tr("Barcode", "বারকোড")} onChange={e => setRow(a, { barcode: toAsciiDigits(e.target.value) })} className="h-9 min-w-0 rounded-lg border border-neutral-200 px-2 text-[12.5px]" />
                            <input aria-label={tr("Variant price", "ভ্যারিয়েন্টের দাম")} inputMode="decimal" value={r.price / 100} onChange={e => setRow(a, { price: Math.round((Number(toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "")) || 0) * 100) })} className="h-9 min-w-0 rounded-lg border border-neutral-200 px-2 text-right text-[12.5px] tabular-nums" />
                            {f.trackStock && f.tracking === "none"
                              ? <input aria-label={tr("Opening quantity", "শুরুর পরিমাণ")} inputMode="numeric" value={r.qty} onChange={e => setRow(a, { qty: Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || 0 })} title={tr("Opening stock at {b}", "{b}-এ শুরুর স্টক", { b: branchLabel(activeBranch, bn) })} className="h-9 min-w-0 rounded-lg border border-neutral-200 px-2 text-right text-[12.5px] tabular-nums" />
                              : <span />}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[12px] text-neutral-500">{tr("Columns: SKU · barcode · price (৳) · opening stock at {b}", "কলাম: SKU · বারকোড · দাম (৳) · {b}-এ শুরুর স্টক", { b: branchLabel(activeBranch, bn) })}</p>
                  </div>
                )}

                {children.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-semibold text-neutral-800">{tr("Existing variants", "বর্তমান ভ্যারিয়েন্ট")}</div>
                    <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                      {children.map(c => (
                        <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
                          <button type="button" onClick={() => go(`products/${c.id}`)} className="min-w-0 flex-1 text-left hover:underline">
                            <span className="block truncate font-semibold">{Object.values(c.attributes ?? {}).join(" / ")}{c.archivedAt ? ` · ${tr("archived", "আর্কাইভ")}` : ""}</span>
                            <span className="block truncate text-[12px] text-neutral-500">{c.sku}{c.barcode ? ` · ${c.barcode}` : ""}</span>
                          </button>
                          <span className="font-semibold tabular-nums">{money(c.price)}</span>
                          <span className="w-16 text-right tabular-nums text-neutral-600">{num(onHand(db, c.id, "all", db.branchIds))}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Bundle */}
          {f.kind === "bundle" && (
            <Card title={tr("Bundle items", "বান্ডেলের পণ্য")} subtitle={tr("Selling the bundle takes these out of stock.", "বান্ডেল বিক্রি করলে এগুলো স্টক থেকে কমবে।")} actions={<Button size="sm" variant="secondary" icon="plus" onClick={() => setPicker(true)}>{tr("Add item", "পণ্য যোগ")}</Button>}>
              {(f.bundleItems ?? []).length === 0 ? <p className="py-4 text-center text-[13px] text-neutral-500">{tr("No items yet", "এখনও কোনো পণ্য নেই")}</p> : (
                <ul className="divide-y divide-neutral-100">
                  {(f.bundleItems ?? []).map(bi => {
                    const p = db.products.find(x => x.id === bi.productId);
                    return (
                      <li key={bi.productId} className="flex flex-wrap items-center gap-3 py-2.5">
                        <ProductThumb src={p?.img} name={p?.nameEn ?? "?"} size={36} className="rounded-lg" />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{productName(db, p, bn)}</span>
                        <QtyInput size="sm" min={1} value={bi.qty} onChange={n => set("bundleItems", (f.bundleItems ?? []).map(x => (x.productId === bi.productId ? { ...x, qty: Math.max(1, n) } : x)))} />
                        <button aria-label={tr("Remove", "সরান")} onClick={() => set("bundleItems", (f.bundleItems ?? []).filter(x => x.productId !== bi.productId))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={16} /></button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <ProductPicker open={picker} onClose={() => setPicker(false)} title={tr("Add to bundle", "বান্ডেলে যোগ")} branchId={activeBranch.id}
                filter={p => p.kind === "standard" && p.id !== id && !(f.bundleItems ?? []).some(b => b.productId === p.id)}
                onPick={p => set("bundleItems", [...(f.bundleItems ?? []), { productId: p.id, qty: 1 }])} />
            </Card>
          )}

          {/* Inventory */}
          {f.kind !== "service" && f.kind !== "bundle" && (
            <Card title={tr("Inventory", "ইনভেন্টরি")}>
              <div className="space-y-4">
                <Toggle checked={f.trackStock} onChange={v => set("trackStock", v)} label={tr("Track stock", "স্টক হিসাব রাখুন")} description={tr("Count what comes in and goes out", "কী এলো, কী গেলো তা গুনে রাখুন")} />
                {f.trackStock && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {trackingOpts.length > 1 && (
                      <div className="sm:col-span-2">
                        <Select label={tr("Tracking", "ট্র্যাকিং")} value={f.tracking} onChange={v => isNew && set("tracking", v as Tracking)} options={trackingOpts} hint={!isNew ? tr("Tracking can't change after a product is created", "তৈরির পর ট্র্যাকিং বদলানো যায় না") : undefined} />
                      </div>
                    )}
                    <TextInput label={tr("Reorder level", "রি-অর্ডার লেভেল")} inputMode="numeric" value={String(f.reorderLevel ?? "")} onChange={e => set("reorderLevel", Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || undefined)} hint={tr("Show as low stock at or below this", "এর সমান বা নিচে হলে কম স্টক দেখাবে")} />
                    <TextInput label={tr("Shelf / location", "তাক / অবস্থান")} value={f.shelf ?? ""} onChange={e => set("shelf", e.target.value || undefined)} placeholder="A-3" />
                    <TextInput label={tr("Warranty (months)", "ওয়ারেন্টি (মাস)")} inputMode="numeric" value={String(f.warrantyMonths ?? "")} onChange={e => set("warrantyMonths", Number(toAsciiDigits(e.target.value).replace(/\D/g, "")) || undefined)} />
                  </div>
                )}
                {isNew && f.trackStock && f.kind === "standard" && (
                  <div className="space-y-2">
                    <div className="text-[12.5px] font-semibold text-neutral-800">{tr("Opening stock", "শুরুর স্টক")}</div>
                    <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                      {mine.map(b => (
                        <div key={b.id} className="space-y-2 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold">{branchLabel(b, bn)}</span>
                            {f.tracking !== "serial" && <QtyInput size="sm" value={op(b.id).qty} decimals={db.units.find(u => u.id === f.unitId)?.decimals ?? 0} onChange={n => setOp(b.id, { qty: n })} label={`Opening ${b.nameEn}`} />}
                          </div>
                          {f.tracking === "serial" && (
                            <Textarea label={tr("Serial / IMEI numbers, one per line", "সিরিয়াল / IMEI, প্রতি লাইনে একটি")} rows={3} value={op(b.id).serials} onChange={v => setOp(b.id, { serials: v })}
                              hint={tr("{n} units", "{n} ইউনিট", { n: num(op(b.id).serials.split(/[\n,]+/).filter(s => s.trim()).length) })} />
                          )}
                          {f.tracking === "batch" && op(b.id).qty > 0 && (
                            <div className="grid gap-2 sm:grid-cols-2">
                              <TextInput label={tr("Batch no.", "ব্যাচ নং")} value={op(b.id).batchNo} onChange={e => setOp(b.id, { batchNo: e.target.value })} />
                              <TextInput label={tr("Expiry date", "মেয়াদ")} type="date" value={op(b.id).expiry} onChange={e => setOp(b.id, { expiry: e.target.value })} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          {existing && tracksStock(existing) && (
            <Card title={tr("Stock", "স্টক")} pad={false}>
              <div className="flex gap-1 border-b border-neutral-100 px-3 pt-2">
                {(["stock", "moves"] as const).map(t => (
                  <button key={t} onClick={() => setTab(t)} className={`border-b-2 px-2.5 pb-2 text-[12.5px] font-semibold ${tab === t ? "border-black text-black" : "border-transparent text-neutral-500"}`}>
                    {t === "stock" ? tr("By branch", "শাখা অনুযায়ী") : tr("Movements", "চলাচল")}
                  </button>
                ))}
              </div>
              {tab === "stock" ? (
                <ul className="divide-y divide-neutral-100 px-4">
                  {mine.map(b => (
                    <li key={b.id} className="py-2.5 text-[13px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate">{branchLabel(b, bn)}</span>
                        <span className="font-semibold tabular-nums">{num(stockOf(db, existing, b.id))} {unitName(db, existing.unitId, bn)}</span>
                      </div>
                      {existing.tracking === "batch" && batchesFor(db, existing.id, b.id).map(x => (
                        <div key={x.batch.id} className="mt-1 flex justify-between text-[12px] text-neutral-500"><span>{x.batch.batchNo} · {date(x.batch.expiryDate)}</span><span className="tabular-nums">{num(x.qty)}</span></div>
                      ))}
                      {existing.tracking === "serial" && (
                        <div className="mt-1 truncate text-[12px] text-neutral-500">{db.serials.filter(s => s.productId === existing.id && s.branchId === b.id && s.status === "in_stock").map(s => s.serial).slice(0, 6).join(", ")}</div>
                      )}
                    </li>
                  ))}
                  <li className="flex justify-between py-2.5 text-[13px] font-bold"><span>{tr("Total", "মোট")}</span><span className="tabular-nums">{num(stockOf(db, existing, "all"))}</span></li>
                </ul>
              ) : moves.length === 0 ? <p className="p-6 text-center text-[13px] text-neutral-500">{history.error || (history.loading ? tr("Loading…", "লোড হচ্ছে…") : tr("No movements yet", "এখনও কোনো চলাচল নেই"))}</p> : (
                <ul className="max-h-[420px] divide-y divide-neutral-100 overflow-y-auto px-4">
                  {moves.slice(0, history.more ? undefined : 200).map(m => (
                    <li key={m.id} className="flex items-center gap-3 py-2 text-[12.5px]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold capitalize">{m.reason.replace(/_/g, " ")}{m.productId !== existing.id ? ` · ${productName(db, db.products.find(x => x.id === m.productId), bn)}` : ""}</span>
                        <span className="block truncate text-neutral-500">{date(m.at, true)} · {branchLabel(branchOf(m.branchId), bn)}</span>
                      </span>
                      <span className={`font-bold tabular-nums ${m.qty < 0 ? "text-red-600" : "text-black"}`}>{m.qty > 0 ? "+" : ""}{num(m.qty)}</span>
                    </li>
                  ))}
                  {history.more && <li className="py-2 text-center"><Button size="sm" variant="ghost" onClick={history.more}>{tr("Show older", "আগেরগুলো")}</Button></li>}
                </ul>
              )}
            </Card>
          )}
          <PhotoCard img={f.img} imageId={f.imageId} gallery={f.gallery} name={f.nameEn} disabled={readOnly} onBusy={setUploading} onChange={ph => setF(p => ({ ...p, ...ph }))} />

          {/* Online */}
          <Card title={tr("Online shop", "অনলাইন শপ")}>
            <div className="space-y-3">
              <Toggle checked={f.online.published} onChange={v => set("online", { ...f.online, published: v })} label={tr("Show on online shop", "অনলাইন শপে দেখান")} />
              <TextInput label={tr("Web address", "ওয়েব ঠিকানা")} value={f.online.slug} onChange={e => { setSlugTouched(true); set("online", { ...f.online, slug: slugify(e.target.value) }); }} hint={`/p/${f.online.slug || "…"}`} />
              <Textarea label={tr("Description", "বিবরণ")} rows={4} value={f.online.description ?? ""} onChange={v => set("online", { ...f.online, description: v })} />
            </div>
          </Card>

        </div>
      </div>
    </Page>
  );
}
