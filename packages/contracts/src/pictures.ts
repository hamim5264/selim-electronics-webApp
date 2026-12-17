import { z } from "zod";

/**
 * Pictures everybody may see: a person's photo, a shop's logo and tab icon, the platform's own logos. The browser PUTs
 * the picture itself (its bytes, with its content type); the server makes its own copy of it in the right size.
 */
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"] as const;
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
/** Answer of every avatar route: the public address of the photo, null after it was removed. */
export type AvatarView = { avatar: string | null };

export const BRAND_PICTURES = ["logo", "logoDark", "icon"] as const;
export const BrandPicture = z.enum(BRAND_PICTURES);
/** logo: on light backgrounds; logoDark: on dark ones; icon: the browser tab and small places. */
export type BrandPicture = z.infer<typeof BrandPicture>;
/** The platform's name and pictures; null = the ones that came with it. */
export type BrandView = { name: string } & Record<BrandPicture, string | null>;
