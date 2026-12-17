// Read barcodes with the camera. Android and Mac have a reader in the browser; on the others (iPhone, Windows) ours is
// loaded, only then.
/* eslint-disable @typescript-eslint/no-explicit-any */
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];
export type FrameReader = (video: HTMLVideoElement) => Promise<string | null>;

export async function frameReader(): Promise<FrameReader> {
  const Native = (globalThis as any).BarcodeDetector;
  const has: string[] = (await Native?.getSupportedFormats?.().catch(() => [])) ?? [];
  if (has.includes("ean_13") && has.includes("code_128")) {
    const d = new Native({ formats: FORMATS.filter(f => has.includes(f)) });
    return async v => ((await d.detect(v)) as { rawValue: string }[])[0]?.rawValue || null;
  }
  const read = await greyReader();
  const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true })!;
  return async v => {
    if (!v.videoWidth) return null;
    const k = Math.min(1, 900 / v.videoWidth);
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    x.drawImage(v, 0, 0, c.width, c.height);
    const px = x.getImageData(0, 0, c.width, c.height).data, grey = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < grey.length; i++) grey[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
    return read(grey, c.width, c.height);
  };
}

/** The reader we bring ourselves: grey picture in, code out. */
export async function greyReader(): Promise<(grey: Uint8ClampedArray, w: number, h: number) => string | null> {
  const z = await import("@zxing/library");
  const F = z.BarcodeFormat, reader = new z.MultiFormatReader();
  reader.setHints(new Map<any, any>([[z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.QR_CODE]], [z.DecodeHintType.TRY_HARDER, true]]));
  return (grey, w, h) => {
    try { return reader.decodeWithState(new z.BinaryBitmap(new z.HybridBinarizer(new z.RGBLuminanceSource(grey, w, h)))).getText() || null; } catch { return null; /* nothing in this frame */ } finally { reader.reset(); }
  };
}
/** The same code stays in front of the camera for many frames: it counts again after it was away for a moment. */
export class Once {
  private code = "";
  private seen = -Infinity;
  constructor(private readonly awayMs = 1200) {}
  fresh(code: string, at: number): boolean {
    const yes = code !== this.code || at - this.seen > this.awayMs;
    this.code = code;
    this.seen = at;
    return yes;
  }
}
