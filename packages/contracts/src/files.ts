import { z } from "zod";
import { ImageUrls } from "./catalogue.ts";

/** Uploads: ask for a signed address, send the bytes there, then say it's complete (H2). */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const FileCreateInput = z.object({ kind: z.enum(["product_image", "store_image"]), mime: z.enum(IMAGE_TYPES), size: z.number().int().min(1).max(MAX_IMAGE_BYTES) });
export type FileCreateInput = z.infer<typeof FileCreateInput>;
/** PUT the file's bytes to `uploadUrl` with its content type before `expiresAt`. */
export const FileUpload = z.object({ id: z.string(), uploadUrl: z.string(), expiresAt: z.string() });
export type FileUpload = z.infer<typeof FileUpload>;
export const FileView = z.object({ id: z.string(), status: z.enum(["pending", "processing", "ready", "failed"]), error: z.string().nullable(), urls: ImageUrls.nullable() });
export type FileView = z.infer<typeof FileView>;
