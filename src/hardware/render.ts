// A receipt or label as it is on screen → the dots a thermal printer prints. One way for everything: the shop's logo,
// Bangla, QR codes and bars all come out as they look. Only Chrome and Edge print directly, so this only has to work there.
import { rgbaToGrey, toBitmap, type Bitmap } from "./raster";

/** Fonts every computer has: the copy below is drawn without the page's own fonts, so both must be measured with these. */
export const PRINT_FONT = "Arial, 'Nirmala UI', 'Noto Sans Bengali UI', 'Bangla Sangam MN', sans-serif";

async function dataUrl(src: string): Promise<string | null> {
  if (src.startsWith("data:")) return src;
  try {
    const r = await fetch(src);
    if (!r.ok) return null;
    const b = await r.blob();
    return await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => ok(null); f.readAsDataURL(b); });
  } catch { return null; }
}

/** The element with every computed style written into it, pictures included. */
async function standalone(el: HTMLElement): Promise<Node> {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement | SVGElement>("*")], to = [copy, ...copy.querySelectorAll<HTMLElement | SVGElement>("*")];
  await Promise.all(from.map(async (a, i) => {
    const cs = getComputedStyle(a), b = to[i];
    let css = "";
    for (let k = 0; k < cs.length; k++) css += `${cs[k]}:${cs.getPropertyValue(cs[k])};`;
    b.setAttribute("style", css);
    b.removeAttribute("class");
    if (a instanceof HTMLImageElement && b instanceof HTMLImageElement) {
      b.removeAttribute("srcset");
      b.removeAttribute("loading");
      const src = await dataUrl(a.currentSrc || a.src);
      if (src) b.setAttribute("src", src); else b.removeAttribute("src");
    }
  }));
  copy.style.margin = "0";
  return copy;
}

/** `dots`: how many fit across the paper. */
export async function elementToBitmap(el: HTMLElement, dots: number): Promise<Bitmap> {
  await Promise.all([...el.querySelectorAll("img")].map(i => i.decode().catch(() => undefined)));
  const box = el.getBoundingClientRect(), k = dots / box.width, h = Math.max(1, Math.round(box.height * k));
  const xml = new XMLSerializer().serializeToString(await standalone(el));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dots}" height="${h}" viewBox="0 0 ${box.width} ${h / k}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: dots, height: h }), x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, dots, h);
  x.drawImage(img, 0, 0);
  const grey = rgbaToGrey(x.getImageData(0, 0, dots, h).data, dots, h);
  // logos and photos are dithered so light colours don't vanish; letters and bars stay sharp
  for (const i of el.querySelectorAll("img")) {
    const r = i.getBoundingClientRect();
    ditherPart(grey, dots, h, { x: Math.round((r.left - box.left) * k), y: Math.round((r.top - box.top) * k), w: Math.round(r.width * k), h: Math.round(r.height * k) });
  }
  return toBitmap(grey, dots, h, { threshold: 165 });
}

/** One rectangle of a grey picture in black and white dots. */
export function ditherPart(grey: Uint8ClampedArray, width: number, height: number, r: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), w = Math.min(width, r.x + r.w) - x0, h = Math.min(height, r.y + r.h) - y0;
  if (w <= 0 || h <= 0) return;
  const part = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) part[y * w + x] = grey[(y0 + y) * width + x0 + x];
  const b = toBitmap(part, w, h, { dither: true }), row = Math.ceil(w / 8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grey[(y0 + y) * width + x0 + x] = b.data[y * row + (x >> 3)] & (0x80 >> (x & 7)) ? 0 : 255;
}

// ── text only: for printers that are slow with pictures ──
export type Word = { x: number; y: number; text: string };
/** Bangla words, with the "/" before them, become spaces, so every other letter keeps its place. ৳ and Bangla digits stay. */
export const withoutBangla = (t: string) => t.replace(/(?:\s*\/\s*)?[\u0980-\u09e5\u09f0-\u09f1][\u0980-\u09e5\u09f0-\u09f1\s,।!?'’-]*/g, m => " ".repeat(m.length));
/** What code page 437 can print; null for a word with nothing it can. */
export function plainWord(t: string): string | null {
  const s = t.replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x9e6)).replace(/৳\s?/g, "Tk ").replace(/[–—−]/g, "-").replace(/[·•]/g, "-").replace(/×/g, "x").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/[^\x20-\x7e]/g, "");
  return s.trim() ? s : null;
}
/** Words at their places → lines of `cols` letters. `cell`: how wide one letter is on screen. */
export function wordsToLines(words: Word[], cell: number, cols: number): string[] {
  const rows: { y: number; words: Word[] }[] = [];
  for (const w of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - w.y) < cell) last.words.push(w); else rows.push({ y: w.y, words: [w] });
  }
  return rows.map(r => {
    let out = "";
    for (const w of r.words.sort((a, b) => a.x - b.x)) {
      const at = Math.min(Math.round(w.x / cell), cols - w.text.length);
      out = (out.length < at ? out.padEnd(at) : out && !out.endsWith(" ") ? `${out} ` : out) + w.text;
    }
    return out.slice(0, cols).trimEnd();
  }).filter(Boolean);
}
/** The element must be laid out in a fixed-width font already, so letters fall on the printer's columns. */
export function elementToLines(el: HTMLElement, cols: number): string[] {
  const box = el.getBoundingClientRect(), words: Word[] = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const m of withoutBangla(n.textContent ?? "").matchAll(/\S+/g)) {
      const text = plainWord(m[0]);
      if (!text) continue;
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (r.width) words.push({ x: r.left - box.left, y: r.top - box.top, text });
    }
  }
  return wordsToLines(words, box.width / cols, cols);
}
