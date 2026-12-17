// Smart paste (docs/phase-E §3.2): read a Messenger/WhatsApp order message (Bangla, English or both) and
// pre-fill the order form. Pure and unit-tested; the merchant always checks the result before saving.
import { ALL_DISTRICTS, DISTRICT_ALIASES, DISTRICT_BN, UPAZILAS, districtOfUpazila } from "./address.ts";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** Bangla digits → ASCII. */
export const toAsciiDigits = (s: string): string => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** What matching an item needs to know about a product. */
export type PasteProduct = { id: string; nameEn: string; nameBn?: string | null; sku?: string | null; kind: string; archivedAt?: string | Date | null };

export type PastedItem = { productId: string; qty: number; matched: string };
export type PasteResult = {
  name?: string; phone?: string; district?: string; upazila?: string; line?: string;
  items: PastedItem[];
  /** lines we could not place, shown to the merchant */ leftover: string[];
};

/** Bangladeshi mobile in local form (01XXXXXXXXX), or null. Accepts +880, 880, spaces and dashes. */
export function normalizePhone(raw: string): string | null {
  const digits = toAsciiDigits(raw).replace(/[^\d]/g, "");
  const m = digits.match(/(?:880)?(01[3-9]\d{8})$/) ?? digits.match(/^(?:880)?(01[3-9]\d{8})/);
  return m ? m[1] : null;
}
const PHONE = /(?:\+?\s*8\s*8\s*0[\s-]*)?0?1[3-9](?:[\s-]*\d){8}/;

const NAME_KEY = /^(?:name|nam|customer|নাম|গ্রাহক)\s*[:：-]\s*/i;
const ADDR_KEY = /^(?:address|addr|location|ঠিকানা|ঠিকানাঃ)\s*[:：-]\s*/i;
const PHONE_KEY = /^(?:phone|mobile|number|contact|mob|ফোন|মোবাইল|নম্বর|নাম্বার)\s*[:：-]?\s*/i;
const ITEM_KEY = /^(?:order|item|items|product|অর্ডার|পণ্য)\s*[:：-]\s*/i;
const GREETING = /^(?:hi|hello|assalamu|salam|আসসালামু|সালাম|ভাই|আপু|apu|vai|bhai)\b/i;

/** Quantity written next to an item: "2 pcs", "x2", "2x", "qty 2", "২টা", "2 টি", "দুইটা". */
function qtyIn(line: string): number | null {
  const words: Record<string, number> = { "এক": 1, "একটা": 1, "দুই": 2, "দুইটা": 2, "দুটো": 2, "তিন": 3, "তিনটা": 3, "চার": 4, "চারটা": 4, "পাঁচ": 5, "পাঁচটা": 5, one: 1, two: 2, three: 3, four: 4, five: 5 };
  const l = toAsciiDigits(line).toLowerCase();
  const pats = [/(?:qty|quantity|পরিমাণ)\s*[:=-]?\s*(\d{1,3})/, /[x×]\s*(\d{1,3})\b/, /\b(\d{1,3})\s*[x×]/, /(\d{1,3})\s*(?:pcs|pc|piece|pieces|ta|ti|টা|টি|খানা|পিস|জোড়া|pair)/, /^(\d{1,3})\s+\D/];
  for (const p of pats) { const m = l.match(p); if (m) return Number(m[1]); }
  for (const [w, n] of Object.entries(words)) if (new RegExp(`(^|\\s)${w}(\\s|$)`).test(l)) return n;
  return null;
}

const norm = (s: string) => toAsciiDigits(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Best product for a line: most of the product's name words appear in the line (English or Bangla name, or SKU). */
function matchProduct(line: string, products: PasteProduct[]): PasteProduct | null {
  const l = ` ${norm(line)} `;
  let best: { p: PasteProduct; score: number } | null = null;
  for (const p of products) {
    if (p.archivedAt || p.kind === "variant_parent") continue;
    if (p.sku && l.includes(` ${p.sku.toLowerCase()} `)) return p;
    for (const name of [p.nameEn, p.nameBn ?? ""]) {
      const words = norm(name).split(" ").filter(w => w.length > 1 && !/^\d+$/.test(w));
      if (!words.length) continue;
      const hit = words.filter(w => l.includes(` ${w} `) || (w.length > 4 && l.includes(w.slice(0, -1)))).length;
      const score = hit / words.length + (hit >= 2 ? 0.2 : 0);
      if (hit && score >= 0.5 && (!best || score > best.score)) best = { p, score };
    }
  }
  return best?.p ?? null;
}

export function findDistrict(text: string): string | null {
  const l = ` ${norm(text)} `;
  for (const [alias, d] of Object.entries(DISTRICT_ALIASES)) if (l.includes(` ${alias} `)) return d;
  for (const d of ALL_DISTRICTS) if (l.includes(` ${norm(d)} `)) return d;
  for (const [d, bn] of Object.entries(DISTRICT_BN)) if (text.includes(bn)) return d;
  return null;
}
export function findUpazila(text: string, district?: string | null): string | null {
  const l = ` ${norm(text)} `;
  const pool = district && UPAZILAS[district] ? UPAZILAS[district] : Object.values(UPAZILAS).flat();
  return pool.find(u => l.includes(` ${norm(u)} `)) ?? null;
}

export function parseOrderMessage(text: string, products: PasteProduct[]): PasteResult {
  const out: PasteResult = { items: [], leftover: [] };
  const lines = text.split(/\r?\n|।/).map(x => x.trim()).filter(Boolean);
  const addItem = (p: PasteProduct, qty: number, matched: string) => {
    const ex = out.items.find(i => i.productId === p.id);
    if (ex) ex.qty += qty; else out.items.push({ productId: p.id, qty, matched });
  };
  for (const raw of lines) {
    let line = raw;
    const phoneHit = toAsciiDigits(line).match(PHONE);
    if (phoneHit && !out.phone) {
      out.phone = normalizePhone(phoneHit[0]) ?? undefined;
      line = toAsciiDigits(line).replace(phoneHit[0], " ").replace(PHONE_KEY, "").trim();
      if (!line) continue;
    }
    if (NAME_KEY.test(line)) { out.name = line.replace(NAME_KEY, "").trim(); continue; }
    if (ADDR_KEY.test(line)) { out.line = line.replace(ADDR_KEY, "").trim(); continue; }
    const itemLine = ITEM_KEY.test(line) ? line.replace(ITEM_KEY, "") : line;
    // a line can hold several items: "1 fan, 2 bulb"
    const parts = itemLine.split(/,|;|\+| and | আর | এবং /).map(x => x.trim()).filter(Boolean);
    let placed = false;
    for (const part of parts) {
      const p = matchProduct(part, products);
      if (p) { addItem(p, qtyIn(part) ?? 1, part); placed = true; }
    }
    if (placed) continue;
    if (findDistrict(line) || findUpazila(line)) { out.line = out.line ? `${out.line}, ${line}` : line; continue; }
    if (!out.name && !GREETING.test(line) && line.split(" ").length <= 4 && !/\d/.test(line)) { out.name = line; continue; }
    if (!GREETING.test(line)) out.leftover.push(raw);
  }
  const where = out.line ?? text;
  out.district = findDistrict(where) ?? findDistrict(text) ?? undefined;
  out.upazila = findUpazila(where, out.district) ?? findUpazila(text, out.district) ?? undefined;
  if (!out.district && out.upazila) out.district = districtOfUpazila(out.upazila) || undefined;
  return out;
}
