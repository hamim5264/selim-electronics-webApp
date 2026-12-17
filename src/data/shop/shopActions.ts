// Every write of the products, inventory and purchases screens, in one place: the same calls either run the
// prototype's transactions in this browser, or go to the API (connected mode, see ./connected.ts).
import { useMemo, useRef, useState } from "react";
import type { BrandView, CategoryView, SizeChartInput, SizeChartView, ImportInput, ImportView, PriceListView, ProductInput as ProductBody, ProductSaved, UnitView } from "@devengine/contracts/catalogue";
import type { GrnView, PurchaseView, SupplierView } from "@devengine/contracts/purchases";
import type { AdjustmentView, CountView, StockCheck, TransferView } from "@devengine/contracts/stock";
import { ApiError } from "../../api/client";
import { useToast } from "../../ui/Toast";
import type { Tenant } from "../types";
import { actorName, errorText, runShop } from "./actions";
import { patchShop, refreshAfter, shopApi, shopConnected, toProduct } from "./connected";
import {
  adjustTx, approveCountTx, archiveProductTx, cancelTransferTx, enterCountTx, fail, generateVariantsTx, openingStockTx, receiveGrnTx, receiveTransferTx,
  savePoTx, saveProductTx, saveSupplierTx, saveTransferTx, sendTransferTx, setPoStatusTx, startCountTx, submitCountTx, uid, type Ctx, type GrnInput, type ProductInput,
} from "./core";
import { verifyStock } from "./stock";
import { shopStore, useShopTenant } from "./store";
import type { Adjustment, Brand, Category, Grn, MovementReason, PriceList, Product, PurchaseOrder, ShopDb, StockCount, Supplier, Transfer, Unit } from "./types";

export type OpeningInput = { branchId: string; qty: number; batchNo?: string; expiryDate?: string; serials?: string[] };
export type ProductSave = {
  /** the product being edited; leave out for a new one */ existing?: Product;
  input: ProductInput;
  opening?: OpeningInput[];
  variants: { attributes: Record<string, string>; sku: string; barcode?: string; price: number; cost: number; opening: OpeningInput[] }[];
  /** price list id → price, or null for the normal price */ listPrices?: Record<string, number | null>;
  maxProducts?: number;
};
export type AdjustIn = Parameters<typeof adjustTx>[1];
export type TransferIn = Parameters<typeof saveTransferTx>[1];
export type ReceiveIn = { index: number; qty: number; serialIds?: string[] };
export type PoIn = Parameters<typeof savePoTx>[1];
export type SupplierIn = { id?: string; name: string; phone: string; contact?: string; bin?: string; address?: string; /** what is already owed */ opening?: number };

export interface ShopActions {
  saveCategory(c: Category, isNew: boolean): Promise<void>;
  archiveCategory(id: string, archived: boolean): Promise<void>;
  saveBrand(b: Brand, isNew: boolean): Promise<void>;
  archiveBrand(id: string, archived: boolean): Promise<void>;
  saveUnit(u: Unit, isNew: boolean): Promise<void>;
  removeUnit(id: string): Promise<void>;
  savePriceList(p: PriceList, isNew: boolean): Promise<void>;
  removePriceList(id: string): Promise<void>;
  /** connected mode only */
  saveSizeChart(c: SizeChartInput, id?: string): Promise<SizeChartView>;
  removeSizeChart(id: string): Promise<void>;

  saveProduct(p: ProductSave): Promise<Product>;
  archiveProduct(id: string, archived: boolean, maxProducts?: number): Promise<void>;

  adjust(a: AdjustIn): Promise<Adjustment>;
  verify(): Promise<{ ok: boolean; checked: number; mismatches: { productId: string }[] }>;
  startCount(branchId: string, scope: StockCount["scope"]): Promise<StockCount>;
  /** Shows at once; connected mode sends it a moment later, so quick taps become one request. */
  enterCount(id: string, productId: string, counted: number | null): void;
  submitCount(id: string): Promise<void>;
  cancelCount(id: string): Promise<void>;
  approveCount(id: string): Promise<void>;
  saveTransfer(t: TransferIn, send: boolean): Promise<Transfer>;
  sendTransfer(id: string): Promise<void>;
  receiveTransfer(id: string, lines: ReceiveIn[], lossReason?: string): Promise<void>;
  cancelTransfer(id: string): Promise<void>;

