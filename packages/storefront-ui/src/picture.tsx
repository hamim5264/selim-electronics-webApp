// Pictures somebody picks: made small in the browser before they travel, so a 12 MB photo from a phone uploads at once.
export const PICTURE_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml";

async function open(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (file.type !== "image/svg+xml" && typeof createImageBitmap === "function") {
    const b = await createImageBitmap(file); // turned the right way up, as the phone noted it
    return { img: b, w: b.width, h: b.height, close: () => b.close() };
  }
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  await img.decode().catch(e => { URL.revokeObjectURL(url); throw e; });
  // an SVG without a size of its own says 0
  return { img, w: img.naturalWidth || 512, h: img.naturalHeight || 512, close: () => URL.revokeObjectURL(url) };
}

/** The whole picture inside w × h (`cover`: the middle of it, filling w × h). PNG keeps a clear background; photos become JPEG. */
export async function shrink(file: Blob, o: { w: number; h: number; cover?: boolean; type: "image/png" | "image/jpeg" }): Promise<Blob> {
  const p = await open(file);
  try {
    const big = Math.max(p.w, p.h) < Math.max(o.w, o.h) && file.type === "image/svg+xml"; // drawings may grow, photos not
    const k = o.cover ? Math.max(o.w / p.w, o.h / p.h) : Math.min(big ? Infinity : 1, o.w / p.w, o.h / p.h);
    const w = o.cover ? Math.round(Math.min(o.w, p.w * Math.max(1, k))) : Math.max(1, Math.round(p.w * k)), h = o.cover ? Math.round(Math.min(o.h, p.h * Math.max(1, k))) : Math.max(1, Math.round(p.h * k));
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d")!;
    if (o.type === "image/jpeg") { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); }
    x.imageSmoothingQuality = "high";
    x.drawImage(p.img, (w - p.w * k) / 2, (h - p.h * k) / 2, p.w * k, p.h * k);
    return await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("no picture"))), o.type, 0.9));
  } finally {
    p.close();
  }
}

export const toDataUrl = (b: Blob): Promise<string> => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});
