import { z } from "zod";
import type { AnyNoticeKind } from "@devengine/core/notices";
import { CursorQuery, Id } from "./common.ts";

/** The notification centre, a shop's SMS and the phones that get push messages (H7). */
export type NoticeView = { id: string; key: string; kind: AnyNoticeKind; title: string; titleBn: string; body: string; bodyBn: string; link: string; at: string; readAt: string | null };
export const NoticeQuery = CursorQuery;
export type NoticeQuery = z.infer<typeof NoticeQuery>;
export type NoticePage = { items: NoticeView[]; nextCursor: string | null; unread: number };
export const NoticeRead = z.object({ ids: z.union([z.literal("all"), z.array(Id).min(1).max(300)]) });
export type NoticeRead = z.infer<typeof NoticeRead>;

export type SmsCreditView = { id: string; delta: number; reason: "purchase" | "send" | "refund" | "adjust"; note: string | null; at: string; by: string };
/** What left this month, what was bought, and whether SMS really go out from this server. */
export type SmsOverview = { used: number; limit: number | null; credits: number; ledger: SmsCreditView[]; live: boolean };

export const PushTokenInput = z.object({ token: z.string().min(20).max(4096), platform: z.enum(["android", "ios", "web"]) });
export type PushTokenInput = z.infer<typeof PushTokenInput>;
