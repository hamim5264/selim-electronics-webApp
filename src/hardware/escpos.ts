// ESC/POS command encoder for 58/80 mm thermal printers (docs/phase-G §4 printing pipeline).
// Text mode is English only (code page 437); Bangla always goes through raster images (raster.ts).
import type { Bitmap } from "./raster";

const ESC = 0x1b, GS = 0x1d, LF = 0x0a;

export class EscPos {
  private chunks: number[] = [];
  /** ESC @: reset the printer */
  init() { return this.raw(ESC, 0x40); }
  raw(...bytes: number[]) { this.chunks.push(...bytes); return this; }
  /** ASCII text; anything outside code page 437's printable ASCII becomes "?" */
  text(s: string) { for (const ch of s) { const c = ch.charCodeAt(0); this.chunks.push(c >= 0x20 && c < 0x7f ? c : c === 0x0a ? LF : 0x3f); } return this; }
  line(s = "") { return this.text(s).raw(LF); }
  /** ESC a n: 0 left, 1 centre, 2 right */
  align(a: "left" | "center" | "right") { return this.raw(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2); }
  /** ESC E n */
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  /** GS ! n: width and height multipliers 1–8 */
  size(w = 1, h = 1) { return this.raw(GS, 0x21, ((Math.min(8, w) - 1) << 4) | (Math.min(8, h) - 1)); }
  /** ESC d n: feed n lines */
  feed(n = 1) { return this.raw(ESC, 0x64, Math.max(0, Math.min(255, n))); }
  /** GS V 66 0: feed and partial cut */
  cut() { return this.raw(GS, 0x56, 0x42, 0x00); }
  /** ESC p m t1 t2: pulse the cash drawer on pin 2 */
  drawer() { return this.raw(ESC, 0x70, 0x00, 0x19, 0xfa); }
  /**
   * GS v 0: print a 1-bit raster image. Sent in bands of at most 255 rows so older printers' buffers don't overflow.
   * Bitmap rows are packed MSB-first, 1 = black.
   */
  raster(bmp: Bitmap) {
    const bytesPerRow = Math.ceil(bmp.width / 8);
    for (let y0 = 0; y0 < bmp.height; y0 += 255) {
      const h = Math.min(255, bmp.height - y0);
      this.raw(GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, h & 0xff, h >> 8);
      for (let y = y0; y < y0 + h; y++) for (let x = 0; x < bytesPerRow; x++) this.chunks.push(bmp.data[y * bytesPerRow + x]);
    }
    return this;
  }
  bytes() { return Uint8Array.from(this.chunks); }
}

/** Printable dots per line: 384 for 58 mm, 576 for 80 mm (203 dpi heads). */
export const dotsFor = (paper: 58 | 80) => (paper === 58 ? 384 : 576);
/** Characters per line in font A text mode. */
export const colsFor = (paper: 58 | 80) => (paper === 58 ? 32 : 48);

/** Left text and right text on one line, padded to the paper width. */
export function twoCol(left: string, right: string, cols: number) {
  const l = left.slice(0, Math.max(0, cols - right.length - 1));
  return l + " ".repeat(Math.max(1, cols - l.length - right.length)) + right;
}

/** The test page every printer profile can print. */
export function testPage(o: { shop: string; paper: 58 | 80; autoCut: boolean; drawerKick: boolean; at: Date }) {
  const cols = colsFor(o.paper);
  const p = new EscPos().init().align("center").bold(true).size(2, 2).line(o.shop.slice(0, cols / 2)).size(1, 1).bold(false)
    .line("Printer test").line(o.at.toISOString().slice(0, 16).replace("T", " ")).align("left").line("-".repeat(cols))
    .line(twoCol("Paper", `${o.paper} mm`, cols)).line(twoCol("Characters per line", String(cols), cols)).line(twoCol("Dots per line", String(dotsFor(o.paper)), cols))
    .line("-".repeat(cols)).align("center").line("If you can read this, it works.").feed(3);
  if (o.autoCut) p.cut();
  if (o.drawerKick) p.drawer();
  return p.bytes();
}
