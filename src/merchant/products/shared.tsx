// Helpers shared by the product screens: stock totals, the plan limit, module tabs.
import { UNLIMITED, useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { countedProducts } from "../../data/shop/core";
import { onHand } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { Product, ShopDb } from "../../data/shop/types";
import { Tabs, useMerchantNav } from "../kit";

/** Stock for a product (variant parents and bundles sum/derive) at a branch or "all". */
export function stockOf(db: ShopDb, p: Product, branchId: string): number {
  const ids = branchId === "all" ? db.branchIds : [branchId];
  if (p.kind === "variant_parent") return db.products.filter(c => c.parentId === p.id && !c.archivedAt).reduce((s, c) => s + onHand(db, c.id, "all", ids), 0);
  if (p.kind === "bundle") {
    const parts = (p.bundleItems ?? []).map(bi => {
      const c = db.products.find(x => x.id === bi.productId);
      return c ? Math.floor(onHand(db, c.id, "all", ids) / bi.qty) : 0;
    });
    return parts.length ? Math.max(0, Math.min(...parts)) : 0;
  }
  return onHand(db, p.id, "all", ids);
}
export const tracksStock = (p: Product) => p.trackStock && p.kind !== "service";

export type StockState = "ok" | "low" | "out" | "none";
export function stockState(db: ShopDb, p: Product, branchId: string): StockState {
  if (!tracksStock(p)) return "none";
  const q = stockOf(db, p, branchId);
  if (q <= 0) return "out";
  const reorder = p.kind === "variant_parent" ? 0 : p.reorderLevel ?? 0;
  return reorder > 0 && q <= reorder ? "low" : "ok";
}

/** Products counted toward limit.products and the plan's maximum (undefined = unlimited). */
export function useProductLimit() {
  const { effective } = useEntitlement();
  const used = useShop(d => countedProducts(d));
  const raw = effective.limits["limit.products"];
  const max = raw === UNLIMITED || raw === undefined ? undefined : raw;
  return { used, max, full: max !== undefined && used >= max, left: max === undefined ? Infinity : Math.max(0, max - used) };
}

export function ModuleTabs({ value }: { value: "list" | "setup" | "import" | "labels" }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  return (
    <Tabs
      value={value}
      onChange={v => go(v === "list" ? "products" : v === "setup" ? "products/categories" : `products/${v}`)}
      tabs={[
        { value: "list", label: tr("Products", "পণ্য") },
        { value: "setup", label: tr("Categories & setup", "ক্যাটাগরি ও সেটআপ") },
        { value: "import", label: tr("Import", "ইমপোর্ট") },
        { value: "labels", label: tr("Labels", "লেবেল") },
      ]}
    />
  );
}

export const KIND_LABEL: Record<Product["kind"], [string, string]> = {
  standard: ["Standard", "সাধারণ"], variant_parent: ["Variants", "ভ্যারিয়েন্ট"], service: ["Service", "সার্ভিস"], bundle: ["Bundle", "বান্ডেল"],
};

export const DEMO_IMAGES = ["bulb", "ceiling-fan", "stand-fan", "tube", "switch", "holder", "cable", "socket", "multiplug", "mcb", "kettle", "iron", "rice-cooker", "torch"];

/** Next free SKU like PREFIX-0042. */
export function suggestSku(db: ShopDb, name: string): string {
  const prefix = (name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).map(w => w.slice(0, 3).toUpperCase()).slice(0, 2).join("-") || "ITEM");
  for (let i = 1; i < 10000; i++) {
    const sku = `${prefix}-${String(i).padStart(3, "0")}`;
    if (!db.products.some(p => p.sku.toLowerCase() === sku.toLowerCase())) return sku;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}
