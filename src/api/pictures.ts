// Public pictures: somebody's own photo, and the platform's logos.
import type { AvatarView, BrandPicture, BrandView } from "@devengine/contracts/pictures";
import type { SitePicture } from "@devengine/contracts/settings";
import { shrink } from "../ui/picture";
import { api, type Audience } from "./client";

/** null takes the photo away. */
export async function saveAvatar(aud: Audience, path: string, file: Blob | null): Promise<string | null> {
  const body = file ? await shrink(file, { w: 512, h: 512, cover: true, type: "image/jpeg" }) : undefined;
  return (await api<AvatarView>(body ? "PUT" : "DELETE", path, body, aud)).avatar;
}

export async function saveBrandPicture(kind: BrandPicture, file: Blob | null): Promise<BrandView> {
  const body = file ? await shrink(file, kind === "icon" ? { w: 256, h: 256, type: "image/png" } : { w: 1280, h: 640, type: "image/png" }) : undefined;
  return api<BrandView>(body ? "PUT" : "DELETE", `/platform/branding/${kind}`, body, "platform");
}

/** A picture for the website content; its key goes into the content that is saved. */
export async function addSitePicture(kind: SitePicture, file: Blob): Promise<{ key: string; url: string }> {
  return api("PUT", `/platform/site-pictures/${kind}`, await shrink(file, kind === "icon" ? { w: 512, h: 512, type: "image/png" } : { w: 1920, h: 1080, type: "image/jpeg" }), "platform");
}
export const sitePictureUrls = () => api<Record<string, string>>("GET", "/platform/site-pictures", undefined, "platform");
