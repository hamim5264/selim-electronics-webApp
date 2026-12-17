import sharp from "sharp";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import type { FileStorage } from "../../storage/storage.js";

/**
 * Pictures of paper slips and receipts. They may show a customer's signature, so they are never public: they are kept
 * under `<shop>/private/` and only sent through the API to people who may see the ledger.
 */
export async function storePhoto(files: FileStorage, tenantId: string, dataUrl: string | undefined): Promise<string | null> {
  if (!dataUrl) return null;
  let bytes: Buffer;
  try {
    // Decoding and encoding again also drops anything hidden in the file, such as where it was taken.
    bytes = await sharp(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"), { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch {
    throw new AppError("validation_failed", "This photo can't be read. Try another one.", [{ path: "photo", message: "unreadable" }]);
  }
  const key = `${tenantId}/private/${newId()}.webp`;
  await files.put(key, bytes, "image/webp");
  return key;
}

/** Runs `save` with the stored photo; a failed save doesn't leave the file behind. */
export async function withPhoto<T>(files: FileStorage, tenantId: string, dataUrl: string | undefined, save: (key: string | null) => Promise<T>): Promise<T> {
  const key = await storePhoto(files, tenantId, dataUrl);
  try {
    return await save(key);
  } catch (e) {
    if (key) await files.remove(key).catch(() => undefined);
    throw e;
  }
}

export async function readPhoto(files: FileStorage, key: string | null | undefined): Promise<Buffer> {
  const bytes = key ? await files.get(key) : null;
  if (!bytes) throw new AppError("not_found", "Photo not found.");
  return bytes;
}
