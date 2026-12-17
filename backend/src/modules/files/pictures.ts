import type { Request } from "express";
import sharp from "sharp";
import { MAX_PICTURE_BYTES } from "@devengine/contracts/pictures";
import { AppError } from "../../common/errors/app-error.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { newId } from "../../common/ids.js";
import type { FileStorage } from "../../storage/storage.js";

/**
 * Small pictures everybody may see: photos of people, logos, tab icons. What somebody sends is never kept: it is decoded
 * and drawn again in one size, which drops where a photo was taken and anything that isn't a picture.
 */
const KINDS = {
  /** a face: the middle of the picture, square */ avatar: { ext: "md.webp", mime: "image/webp" },
  /** whole, at most 640 × 320, clear background */ logo: { ext: "logo.png", mime: "image/png" },
  /** square with a clear edge: PNG, because not every browser takes WebP for a tab */ icon: { ext: "icon.png", mime: "image/png" },
  /** whole, at most 1600 × 900: screenshots and adverts */ wide: { ext: "lg.webp", mime: "image/webp" },
} as const;
export type PictureKind = keyof typeof KINDS;
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const MAX_PIXELS = 50_000_000;

async function draw(bytes: Buffer, kind: PictureKind): Promise<Buffer> {
  try {
    const p = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate();
    if (kind === "avatar") return await p.resize(400, 400, { fit: "cover" }).flatten({ background: "#ffffff" }).webp({ quality: 84 }).toBuffer();
    if (kind === "logo") return await p.resize(640, 320, { fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
    if (kind === "wide") return await p.resize(1600, 900, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return await p.resize(192, 192, { fit: "contain", background: CLEAR }).png({ compressionLevel: 9 }).toBuffer();
  } catch {
    throw new AppError("validation_failed", "This picture can't be read. Use a JPG, PNG or WebP.", [{ path: "picture", message: "unreadable" }]);
  }
}

export const isPicture = (bytes: Buffer): Promise<boolean> => draw(bytes, "icon").then(() => true, () => false);

/** Draws the picture and stores it; answers its key. `id`: the name of the file, a new one when left out. */
export async function putPicture(files: FileStorage, folder: string, bytes: Buffer, kind: PictureKind, id: string = newId()): Promise<string> {
  const key = `${folder}/img/${id}-${KINDS[kind].ext}`;
  await files.put(key, await draw(bytes, kind), KINDS[kind].mime);
  return key;
}

/**
 * Stores a new picture (or none), lets `save` write its key and tell the old one, then removes the old file. A save that
 * fails leaves nothing behind.
 */
export async function swapPicture(files: FileStorage, folder: string, bytes: Buffer | null, kind: PictureKind, save: (key: string | null) => Promise<string | null | undefined>): Promise<string | null> {
  const key = bytes ? await putPicture(files, folder, bytes, kind) : null;
  let old: string | null | undefined;
  try {
    old = await save(key);
  } catch (e) {
    if (key) await files.remove(key).catch(() => undefined);
    throw e;
  }
  if (old && old !== key) await files.remove(old).catch(() => undefined);
  return key;
}

/** The picture of a PUT: its bytes are the body (app.setup.ts reads them). */
export function pictureOf(req: Request): Buffer {
  const b = req.body as unknown;
  if (!Buffer.isBuffer(b) || !b.length) throw new AppError("validation_failed", "Send a JPG, PNG or WebP picture.", [{ path: "picture", message: "type" }]);
  if (b.length > MAX_PICTURE_BYTES) throw new AppError("validation_failed", "This picture is too big. Use one under 5 MB.", [{ path: "picture", message: "size" }]);
  return b;
}

/** A picture kept in a form as a data address, and a file name that is always the same for the same picture. */
export function dataPicture(dataUrl: string | undefined): { bytes: Buffer; id: string } | null {
  if (!dataUrl) return null;
  const h = sha256(dataUrl);
  return { bytes: Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"), id: [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join("-") };
}
export const pictureKey = (folder: string, id: string, kind: PictureKind): string => `${folder}/img/${id}-${KINDS[kind].ext}`;
