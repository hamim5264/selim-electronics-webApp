import { z } from "zod";
import { videoEmbed } from "@devengine/core/growth";
import { Id } from "./common.ts";
import type { ProductDetail } from "./storefront.ts";

/** Pages that sell one product with the order form on them (/l/<name>), and reviews of products. */
const t = (n: number) => z.string().trim().max(n);
const Picture = z.string().max(300).refine((v) => !v || /^(\/|https:\/\/)[^\s"'<>]+$/.test(v), "Choose a picture");
export const SalesPageDoc = z.object({
  headline: t(160), subline: t(300), badge: t(60), photos: z.array(Picture.min(1)).max(10), video: t(400).refine((v) => !v || !!videoEmbed(v), "A YouTube or Facebook video link"),
  benefits: z.array(t(200).min(1)).max(12), body: t(5000),
  /** a real end: the timer goes away when it is over, and never starts again by itself */ offer: z.object({ text: t(160), endsAt: z.iso.datetime({ offset: true }).nullable() }),
  /** typed by the shop; the page says so */ quotes: z.array(z.object({ name: t(80).min(1), text: t(500).min(1) })).max(12), faq: z.array(z.object({ q: t(200).min(1), a: t(1000).min(1) })).max(15),
  button: t(40), /** both languages can be typed; the page shows what is there */ note: t(300),
});
export type SalesPageDoc = z.infer<typeof SalesPageDoc>;
export const emptySalesPage = (): SalesPageDoc => ({ headline: "", subline: "", badge: "", photos: [], video: "", benefits: [], body: "", offer: { text: "", endsAt: null }, quotes: [], faq: [], button: "", note: "" });
export const SalesPageInput = z.object({ title: t(120).min(2), /** empty = made from the title */ slug: t(80).regex(/^[a-z0-9-]*$/, "Small letters, digits and -"), productId: Id, doc: SalesPageDoc, published: z.boolean(), seen: z.number().int().min(0) });
export type SalesPageInput = z.infer<typeof SalesPageInput>;
export type SalesPageRow = { id: string; slug: string; title: string; productId: string; productName: string; published: boolean; version: number; updatedAt: string; url: string };
export type SalesPageFull = SalesPageRow & { doc: SalesPageDoc };
/** What visitors get. */
export type SalesPagePublic = { slug: string; title: string; doc: SalesPageDoc; product: ProductDetail; updatedAt: string };

export type PublicReviews = { count: number; stars: number | null; items: { name: string; stars: number; text: string; at: string }[] };
export const ReviewInput = z.object({ productId: Id, stars: z.number().int().min(1).max(5), text: t(1000).default("") });
export type ReviewInput = z.infer<typeof ReviewInput>;
export type ReviewView = { id: string; productId: string; productName: string; orderNo: string; name: string; stars: number; text: string; status: "waiting" | "approved" | "refused"; at: string; by: string | null };
export const ReviewQuery = z.object({ status: z.enum(["waiting", "approved", "refused"]).default("waiting") });
export type ReviewQuery = z.infer<typeof ReviewQuery>;
export const ReviewDecision = z.object({ approve: z.boolean() });