  saveSupplier(s: SupplierIn): Promise<Supplier>;
  savePurchase(p: PoIn, order: boolean): Promise<PurchaseOrder>;
  setPurchaseStatus(id: string, to: "ordered" | "cancelled" | "closed"): Promise<void>;
  receiveGoods(g: GrnInput): Promise<Grn>;
}

// ── in this browser (the prototype) ──────────────────────────────────────────────
const put = <T extends { id: string }>(list: T[], row: T): T[] => (list.some(x => x.id === row.id) ? list.map(x => (x.id === row.id ? row : x)) : [...list, row]);
const taken = (list: { id: string; name: string }[], id: string, name: string) => { if (list.some(x => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase())) fail("duplicate", `"${name}" already exists`); };

function localActions(t: Tenant): ShopActions {
  const run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn);
  const archivedAt = (on: boolean) => (on ? new Date().toISOString() : null);
  return {
    async saveCategory(c) {
      run(d => {
        if (!c.nameEn.trim()) fail("invalid", "Enter the category name");
        if (d.categories.some(x => x.id !== c.id && x.nameEn.trim().toLowerCase() === c.nameEn.trim().toLowerCase() && (x.parentId ?? null) === (c.parentId ?? null))) fail("duplicate", `"${c.nameEn}" already exists`);
        if (c.parentId === c.id) fail("invalid", "A category can't be its own parent");
        return { ...d, categories: put(d.categories, { ...c, nameEn: c.nameEn.trim(), nameBn: c.nameBn.trim() || c.nameEn.trim() }) };
      });
    },
    async archiveCategory(id, on) { run(d => ({ ...d, categories: d.categories.map(x => (x.id === id ? { ...x, archivedAt: archivedAt(on) } : x)) })); },
    async saveBrand(b) {
      run(d => {
        if (!b.name.trim()) fail("invalid", "Enter the brand name");
        taken(d.brands, b.id, b.name);
        return { ...d, brands: put(d.brands, { ...b, name: b.name.trim() }) };
      });
    },
    async archiveBrand(id, on) { run(d => ({ ...d, brands: d.brands.map(x => (x.id === id ? { ...x, archivedAt: archivedAt(on) } : x)) })); },
    async saveUnit(u) {
      run(d => {
        if (!u.name.trim()) fail("invalid", "Enter the unit name");
        taken(d.units, u.id, u.name);
        if (u.conversions.some(c => !c.unitId || !(c.factor > 0))) fail("invalid", "Each conversion needs a unit and a number above 0");
        return { ...d, units: put(d.units, { ...u, name: u.name.trim(), nameBn: u.nameBn.trim() || u.name.trim() }) };
      });
    },
    async removeUnit(id) { run(d => ({ ...d, units: d.units.filter(x => x.id !== id).map(x => ({ ...x, conversions: x.conversions.filter(c => c.unitId !== id) })) })); },
    async savePriceList(p) {
      run(d => {
        if (!p.name.trim()) fail("invalid", "Enter the price list name");
        return { ...d, priceLists: put(d.priceLists, { ...p, name: p.name.trim(), nameBn: p.nameBn.trim() || p.name.trim() }) };
      });
    },
    async removePriceList(id) { run(d => ({ ...d, priceLists: d.priceLists.filter(x => x.id !== id) })); },
    async saveSizeChart() { return fail("invalid", "Size charts need the server"); },
    async removeSizeChart() { fail("invalid", "Size charts need the server"); },

    async saveProduct({ input, opening, variants, listPrices, maxProducts }) {
      return run((d0, ctx) => {
        const res = saveProductTx(d0, input, ctx, { maxProducts, opening });
        let d = res.db;
        if (variants.length) {
          d = generateVariantsTx(d, res.product.id, variants, ctx);
          for (const v of variants) {
            const child = d.products.find(c => c.parentId === res.product.id && JSON.stringify(c.attributes ?? {}) === JSON.stringify(v.attributes));
            if (child && v.opening.length) d = openingStockTx(d, child.id, v.opening, ctx);
          }
        }
        if (listPrices) {
          d = { ...d, priceLists: d.priceLists.map(pl => {
            const price = listPrices[pl.id];
            if (price === undefined) return pl;
            const { [res.product.id]: _, ...rest } = pl.prices;
            return { ...pl, prices: price === null ? rest : { ...rest, [res.product.id]: price } };
          }) };
        }
        return { db: d, product: res.product };
      }).product;
    },
    async archiveProduct(id, on, max) { run((d, ctx) => archiveProductTx(d, id, on, ctx, on ? undefined : max)); },

    async adjust(a) { return run((d, ctx) => adjustTx(d, a, ctx)).adj; },
    async verify() { return verifyStock(shopStore.get(t)); },
    async startCount(branchId, scope) { return run((d, ctx) => startCountTx(d, { branchId, scope }, ctx)).count; },
    enterCount(id, productId, counted) { run(d => enterCountTx(d, id, productId, counted)); },
    async submitCount(id) { run((d, ctx) => submitCountTx(d, id, ctx)); },
    async cancelCount(id) { run(d => ({ ...d, counts: d.counts.map(c => (c.id === id ? { ...c, status: "cancelled" as const } : c)) })); },
    async approveCount(id) { run((d, ctx) => approveCountTx(d, id, ctx)); },
    async saveTransfer(input, send) {
      return run((d, ctx) => {
        const r = saveTransferTx(d, input, ctx);
        return send ? { db: sendTransferTx(r.db, r.transfer.id, ctx), transfer: r.transfer } : r;
      }).transfer;
    },
    async sendTransfer(id) { run((d, ctx) => sendTransferTx(d, id, ctx)); },
    async receiveTransfer(id, lines, loss) { run((d, ctx) => receiveTransferTx(d, id, lines, loss, ctx)); },
    async cancelTransfer(id) { run(d => cancelTransferTx(d, id)); },

    async saveSupplier({ opening, ...s }) { return run((d, ctx) => saveSupplierTx(d, s, ctx, { opening })).supplier; },
    async savePurchase(p, order) {
      return run((d, ctx) => {
        const r = savePoTx(d, p, ctx);
        return order ? { db: setPoStatusTx(r.db, r.po.id, "ordered", ctx), po: r.po } : r;
      }).po;
    },
    async setPurchaseStatus(id, to) { run((d, ctx) => setPoStatusTx(d, id, to, ctx)); },
    async receiveGoods(g) { return run((d, ctx) => receiveGrnTx(d, g, ctx)).grn; },
  };
}

