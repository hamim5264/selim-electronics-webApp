// Canvas → 1-bit bitmap for ESC/POS GS v 0 (docs/phase-G §4). Bangla text is always printed this way,
// because thermal printers have no Bangla font.
export type Bitmap = { width: number; height: number; /** rows packed MSB-first, 1 = black */ data: Uint8Array };

/** Pack greyscale (0–255 per pixel, row-major) into a 1-bit bitmap. Optional Floyd–Steinberg dithering for photos and logos. */
export function toBitmap(grey: ArrayLike<number>, width: number, height: number, opts: { threshold?: number; dither?: boolean } = {}): Bitmap {
  const t = opts.threshold ?? 128;
  const px = Float32Array.from(grey);
  const bytesPerRow = Math.ceil(width / 8);
  const data = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const old = px[i];
      const black = old < t;
      if (black) data[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      if (opts.dither) {
        const err = old - (black ? 0 : 255);
        if (x + 1 < width) px[i + 1] += (err * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) px[i + width - 1] += (err * 3) / 16;
          px[i + width] += (err * 5) / 16;
          if (x + 1 < width) px[i + width + 1] += err / 16;
        }
      }
    }
  }
  return { width, height, data };
}

/** RGBA (canvas ImageData) → greyscale with transparent pixels as white. */
export function rgbaToGrey(rgba: ArrayLike<number>, width: number, height: number): Uint8ClampedArray {
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0; i < width * height; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const lum = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    g[i] = Math.round(lum * a + 255 * (1 - a));
  }
  return g;
}

/** Draw lines of text (any script the browser can render, Bangla included) onto a canvas at the printer's dot width. */
export function textToBitmap(lines: { text: string; bold?: boolean; size?: number; align?: "left" | "center" | "right" }[], dots: number, font = "'Noto Sans Bengali', 'Inter', sans-serif"): Bitmap {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const lh = (s = 22) => Math.round(s * 1.35);
  const height = lines.reduce((h, l) => h + lh(l.size), 8);
  canvas.width = dots; canvas.height = height;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, dots, height);
  ctx.fillStyle = "#000"; ctx.textBaseline = "top";
  let y = 4;
  for (const l of lines) {
    const size = l.size ?? 22;
    ctx.font = `${l.bold ? 700 : 400} ${size}px ${font}`;
    ctx.textAlign = l.align ?? "left";
    ctx.fillText(l.text, l.align === "center" ? dots / 2 : l.align === "right" ? dots - 2 : 2, y);
    y += lh(size);
  }
  const img = ctx.getImageData(0, 0, dots, height);
  return toBitmap(rgbaToGrey(img.data, dots, height), dots, height);
}
