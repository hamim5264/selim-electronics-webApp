// Price and tax maths for the POS (docs/phase-C §5.1). Pure and integer-paisa: phase H runs the same
// code in the Worker, so the receipt the cashier sees is the one the server stores.

export type Discount = { kind: "fixed" | "pct"; value: number };
/** A line sold in another unit (2 cartons). `qty` beside it stays in the product's own unit; the money is this qty × this price. */
export type PackQty = { qty: number; price: number };
export type MathLine = {
  pack?: PackQty;
  unitPrice: number; // paisa per unit
  qty: number; // may be fractional (kg)
  discount?: Discount; // fixed = paisa off the whole line
  /** automatic promotion discount in paisa, applied after the line discount (phase D engine) */
  promoDiscount?: number;
  vatRate: number; // %
  sdRate?: number; // % supplementary duty, applied before VAT
  priceIncludesVat: boolean;
};
export type LineResult = {
  gross: number; lineDiscount: number; promoDiscount: number; cartDiscount: number; net: number;
  /** value before SD and VAT */ base: number; sd: number; vat: number; total: number;
};
export type CartResult = {
  lines: LineResult[];
  subtotal: number; // Σ gross
  discountTotal: number; // line + promotion + cart discounts
  sdTotal: number;
  vatTotal: number;
  rounding: number;
  total: number;
};

/** Round half away from zero to a whole paisa (JS Math.round rounds −0.5 up). */
export const roundHalfUp = (x: number) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9);

/** What a line costs before discounts. The only place a quantity meets a price. */
export const lineGross = (l: { unitPrice: number; qty: number; pack?: PackQty }) => roundHalfUp(l.pack ? l.pack.price * l.pack.qty : l.unitPrice * l.qty);

export function discountAmount(d: Discount | undefined, of: number): number {
  if (!d || !d.value) return 0;
  const raw = d.kind === "pct" ? roundHalfUp((of * Math.min(100, Math.max(0, d.value))) / 100) : roundHalfUp(d.value);
  return Math.max(0, Math.min(of, raw));
}

/** Split `amount` across `weights` pro rata; the remainders go to the largest fractions (sum is exact). */
export function spreadLargestRemainder(amount: number, weights: number[]): number[] {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (!amount || total <= 0) return weights.map(() => 0);
  const exact = weights.map(w => (Math.max(0, w) * amount) / total);
  const out = exact.map(Math.floor);
  let left = amount - out.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].i] += 1;
  return out;
}

/** SD then VAT on one line's net value. */
export function taxLine(net: number, vatRate: number, sdRate: number, inclusive: boolean) {
  if (inclusive) {
    const factor = (1 + sdRate / 100) * (1 + vatRate / 100);
    const base = roundHalfUp(net / factor);
    const sd = roundHalfUp((base * sdRate) / 100);
    const vat = net - base - sd;
    return { base, sd, vat, total: net };
  }
  const sd = roundHalfUp((net * sdRate) / 100);
  const vat = roundHalfUp(((net + sd) * vatRate) / 100);
  return { base: net, sd, vat, total: net + sd + vat };
}

export function computeCart(lines: MathLine[], cartDiscount?: Discount, opts: { rounding?: boolean; step?: 1 | 5 } = {}): CartResult {
  const gross = lines.map(lineGross);
  const lineDisc = lines.map((l, i) => discountAmount(l.discount, gross[i]));
  const promo = lines.map((l, i) => Math.max(0, Math.min(gross[i] - lineDisc[i], roundHalfUp(l.promoDiscount ?? 0))));
  const afterLine = gross.map((g, i) => g - lineDisc[i] - promo[i]);
  const cartTotal = discountAmount(cartDiscount, afterLine.reduce((s, x) => s + x, 0));
  const share = spreadLargestRemainder(cartTotal, afterLine);
  const results: LineResult[] = lines.map((l, i) => {
    const net = afterLine[i] - share[i];
    const t = taxLine(net, l.vatRate, l.sdRate ?? 0, l.priceIncludesVat);
    return { gross: gross[i], lineDiscount: lineDisc[i], promoDiscount: promo[i], cartDiscount: share[i], net, ...t };
  });
  const sum = (f: (r: LineResult) => number) => results.reduce((s, r) => s + f(r), 0);
  const raw = sum(r => r.total);
  const step = (opts.step ?? 1) * 100;
  const rounded = opts.rounding ? roundHalfUp(raw / step) * step : raw;
  return {
    lines: results,
    subtotal: sum(r => r.gross),
    discountTotal: sum(r => r.lineDiscount + r.promoDiscount + r.cartDiscount),
    sdTotal: sum(r => r.sd),
    vatTotal: sum(r => r.vat),
    rounding: rounded - raw,
    total: rounded,
  };
}

/** Quick-cash buttons for an amount due: exact, then the next round notes. */
export function quickCash(due: number): number[] {
  if (due <= 0) return [];
  const notes = [5000, 10000, 20000, 50000, 100000, 200000, 500000];
  const out = new Set<number>([due]);
  for (const n of notes) {
    const v = Math.ceil(due / n) * n;
    if (v > due) out.add(v);
    if (out.size >= 5) break;
  }
  return [...out].sort((a, b) => a - b);
}

/** Change for a split tender: only cash can be over-tendered. */
export function settle(due: number, payments: { method: string; amount: number }[]) {
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const nonCash = payments.filter(p => p.method !== "cash").reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, due - paid);
  const change = Math.max(0, paid - due);
  return { paid, remaining, change, valid: remaining === 0 && nonCash <= due && change <= payments.filter(p => p.method === "cash").reduce((s, p) => s + p.amount, 0) };
}

/** Weighted average cost after receiving stock (docs §5.5). Negative on-hand counts as zero. */
export function weightedAvgCost(onHand: number, avg: number, recvQty: number, recvCost: number): number {
  const base = Math.max(0, onHand);
  if (base + recvQty <= 0) return recvCost;
  return roundHalfUp((base * avg + recvQty * recvCost) / (base + recvQty));
}

/** Spread landed charges over lines by value (largest remainder, so the sum is exact). Returns per-unit extra. */
export function landedPerUnit(lines: { qty: number; cost: number }[], charges: number): number[] {
  const shares = spreadLargestRemainder(charges, lines.map(l => l.qty * l.cost));
  return shares.map((s, i) => (lines[i].qty > 0 ? roundHalfUp(s / lines[i].qty) : 0));
}

/** Scale barcode: prefix + item code + value (+ check digit). Value is grams or paisa. */
/** Scale label: prefix + item code + value. Weight is in kg with `decimals` places (default 3: grams); price in taka with `decimals` places (default 2: poisha). */
export function parseScaleBarcode(code: string, cfg: { prefix: string; itemDigits: number; valueDigits: number; mode: "weight" | "price"; decimals?: number }) {
  if (!/^\d+$/.test(code) || !code.startsWith(cfg.prefix)) return null;
  const need = cfg.prefix.length + cfg.itemDigits + cfg.valueDigits;
  if (code.length < need) return null;
  const item = code.slice(cfg.prefix.length, cfg.prefix.length + cfg.itemDigits);
  const value = Number(code.slice(cfg.prefix.length + cfg.itemDigits, need));
  return cfg.mode === "weight" ? { item, qty: value / 10 ** (cfg.decimals ?? 3) } : { item, price: Math.round((value * 100) / 10 ** (cfg.decimals ?? 2)) };
}