// ── on the server ────────────────────────────────────────────────────────────────
/**
 * One key per distinct request, kept until the server has answered: pressing Save again after the connection
 * dropped repeats the same request, and the server doesn't do it twice.
 */
const keys = new Map<string, string>();
export async function once<T>(t: Tenant, method: "POST" | "PUT", path: string, body?: unknown, ifMatch?: string, timeoutMs?: number): Promise<T> {
  const what = `${t.id} ${method} ${path} ${ifMatch ?? ""} ${JSON.stringify(body ?? null)}`;
  const key = keys.get(what) ?? crypto.randomUUID();
  keys.set(what, key);
  try {
    const out = await shopApi<T>(t, method, path, body, { "idempotency-key": key, ...(ifMatch ? { "if-match": ifMatch } : {}) }, timeoutMs);
    keys.delete(what);
    return out;
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.code !== "idempotency_in_progress") keys.delete(what);
    throw e;
  }
}

const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : undefined);
const openingBody = (rows: OpeningInput[] = []) => rows.map(r => ({ ...r, batchNo: r.batchNo, expiryDate: day(r.expiryDate) }));

/** What the API takes from the form: server-made fields (id, version, dates, image address) stay out. */
export function productBody({ input: i, opening, variants, listPrices }: ProductSave): ProductBody {
  return {
    kind: i.kind, nameEn: i.nameEn, nameBn: i.nameBn, sku: i.sku, barcode: i.barcode, categoryId: i.categoryId ?? null, brandId: i.brandId ?? null,
    unitId: i.unitId, imageId: i.imageId ?? null, trackStock: i.trackStock, tracking: i.tracking, vatRate: i.vatRate, sdRate: i.sdRate, priceIncludesVat: i.priceIncludesVat,
    cost: i.cost, price: i.price, mrp: i.mrp, minPrice: i.minPrice, warrantyMonths: i.warrantyMonths, reorderLevel: i.reorderLevel, shelf: i.shelf,
    online: i.online, options: i.options, bundleItems: i.bundleItems, opening: openingBody(opening),
    variants: variants.map(v => ({ ...v, barcode: v.barcode, opening: openingBody(v.opening) })), listPrices,
    packs: i.packs?.map(p => ({ unitId: p.unitId, factor: p.factor, price: p.price, barcode: p.barcode || undefined, buyDefault: !!p.buyDefault })), gallery: i.gallery?.map(g => g.id), sizeChartId: i.sizeChartId, medicine: i.medicine && { generic: i.medicine.generic, strength: i.medicine.strength, form: i.medicine.form, manufacturer: i.medicine.manufacturer, prescription: i.medicine.prescription },
  };
}

