// TSPL (TSC, Xprinter label printers) and ZPL (Zebra) label programs (docs/phase-G §3 labels).
export type LabelItem = { name: string; price: string; sku?: string; barcode?: string; shop?: string; mrp?: string };
export type LabelSize = "38x25" | "50x25" | "50x30";
const mm = (s: LabelSize) => s.split("x").map(Number) as [number, number];
const DOTS_PER_MM = 8; // 203 dpi
const q = (s: string) => s.replace(/"/g, "'").replace(/[^\x20-\x7e]/g, "?");

export function tsplLabel(item: LabelItem, size: LabelSize, opts: { barcode: "code128" | "ean13"; copies?: number }): string {
  const [w, h] = mm(size);
  const out = [`SIZE ${w} mm,${h} mm`, "GAP 2 mm,0 mm", "DIRECTION 1", "CLS"];
  let y = 8;
  if (item.shop) { out.push(`TEXT 8,${y},"1",0,1,1,"${q(item.shop)}"`); y += 18; }
  out.push(`TEXT 8,${y},"2",0,1,1,"${q(item.name).slice(0, Math.floor((w * DOTS_PER_MM - 16) / 12))}"`); y += 26;
  if (item.barcode) {
    const type = opts.barcode === "ean13" && /^\d{12,13}$/.test(item.barcode) ? "EAN13" : "128";
    out.push(`BARCODE 8,${y},"${type}",${Math.max(40, h * DOTS_PER_MM - y - 60)},1,0,2,2,"${q(item.barcode)}"`);
    y = h * DOTS_PER_MM - 30;
  }
  out.push(`TEXT 8,${y},"3",0,1,1,"${q(item.price)}"`);
  if (item.mrp) out.push(`TEXT ${w * DOTS_PER_MM - 120},${y + 6},"1",0,1,1,"MRP ${q(item.mrp)}"`);
  out.push(`PRINT ${Math.max(1, opts.copies ?? 1)},1`);
  return out.join("\r\n") + "\r\n";
}

export function zplLabel(item: LabelItem, size: LabelSize, opts: { barcode: "code128" | "ean13"; copies?: number }): string {
  const [w] = mm(size);
  const bc = opts.barcode === "ean13" && item.barcode && /^\d{12,13}$/.test(item.barcode) ? `^BEN,50,Y,N^FD${item.barcode.slice(0, 12)}^FS` : item.barcode ? `^BCN,50,Y,N,N^FD${q(item.barcode)}^FS` : "";
  return [
    "^XA", `^PW${w * DOTS_PER_MM}`,
    item.shop ? `^FO10,8^A0N,18,18^FD${q(item.shop)}^FS` : "",
    `^FO10,28^A0N,24,24^FD${q(item.name)}^FS`,
    bc ? `^FO10,56${bc}` : "",
    `^FO10,140^A0N,30,30^FD${q(item.price)}^FS`,
    `^PQ${Math.max(1, opts.copies ?? 1)}`, "^XZ",
  ].filter(Boolean).join("\n");
}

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
