import { z } from "zod";
import { CursorQuery, Id, Paisa } from "./common.ts";
import { optText } from "./khata.ts";
import type { SmsUsage } from "./khata.ts";

/** SMS campaigns: an offer to a chosen group of customers, sent in batches between 10:00 and 20:00. */

/** Every condition that is set must be true. Nothing set = all customers. People who said no to offers are never in it. */
export const Audience = z.object({
  groupId: Id.nullish(), tag: optText(40), boughtDays: z.number().int().min(1).max(3650).nullish(), quietDays: z.number().int().min(1).max(3650).nullish(), spentOver: Paisa.min(1).nullish(), hasDue: z.boolean().default(false), district: optText(80), area: optText(80),
}).refine((a) => !(a.boughtDays && a.quietDays && a.quietDays >= a.boughtDays), { path: ["quietDays"], message: "Nobody can be in both" });
export type Audience = z.infer<typeof Audience>;
export const CampaignDraft = z.object({ audience: Audience, body: z.string().trim().min(5).max(900), /** the offer behind {coupon} */ promotionId: Id.nullish() });
export type CampaignDraft = z.infer<typeof CampaignDraft>;
/** What it would do and cost, before anything is sent. */
export type CampaignPreview = {
  people: number; /** SMS parts for everybody, counted person by person */ parts: number; /** the parts of one message: the shortest and longest */ each: { min: number; max: number }; /** left out because they said no to offers */ optedOut: number;
  sample: string; sms: SmsUsage; /** enough for everybody */ enough: boolean; /** when the first one can go */ firstAt: string;
};
export const CampaignInput = CampaignDraft.safeExtend({ id: Id, name: z.string().trim().min(2).max(80), /** null = as soon as possible */ sendAt: z.iso.datetime({ offset: true }).nullish(), /** what the person agreed to */ people: z.number().int().min(1), parts: z.number().int().min(1) });
export type CampaignInput = z.infer<typeof CampaignInput>;
export const CAMPAIGN_STATUS = ["scheduled", "sending", "paused", "done", "cancelled"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUS)[number];
export type CampaignView = {
  id: string; name: string; body: string; audience: Audience; coupon: string | null; status: CampaignStatus; /** why it stopped by itself */ reason: "credits" | "plan" | null; sendAt: string; people: number; parts: number; by: string; createdAt: string; startedAt: string | null; endedAt: string | null;
  result: { waiting: number; sent: number; delivered: number; failed: number; skipped: number; /** parts really used */ parts: number };
  /** sales with its coupon by people who got it; null without a coupon */ sales: { count: number; amount: number; discount: number } | null;
};
export const CampaignQuery = CursorQuery;
export type CampaignQuery = z.infer<typeof CampaignQuery>;
export type CampaignPage = { items: CampaignView[]; nextCursor: string | null; sms: SmsUsage | null };
export const CampaignActInput = z.object({ action: z.enum(["pause", "resume", "cancel"]) });
export type CampaignActInput = z.infer<typeof CampaignActInput>;
export type OfferStop = { shop: string; shopBn: string; /** already said no */ stopped: boolean };
export const OfferStopInput = z.object({ stop: z.boolean() });
export const OffersInput = z.object({ noOffers: z.boolean() });
