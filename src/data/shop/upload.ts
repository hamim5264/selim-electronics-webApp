// Sends a picture to the server: ask for a signed address, send the bytes there, wait until its sizes are made.
import { IMAGE_TYPES, MAX_IMAGE_BYTES, type FileCreateInput, type FileUpload, type FileView } from "@devengine/contracts/files";
import type { Tenant } from "../types";
import { shopApi } from "./connected";

export const PICTURES = IMAGE_TYPES.join(",");
/** Why this file can't be used, as [English, Bangla], or null. */
export function pictureProblem(file: File): [string, string] | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return ["Use a JPG, PNG or WebP photo.", "JPG, PNG বা WebP ছবি দিন।"];
  if (file.size > MAX_IMAGE_BYTES) return ["The photo is larger than 10 MB.", "ছবিটি ১০ MB-এর বেশি।"];
  return null;
}
export async function uploadPicture(t: Tenant, kind: FileCreateInput["kind"], file: File): Promise<{ id: string; urls: NonNullable<FileView["urls"]> }> {
  const up = await shopApi<FileUpload>(t, "POST", "/files", { kind, mime: file.type, size: file.size });
  const sent = await fetch(up.uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file }).catch(() => null);
  if (!sent?.ok) throw new Error("The photo didn't reach the server. Check your connection and pick it again.");
  let view = await shopApi<FileView>(t, "POST", `/files/${up.id}/complete`, {});
  for (let i = 0; i < 60 && (view.status === "pending" || view.status === "processing"); i++) {
    await new Promise(r => setTimeout(r, 500));
    view = await shopApi<FileView>(t, "GET", `/files/${up.id}`);
  }
  if (view.status !== "ready" || !view.urls) throw new Error(view.error ?? "The photo is taking too long. Pick it again in a moment.");
  return { id: view.id, urls: view.urls };
}