type Pending = { lines: Map<string, number | null>; timer: ReturnType<typeof setTimeout> | null; sending: Promise<void> };
const counting = new Map<string, Pending>();
const COUNT_DELAY_MS = 500;

function serverActions(t: Tenant, onCountError: (e: unknown) => void): ShopActions {
  const post = <T>(path: string, body: unknown = {}) => shopApi<T>(t, "POST", path, body);
  const save = <T>(path: string, id: string | undefined, body: unknown) => (id ? shopApi<T>(t, "PUT", `${path}/${id}`, body) : post<T>(path, body));
  const showTransfer = (v: TransferView) => patchShop(t, d => ({ transfers: d.transfers.some(x => x.id === v.id) ? put(d.transfers, v) : [v, ...d.transfers] }));
  const showOrder = (v: PurchaseView) => patchShop(t, d => ({ purchaseOrders: d.purchaseOrders.some(x => x.id === v.id) ? put(d.purchaseOrders, v) : [v, ...d.purchaseOrders] }));
  const showCount = (v: CountView) => {
    // keep what was typed but isn't sent yet
    const waiting = counting.get(v.id)?.lines;
    const row = waiting?.size ? { ...v, lines: v.lines.map(l => (waiting.has(l.productId) ? { ...l, counted: waiting.get(l.productId)! } : l)) } : v;
    patchShop(t, d => ({ counts: d.counts.some(x => x.id === v.id) ? put(d.counts, row) : [row, ...d.counts] }));
  };

  /** Sends what was counted so far, one request after the other. */
  const flush = (id: string): Promise<void> => {
    const p = counting.get(id);
    if (!p) return Promise.resolve();
    if (p.timer) { clearTimeout(p.timer); p.timer = null; }
    p.sending = p.sending.catch(() => undefined).then(async () => {
      while (p.lines.size) {
        const batch = [...p.lines].slice(0, 500);
        try {
          const v = await shopApi<CountView>(t, "PUT", `/stock/counts/${id}/lines`, { lines: batch.map(([productId, counted]) => ({ productId, counted })) });
          for (const [k, n] of batch) if (p.lines.get(k) === n) p.lines.delete(k);
          showCount(v);
        } catch (e) {
          // offline: keep the numbers and try again with the next one; refused: show what the server has
          if (!(e instanceof ApiError && (e.code === "network" || e.status >= 500))) { p.lines.clear(); await refreshAfter(t, ["counts"]); }
          throw e;
        }
      }
    });
    return p.sending;
  };

  return {
    async saveCategory(c, isNew) {
      const v = await save<CategoryView>("/categories", isNew ? undefined : c.id, { nameEn: c.nameEn, nameBn: c.nameBn, parentId: c.parentId ?? null, icon: c.icon, sort: c.sort, sizeChartId: c.sizeChartId });
      patchShop(t, d => ({ categories: put(d.categories, v) }));
    },
    async archiveCategory(id, archived) { const v = await post<CategoryView>(`/categories/${id}/archive`, { archived }); patchShop(t, d => ({ categories: put(d.categories, v) })); },
    async saveBrand(b, isNew) { const v = await save<BrandView>("/brands", isNew ? undefined : b.id, { name: b.name }); patchShop(t, d => ({ brands: put(d.brands, v) })); },
    async archiveBrand(id, archived) { const v = await post<BrandView>(`/brands/${id}/archive`, { archived }); patchShop(t, d => ({ brands: put(d.brands, v) })); },
    async saveUnit(u, isNew) {
      const units = await save<UnitView[]>("/units", isNew ? undefined : u.id, { name: u.name, nameBn: u.nameBn, base: u.base, decimals: u.decimals, conversions: u.conversions });
      patchShop(t, () => ({ units }));
    },
    async removeUnit(id) { const units = await shopApi<UnitView[]>(t, "DELETE", `/units/${id}`); patchShop(t, () => ({ units })); },
    async savePriceList(p, isNew) {
      const v = await save<PriceListView>("/price-lists", isNew ? undefined : p.id, { name: p.name, nameBn: p.nameBn, kind: p.kind, minQty: p.minQty, prices: p.prices });
      patchShop(t, d => ({ priceLists: put(d.priceLists, v) }));
    },
    async removePriceList(id) { await shopApi<void>(t, "DELETE", `/price-lists/${id}`); patchShop(t, d => ({ priceLists: d.priceLists.filter(x => x.id !== id) })); },

    async saveSizeChart(c, id) {
      const v = await save<SizeChartView>("/size-charts", id, c);
      patchShop(t, d => ({ sizeCharts: put(d.sizeCharts ?? [], v) }));
      return v;
    },
    async removeSizeChart(id) { await shopApi<void>(t, "DELETE", `/size-charts/${id}`); await refreshAfter(t, ["setup", "products"]); },

    async saveProduct(p) {
      const body = productBody(p);
      const out = p.existing ? await once<ProductSaved>(t, "PUT", `/products/${p.existing.id}`, body, String(p.existing.version)) : await once<ProductSaved>(t, "POST", "/products", body);
      showProducts(t, out);
      await refreshAfter(t, [...(body.opening.length || body.variants.some(v => v.opening.length) ? ["stock" as const] : []), ...(p.listPrices ? ["setup" as const] : [])]);
      return toProduct(out.product);
    },
    async archiveProduct(id, archived) { showProducts(t, await post<ProductSaved>(`/products/${id}/archive`, { archived })); },

    async adjust(a) {
      const v = await once<AdjustmentView>(t, "POST", "/stock/adjustments", { ...a, lines: a.lines.filter(l => l.qty !== 0) });
      patchShop(t, d => ({ adjustments: [v, ...d.adjustments.filter(x => x.id !== v.id)] }));
      await refreshAfter(t, ["stock"]);
      return v;
    },
    verify: () => shopApi<StockCheck>(t, "GET", "/stock/verify"),
    async startCount(branchId, scope) { const v = await post<CountView>("/stock/counts", { branchId, scope }); showCount(v); return v; },
    enterCount(id, productId, counted) {
      const p = counting.get(id) ?? { lines: new Map<string, number | null>(), timer: null, sending: Promise.resolve() };
      counting.set(id, p);
      p.lines.set(productId, counted);
      patchShop(t, d => ({ counts: d.counts.map(c => (c.id === id ? { ...c, lines: c.lines.map(l => (l.productId === productId ? { ...l, counted } : l)) } : c)) }));
      if (p.timer) clearTimeout(p.timer);
      p.timer = setTimeout(() => { p.timer = null; flush(id).catch(onCountError); }, COUNT_DELAY_MS);
    },
    async submitCount(id) { await flush(id); showCount(await post<CountView>(`/stock/counts/${id}/submit`)); },
    async cancelCount(id) { counting.delete(id); showCount(await post<CountView>(`/stock/counts/${id}/cancel`)); },
    async approveCount(id) { showCount(await once<CountView>(t, "POST", `/stock/counts/${id}/approve`, {})); await refreshAfter(t, ["stock"]); },
    async saveTransfer({ id, ...body }, send) {
      const v = await save<TransferView>("/transfers", id, body);
      showTransfer(v);
      if (!send) return v;
      try {
        const sent = await once<TransferView>(t, "POST", `/transfers/${v.id}/send`, {});
        showTransfer(sent);
        await refreshAfter(t, ["stock"]);
        return sent;
      } catch (e) {
        throw new SavedAsDraft(v.id, v.number, e);
      }
    },
    async sendTransfer(id) { showTransfer(await once<TransferView>(t, "POST", `/transfers/${id}/send`, {})); await refreshAfter(t, ["stock"]); },
    async receiveTransfer(id, lines, lossReason) { showTransfer(await once<TransferView>(t, "POST", `/transfers/${id}/receive`, { lines, lossReason })); await refreshAfter(t, ["stock"]); },
    async cancelTransfer(id) { showTransfer(await post<TransferView>(`/transfers/${id}/cancel`)); },

    async saveSupplier({ id, opening, ...body }) {
      const v: Supplier = id ? await save<SupplierView>("/suppliers", id, body) : await once<SupplierView>(t, "POST", "/suppliers", { ...body, opening: opening || undefined });
      patchShop(t, d => ({ suppliers: put(d.suppliers, v) }));
      return v;
    },
    async savePurchase({ id, ...p }, order) {
      const v = await save<PurchaseView>("/purchases", id, { ...p, expectedAt: day(p.expectedAt) ?? null });
      showOrder(v);
      if (!order) return v;
      try {
        const ordered = await post<PurchaseView>(`/purchases/${v.id}/status`, { to: "ordered" });
        showOrder(ordered);
        return ordered;
      } catch (e) {
        throw new SavedAsDraft(v.id, v.number, e);
      }
    },
    async setPurchaseStatus(id, to) { showOrder(await post<PurchaseView>(`/purchases/${id}/status`, { to })); },
    async receiveGoods({ allowPartial: _, ...g }) {
      const v = await once<GrnView>(t, "POST", "/grns", {
        ...g, poId: g.poId ?? null, lines: g.lines.map(l => ({ ...l, expiryDate: day(l.expiryDate), mfgDate: day(l.mfgDate) })),
      });
      patchShop(t, d => ({ grns: [v, ...d.grns.filter(x => x.id !== v.id)] }));
      await refreshAfter(t, ["stock", "products", "purchases"]); // costs and the order's progress change too
      return v;
    },
  };
}

