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
