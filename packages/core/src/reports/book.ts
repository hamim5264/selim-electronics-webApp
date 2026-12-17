// Puts documents (goods in, goods sold) and stock movements together into the lines of the Mushak registers.
import type { BookEntry, BookFact } from "./facts.ts";
import { round3 } from "./kit.ts";

/** A line of a goods receipt or of an invoice. `cost`: all of it, at cost. `kept`: the goods are kept in stock. */
export type BookLine = Omit<BookEntry, "stock" | "kind"> & { kind: "purchase" | "sale"; ref: string; cost: number; kept: boolean };
/** Stock that moved, added up per document, product and reason. A sale's goods count on the day of the sale. */
export type BookMove = { ref: string; productId: string; product: string; at: string; reason: string; doc: string; qty: number; value: number };

const WHY: Record<string, string> = {
  opening: "প্রারম্ভিক মজুদ (opening stock)", sale: "সেট/অনলাইন অর্ডারের অংশ (part of a set or online order)", return: "ক্রেতার ফেরত (customer return)", grn: "ক্রয় (purchase)", void: "বাতিল বিক্রয় (cancelled sale)",
  transfer_out: "শাখায় স্থানান্তর (sent to a branch)", transfer_in: "শাখা হইতে প্রাপ্ত (received from a branch)", transfer_loss: "স্থানান্তরে ক্ষতি (lost in transfer)", supplier_return: "সরবরাহকারীকে ফেরত (returned to supplier)",
  damaged: "নষ্ট (damaged)", lost: "হারানো (lost)", found: "পাওয়া গেছে (found)", expired: "মেয়াদোত্তীর্ণ (expired)", internal_use: "নিজ ব্যবহার (own use)", correction: "সংশোধন (correction)", count: "মজুদ গণনা (stock count)", service: "সার্ভিসিং-এ ব্যবহৃত (used in a repair or claim)",
};
const NOBODY = { name: "", address: "", id: "" };

/** Every unit that moved ends up on exactly one line, so opening + lines = closing for each product. */
export function bookFact(opening: BookFact["opening"], lines: BookLine[], moves: BookMove[]): BookFact {
  const key = (ref: string, productId: string) => `${ref}|${productId}`, docs = new Map<string, BookEntry[]>(), entries: BookEntry[] = [], taken = new Map<string, { qty: number; value: number }>();
  const own = new Map(moves.filter((m) => m.reason === "sale" || m.reason === "grn").map((m) => [key(m.ref, m.productId), m]));
  for (const { ref, cost, kept, ...l } of lines) {
    const k = key(ref, l.productId), sign = l.kind === "sale" ? -1 : 1, moved = own.has(k);
    const stock = !kept ? null : moved ? { qty: sign * l.qty, value: sign * cost } : { qty: 0, value: 0 };
    const e: BookEntry = { ...l, stock };
    entries.push(e);
    if (stock && moved) {
      const t = taken.get(k) ?? { qty: 0, value: 0 };
      taken.set(k, { qty: round3(t.qty + stock.qty), value: t.value + stock.value });
      docs.set(k, [...(docs.get(k) ?? []), e]);
    }
  }
  for (const m of moves) {
    const k = key(m.ref, m.productId), t = own.get(k) === m ? taken.get(k) : undefined;
    const qty = round3(m.qty - (t?.qty ?? 0)), value = m.value - (t?.value ?? 0);
    const last = t && docs.get(k)!.at(-1)!;
    if (last?.stock && !qty) last.stock = { qty: last.stock.qty, value: last.stock.value + value }; // a rounding difference
    else if (qty || value) entries.push({ at: m.at, kind: "other", productId: m.productId, product: m.product, stock: { qty, value }, qty: Math.abs(qty), value: 0, sd: 0, vat: 0, party: NOBODY, doc: "", docAt: "", remark: `${WHY[m.reason] ?? m.reason} ${m.doc} ${qty > 0 ? "+" : "−"}${Math.abs(qty)}`.replace(/ +/g, " ") });
  }
  return { opening, entries };
}

/** A total shared over lines by their weight; the last line takes the difference, so the shares add up. */
export function shareOut(total: number, weights: number[]): number[] {
  const all = weights.reduce((s, w) => s + w, 0);
  let left = total;
  return weights.map((w, i) => { const n = i === weights.length - 1 ? left : all ? Math.round((total * w) / all) : 0; left -= n; return n; });
}