/** Saved, but the second step (send, mark ordered) was refused: the screen opens the draft instead of making another. */
export class SavedAsDraft extends Error {
  constructor(readonly id: string, number: string, cause: unknown) {
    super(`${number} is saved as a draft. ${errorText(cause)}`);
  }
}

function showProducts(t: Tenant, out: ProductSaved) {
  const rows = [out.product, ...out.variants].map(toProduct);
  patchShop(t, d => ({ products: rows.reduce(put, d.products) }));
}

// ── CSV import (connected): the server works through the file in the background ───
export async function runImport(t: Tenant, body: ImportInput, onProgress: (v: ImportView) => void): Promise<ImportView> {
  let v = await once<ImportView>(t, "POST", "/products/import", body);
  onProgress(v);
  let misses = 0;
  while (v.status === "queued" || v.status === "running") {
    await new Promise(r => setTimeout(r, 1000));
    try {
      v = await shopApi<ImportView>(t, "GET", `/products/imports/${v.id}`);
      misses = 0;
    } catch (e) {
      if (++misses > 10) throw e; // a short connection drop doesn't stop the import itself
      continue;
    }
    onProgress(v);
  }
  await refreshAfter(t, ["setup", "products", "stock"]);
  return v;
}

// ── React ────────────────────────────────────────────────────────────────────────
export function useShopActions(): ShopActions {
  const t = useShopTenant();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  return useMemo(() => (shopConnected ? serverActions(t, e => toastRef.current(errorText(e), "error")) : localActions(t)), [t]);
}

/** Runs one save at a time: `busy` is for the button, errors show as a toast. Resolves to false when it failed. */
export function useSaving() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const save = async (fn: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      toast(errorText(e), "error");
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return [busy, save] as const;
}

export { uid };
