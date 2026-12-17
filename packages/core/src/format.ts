// Bangladesh number, money and date formatting (docs/00-architecture.md §11).
// Pure functions: safe to reuse in the Worker (phase H) and in tests.

export type Lang = "en" | "bn";
export type DigitStyle = "en" | "bn";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBnDigits(s: string): string {
  return s.replace(/[0-9]/g, d => BN_DIGITS[Number(d)]);
}

/** Normalise user input: Bangla digits → ASCII. Use before saving numbers, phones, BINs. */
export function toAsciiDigits(s: string): string {
  return s.replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d)));
}

/** Lakh/crore grouping: 12345678 → "1,23,45,678". */
export function groupIndian(intPart: string): string {
  const neg = intPart.startsWith("-");
  const s = neg ? intPart.slice(1) : intPart;
  if (s.length <= 3) return (neg ? "-" : "") + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + rest + "," + last3;
}

export function formatNumber(n: number, opts: { digits?: DigitStyle; decimals?: number } = {}): string {
  const decimals = opts.decimals ?? 0;
  const fixed = Math.abs(n).toFixed(decimals);
  const [i, f] = fixed.split(".");
  let out = (n < 0 ? "-" : "") + groupIndian(i) + (f ? "." + f : "");
  if (opts.digits === "bn") out = toBnDigits(out);
  return out;
}

/** Money is stored in paisa (integer). formatMoney(12500000) → "৳1,25,000". */
export function formatMoney(paisa: number, opts: { digits?: DigitStyle; decimals?: 0 | 2; symbol?: boolean } = {}): string {
  const taka = paisa / 100;
  const decimals = opts.decimals ?? (Number.isInteger(taka) ? 0 : 2);
  const body = formatNumber(Math.abs(taka), { digits: opts.digits, decimals });
  return (taka < 0 ? "-" : "") + (opts.symbol === false ? "" : "৳") + body;
}

/** Short money for charts and tiles: ৳1.25L, ৳3.4Cr, ৳850. */
export function formatMoneyShort(paisa: number, opts: { digits?: DigitStyle } = {}): string {
  const taka = paisa / 100;
  let out: string;
  if (Math.abs(taka) >= 1e7) out = `${trim(taka / 1e7)}Cr`;
  else if (Math.abs(taka) >= 1e5) out = `${trim(taka / 1e5)}L`;
  else if (Math.abs(taka) >= 1e3) out = `${trim(taka / 1e3)}K`;
  else out = String(Math.round(taka));
  out = "৳" + out;
  return opts.digits === "bn" ? toBnDigits(out) : out;
}

function trim(n: number) {
  return n.toFixed(2).replace(/\.?0+$/, "");
}

const DHAKA = "Asia/Dhaka";

/** DD/MM/YYYY in Asia/Dhaka. */
export function formatDate(iso: string | Date, opts: { digits?: DigitStyle; time?: boolean } = {}): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DHAKA,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(opts.time ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
  }).format(d);
  return opts.digits === "bn" ? toBnDigits(parts).replace(/\bam\b/i, "পূর্বাহ্ণ").replace(/\bpm\b/i, "অপরাহ্ণ") : parts;
}

/** The time of day in Dhaka: "08:29 pm". */
export function formatTime(iso: string | Date, opts: { digits?: DigitStyle } = {}): string {
  return formatDate(iso, { ...opts, time: true }).split(", ")[1] ?? "";
}

/** Bangladesh mobile → E.164. Accepts 01XXXXXXXXX, 8801…, +8801…, with Bangla digits too. */
export function normalizeBdPhone(input: string): string | null {
  const digits = toAsciiDigits(input).replace(/\D/g, "");
  const m = digits.match(/^(?:880|0)?(1[3-9]\d{8})$/);
  return m ? `+880${m[1]}` : null;
}
