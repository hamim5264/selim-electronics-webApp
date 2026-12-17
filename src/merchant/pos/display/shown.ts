// What of a sale the customer sees, worked out from the till's cart. Pure.
import { packText } from "@devengine/core/packs";
import type { PricedCart } from "@devengine/core/promotions";
import type { CartLine, SalePayment, ShopSettings, Tender } from "../../../data/shop/types";
import type { DisplayLine, DisplayState } from "./channel";

export type PayChoiceShown = { method: Tender; amount: number; number: string | null; qr: string | null };
const TO_NUMBER: Tender[] = ["bkash", "nagad", "rocket", "upay"];

/** Where the customer sends the money: the shop's own saved number, or its own Bangla QR. Other ways need nothing on screen. */
export function payShown(payments: SalePayment[], s: Pick<ShopSettings, "pay" | "payments">): PayChoiceShown[] {
  return payments.filter(p => p.amount > 0).map(p => {
    const wallets = s.pay.wallets as Record<string, { number: string } | undefined>;
    return {
      method: p.method, amount: p.amount,
      number: TO_NUMBER.includes(p.method) ? wallets[p.method]?.number || s.payments.walletNumber || null : null,
      qr: p.method === "bangla_qr" ? s.payments.qrImage || null : null,
    };
  });
}

/** `nameOf`, `pieceOf`: in the till's language. */
export function linesShown(lines: CartLine[], priced: PricedCart, o: { nameOf: (productId: string) => string; pieceOf: (productId: string) => string; bn: boolean; num: (n: string) => string }): DisplayLine[] {
  return lines.map((l, i) => {
    const r = priced.lines[i];
    const off = (r?.lineDiscount ?? 0) + (r?.promoDiscount ?? 0);
    const qty = l.pack ? packText(l.qty, { name: (o.bn && l.pack.nameBn) || l.pack.name, factor: l.pack.factor }, o.pieceOf(l.productId), o.num) : `${o.num(String(l.qty))} ${o.pieceOf(l.productId)}`;
    return { key: l.key, name: o.nameOf(l.productId), qty, price: l.pack ? l.pack.price : l.unitPrice, total: r?.total ?? 0, off };
  });
}

/** Pictures of the shop's website for when nothing is being sold: its banners, in order, each once. */
export function bannersOf(theme: { home?: unknown[] } | null | undefined): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (o.hidden === true || o.visible === false || o.enabled === false) return;
      for (const [k, x] of Object.entries(o)) {
        if (k === "image" && typeof x === "string" && /^(https?:)?\//.test(x)) out.push(x); else walk(x);
      }
    }
  };
  walk(theme?.home ?? []);
  return [...new Set(out)].slice(0, 8);
}

export const IDLE = (shop: DisplayState["shop"], digits: "en" | "bn", slides: string[]): DisplayState => ({ mode: "idle", shop, digits, lines: [], subtotal: 0, discount: 0, offers: [], total: 0, pay: [], change: 0, slides });
