// TSPL (TSC, Xprinter label printers) and ZPL (Zebra) label programs (docs/phase-G §3 labels).
import type { Bitmap } from "./raster";
const DOTS_PER_MM = 8; // 203 dpi
/** EAN-13 check digit for a 12-digit body (internal barcodes start with the shop's prefix). */
export function ean13CheckDigit(body12: string): number {
  if (!/^\d{12}$/.test(body12)) throw new Error("EAN-13 needs 12 digits");
  const s = [...body12].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10;
}
/** Next internal barcode: prefix + zero-padded counter + check digit (13 digits). */
export function internalBarcode(prefix: string, n: number): string {
  const body = (prefix + String(n).padStart(12 - prefix.length, "0")).slice(0, 12);
  return body + ean13CheckDigit(body);
}

// ── a label drawn as it is on screen ──
const join = (parts: (string | Uint8Array)[]) => {
  const list = parts.map(p => (typeof p === "string" ? new TextEncoder().encode(p) : p)), out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of list) { out.set(p, at); at += p.length; }
  return out;
};
export const labelDots = (mmWide: number) => Math.round(mmWide * DOTS_PER_MM);
/** TSPL BITMAP: there 0 is a black dot. */
export const tsplBitmap = (b: Bitmap, size: { w: number; h: number }, copies: number) =>
  join([`SIZE ${size.w} mm,${size.h} mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP 0,0,${Math.ceil(b.width / 8)},${b.height},0,`, b.data.map(x => ~x & 0xff), `\r\nPRINT ${Math.max(1, copies)},1\r\n`]);
export const zplBitmap = (b: Bitmap, copies: number) =>
  join([`^XA^PW${b.width}^LL${b.height}^FO0,0^GFA,${b.data.length},${b.data.length},${Math.ceil(b.width / 8)},${[...b.data].map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase()}^FS^PQ${Math.max(1, copies)}^XZ\n`]);
