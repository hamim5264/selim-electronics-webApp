// POS cart state (docs/phase-C §5.2). Prices follow the price-list rules unless the cashier overrides them.
import { useMemo, useState } from "react";
import { resolvePrice as priceFor } from "@devengine/core/sales";
import { belowFloor, effectiveDiscountPct, priceCart, type SaleFeatures } from "../../data/shop/core";
import type { QuotationView } from "@devengine/contracts/quotations";
import { mockNow } from "../../data/mock/store";
import { asQuoted, quoteLines, withQuotedTax } from "../../data/shop/quoteTill";
import { shopConnected } from "../../data/shop/connected";
import type { Discount } from "../../data/shop/posMath";
import type { CartLine, Customer, Product, ShopDb } from "../../data/shop/types";
import { levelProblems, listIdOf, packFor, repriceLines, switchUnit, withCount } from "./cartLines";

/** The product's price for this customer and quantity: their own price list, else their group's (both only when the plan has them). */
export const resolvePrice = (db: Pick<ShopDb, "priceLists" | "customerGroups">, p: Product, qty: number, customer: Customer | null, listsOn: boolean, groupsOn = false) =>
  priceFor(p, qty, listIdOf(db, customer, groupsOn), listsOn ? db.priceLists : []);

/** In connected mode it is the sale's id, on the server too. */
const newKey = () => (shopConnected ? crypto.randomUUID() : `sale-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
const NONE: Discount = { kind: "fixed", value: 0 };

export function usePosCart(db: ShopDb, listsOn: boolean, branchId: string, features: SaleFeatures = {}, levelsOn = false) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [cartDiscount, setCartDiscount] = useState<Discount>(NONE);
  const [selected, setSelected] = useState<string | null>(null);
  /** one key per cart: a retried "Complete" returns the same sale */
  const [idemKey, setIdemKey] = useState(newKey);
  const [approvedBy, setApprovedBy] = useState<string | null>(null);
  /** coupon typed at the till (phase D); priced and checked by the promotions engine */
  const [coupon, setCouponState] = useState("");
  /** the quotation this cart came from; its prices count only while the cart is exactly what was quoted */
  const [fromQuote, setFromQuote] = useState<QuotationView | null>(null);
  const quote = fromQuote && asQuoted(fromQuote, lines, cartDiscount, customerId) ? fromQuote : null;
  const customer = db.customers.find(c => c.id === customerId) ?? null;

  const reprice = (ls: CartLine[], cust: Customer | null) => repriceLines(db, ls, cust, listsOn, !!features.groups);

  const api = {
    lines, customer, cartDiscount, selected, idemKey, approvedBy, coupon, fromQuote, quote,
    setSelected,
    setApprovedBy,
    /** `unitId`: in this unit of the product (a carton), where qty counts cartons */
    add(p: Product, qty = 1, serialIds?: string[], unitId?: string) {
      setLines(prev => {
        let next: CartLine[];
        const ex = prev.find(l => l.productId === p.id && !l.priceOverride && (l.pack?.unitId ?? null) === (unitId ?? null));
        const packed = unitId ? packFor(db, p, unitId, qty) : null;
        if (ex?.pack) {
          next = prev.map(l => (l === ex ? withCount(l, ex.pack!.qty + qty) : l));
          setSelected(ex.key);
        } else if (ex) {
          next = prev.map(l => (l === ex ? { ...l, qty: Math.round((l.qty + qty) * 1000) / 1000, serialIds: serialIds ? [...(l.serialIds ?? []), ...serialIds] : l.serialIds } : l));
          setSelected(ex.key);
        } else {
          const key = `${p.id}-${packed ? `${packed.pack!.factor}-` : ""}${Date.now().toString(36)}`;
          next = [...prev, { key, productId: p.id, qty, unitPrice: p.price, discount: NONE, serialIds, ...packed }];
          setSelected(key);
        }
        return reprice(next, customer);
      });
      setIdemKey(newKey());
    },
    setQty(key: string, qty: number) {
      setLines(prev => reprice(prev.map(l => (l.key === key ? withCount(l, qty) : l)), customer));
      setIdemKey(newKey());
    },
    /** Piece or carton (null = the product's own unit). A typed price was for the other unit, so it goes. */
    setUnit(key: string, unitId: string | null) {
      setLines(prev => reprice(prev.map(l => { const p = l.key === key ? db.products.find(x => x.id === l.productId) : undefined; return p ? switchUnit(db, p, l, unitId) : l; }), customer));
      setIdemKey(newKey());
    },
    setSerials(key: string, serialIds: string[]) {
      setLines(prev => reprice(prev.map(l => (l.key === key ? { ...l, serialIds, qty: serialIds.length } : l)).filter(l => l.qty > 0), customer));
      setIdemKey(newKey());
    },
    setPrice(key: string, unitPrice: number) {
      setLines(prev => reprice(prev.map(l => (l.key === key ? { ...l, unitPrice, priceOverride: true, priceListId: null, pack: l.pack && { ...l.pack, price: unitPrice } } : l)), customer));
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
    loadQuote(q: QuotationView) {
      api.load(quoteLines(q), q.customerId, q.cartDiscount);
      setFromQuote(q);
    },
    load(ls: CartLine[], custId: string | null, d: Discount) {
      setFromQuote(null);
      setLines(reprice(ls, db.customers.find(c => c.id === custId) ?? null));
      setCustomerId(custId);
      setCartDiscount(d);
      setCouponState("");
      setSelected(ls[ls.length - 1]?.key ?? null);
      setApprovedBy(null);
      setIdemKey(newKey());
    },
    /** The shop's prices changed while the cart was open: show today's. */
    refreshPrices() {
      setLines(prev => reprice(prev, customer));
      setIdemKey(newKey());
    },
    clear() {
      setFromQuote(null);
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
    () => quote ? priceCart(withQuotedTax(db, quote), lines, cartDiscount, { now: mockNow(), customerId, coupon: null, features: {} }) : priceCart(db, lines, cartDiscount, { now: mockNow(), customerId, coupon: coupon || null, features }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, lines, cartDiscount, customerId, coupon, fKey, quote],
  );
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const discountPct = effectiveDiscountPct(lines, cartDiscount);
  const floorLines = useMemo(() => belowFloor(db, lines, branchId), [db, lines, branchId]);
  /** a dealer level (pack.wholesale): the least of a product, the least of a sale */
  const levelIssues = useMemo(() => (levelsOn && features.groups ? levelProblems(db, customer, lines, priced.subtotal - priced.discountTotal) : []), [db, customer, lines, priced, levelsOn, features.groups]);
  return { ...api, priced, count, discountPct, floorLines, levelIssues };
}
export type PosCart = ReturnType<typeof usePosCart>;
