// POS cart state (docs/phase-C §5.2). Prices follow the price-list rules unless the cashier overrides them.
import { useMemo, useState } from "react";
import { belowFloor, effectiveDiscountPct, priceCart, type SaleFeatures } from "../../data/shop/core";
import { mockNow } from "../../data/mock/store";
import type { Discount } from "../../data/shop/posMath";
import type { CartLine, Customer, Product, ShopDb } from "../../data/shop/types";

/** Retail by default; the customer's list, or a wholesale list once its minimum quantity is reached. */
export function resolvePrice(db: Pick<ShopDb, "priceLists">, p: Product, qty: number, customer: Customer | null, listsOn: boolean): { price: number; priceListId: string | null } {
  let best = { price: p.price, priceListId: null as string | null };
  if (!listsOn) return best;
  const own = customer?.priceListId ? db.priceLists.find(l => l.id === customer.priceListId) : undefined;
  if (own && own.prices[p.id] !== undefined && (!own.minQty || qty >= own.minQty)) best = { price: own.prices[p.id], priceListId: own.id };
  for (const l of db.priceLists) {
    if (l.kind !== "wholesale" || !l.minQty || qty < l.minQty || l.prices[p.id] === undefined) continue;
    if (l.prices[p.id] < best.price) best = { price: l.prices[p.id], priceListId: l.id };
  }
  return best;
}

const newKey = () => `sale-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const NONE: Discount = { kind: "fixed", value: 0 };

export function usePosCart(db: ShopDb, listsOn: boolean, branchId: string, features: SaleFeatures = {}) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [cartDiscount, setCartDiscount] = useState<Discount>(NONE);
  const [selected, setSelected] = useState<string | null>(null);
  /** one key per cart: a retried "Complete" returns the same sale */
  const [idemKey, setIdemKey] = useState(newKey);
  const [approvedBy, setApprovedBy] = useState<string | null>(null);
  /** coupon typed at the till (phase D); priced and checked by the promotions engine */
  const [coupon, setCouponState] = useState("");
  const customer = db.customers.find(c => c.id === customerId) ?? null;

  const reprice = (ls: CartLine[], cust: Customer | null) =>
    ls.map(l => {
      if (l.priceOverride) return l;
      const p = db.products.find(x => x.id === l.productId);
      if (!p) return l;
      const r = resolvePrice(db, p, l.qty, cust, listsOn);
      return { ...l, unitPrice: r.price, priceListId: r.priceListId };
    });

  const api = {
    lines, customer, cartDiscount, selected, idemKey, approvedBy, coupon,
    setSelected,
    setApprovedBy,
    add(p: Product, qty = 1, serialIds?: string[]) {
      setLines(prev => {
        let next: CartLine[];
        const ex = prev.find(l => l.productId === p.id && !l.priceOverride);
        if (ex) {
          next = prev.map(l => (l === ex ? { ...l, qty: Math.round((l.qty + qty) * 1000) / 1000, serialIds: serialIds ? [...(l.serialIds ?? []), ...serialIds] : l.serialIds } : l));
          setSelected(ex.key);
        } else {
          const key = `${p.id}-${Date.now().toString(36)}`;
          next = [...prev, { key, productId: p.id, qty, unitPrice: p.price, discount: NONE, serialIds }];
          setSelected(key);
        }
        return reprice(next, customer);
      });
      setIdemKey(newKey());
    },
    setQty(key: string, qty: number) {
      setLines(prev => reprice(prev.map(l => (l.key === key ? { ...l, qty: Math.max(0.001, Math.round(qty * 1000) / 1000) } : l)), customer));
      setIdemKey(newKey());
    },
    setSerials(key: string, serialIds: string[]) {
      setLines(prev => prev.map(l => (l.key === key ? { ...l, serialIds, qty: serialIds.length } : l)).filter(l => l.qty > 0));
      setIdemKey(newKey());
    },
    setPrice(key: string, unitPrice: number) {
      setLines(prev => prev.map(l => (l.key === key ? { ...l, unitPrice, priceOverride: true, priceListId: null } : l)));
      setIdemKey(newKey());
    },
    setLineDiscount(key: string, d: Discount) {
      setLines(prev => prev.map(l => (l.key === key ? { ...l, discount: d } : l)));
      setIdemKey(newKey());
    },
    remove(key: string) {
      setLines(prev => prev.filter(l => l.key !== key));
      setSelected(s => (s === key ? null : s));
      setIdemKey(newKey());
    },
    setCustomer(c: Customer | null) {
      setCustomerId(c?.id ?? null);
      setLines(prev => reprice(prev, c));
      setIdemKey(newKey());
    },
    setCoupon(code: string) {
      setCouponState(code.trim().toUpperCase());
      setIdemKey(newKey());
    },
    setCartDiscount(d: Discount) {
      setCartDiscount(d);
      setIdemKey(newKey());
    },
    load(ls: CartLine[], custId: string | null, d: Discount) {
      setLines(ls);
      setCustomerId(custId);
      setCartDiscount(d);
      setCouponState("");
      setSelected(ls[ls.length - 1]?.key ?? null);
      setApprovedBy(null);
      setIdemKey(newKey());
    },
    clear() {
      setLines([]);
      setCustomerId(null);
      setCartDiscount(NONE);
      setCouponState("");
      setSelected(null);
      setApprovedBy(null);
      setIdemKey(newKey());
    },
  };
  const fKey = JSON.stringify(features);
  const priced = useMemo(
    () => priceCart(db, lines, cartDiscount, { now: mockNow(), customerId, coupon: coupon || null, features }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, lines, cartDiscount, customerId, coupon, fKey],
  );
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const discountPct = effectiveDiscountPct(lines, cartDiscount);
  const floorLines = useMemo(() => belowFloor(db, lines, branchId), [db, lines, branchId]);
  return { ...api, priced, count, discountPct, floorLines };
}
export type PosCart = ReturnType<typeof usePosCart>;
