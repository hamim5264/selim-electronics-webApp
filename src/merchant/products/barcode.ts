// Pure barcode encoders for labels (docs/phase-C §5.7): Code 128 (set B) and EAN-13.
// Each returns a module array: true = bar, false = space (one module = one narrow bar width).

// Code 128 bar/space widths for values 0–106 (106 = stop, 7 elements).
const C128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104;
const STOP = 106;

/** Code 128-B accepts printable ASCII (space to ~). */
export const code128Valid = (text: string) => text.length > 0 && /^[\x20-\x7e]+$/.test(text);

/** Symbol values for set B: start, data, checksum, stop. */
export function code128Values(text: string): number[] {
  if (!code128Valid(text)) throw new Error("Code 128-B needs printable ASCII");
  const data = [...text].map(c => c.charCodeAt(0) - 32);
  const check = (START_B + data.reduce((s, v, i) => s + v * (i + 1), 0)) % 103;
  return [START_B, ...data, check, STOP];
}

function widthsToModules(widths: string, out: boolean[]) {
  [...widths].forEach((w, i) => { for (let k = 0; k < Number(w); k++) out.push(i % 2 === 0); });
}

export function code128Modules(text: string): boolean[] {
  const out: boolean[] = [];
  for (const v of code128Values(text)) widthsToModules(C128[v], out);
  return out;
}

// EAN-13
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = L.map(p => [...p].map(b => (b === "0" ? "1" : "0")).join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Check digit for the first 12 digits. */
export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) throw new Error("EAN-13 needs 12 digits");
  const sum = [...first12].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}
export const ean13Valid = (code: string) => /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
/** 12 digits → full 13-digit code; 13 digits are returned as-is when valid. */
export function ean13Complete(code: string): string | null {
  if (/^\d{12}$/.test(code)) return code + ean13CheckDigit(code);
  return ean13Valid(code) ? code : null;
}

export function ean13Modules(code: string): boolean[] {
  const full = ean13Complete(code);
  if (!full) throw new Error("Not a valid EAN-13");
  const d = [...full].map(Number);
  let bits = "101";
  const parity = PARITY[d[0]];
  for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === "L" ? L : G)[d[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  bits += "101";
  return [...bits].map(b => b === "1");
}

/** A random in-store EAN-13 (prefix 2xx is reserved for in-store use). */
export function generateEan13(rand: () => number = Math.random): string {
  const body = "2" + Array.from({ length: 11 }, () => Math.floor(rand() * 10)).join("");
  return body + ean13CheckDigit(body);
}
