import { z } from "zod";
import { KHATA_REFS, PAY_METHODS, type Buckets } from "@devengine/core/khata";
import { CursorQuery, DhakaDate, Id, Paisa, cursorPage } from "./common.ts";

/** Khata: credit given to customers and money received, reminders about it and the public statement (H4). */
export const Amount = Paisa.min(1).max(100_000_000_000);
export const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || undefined);
export const ReasonInput = z.object({ reason: z.string().trim().min(3).max(300) });
export type ReasonInput = z.infer<typeof ReasonInput>;
/** Undoing money that went through a drawer. `sessionId`: the drawer open now, for when the first one is closed. */
export const ReversalInput = ReasonInput.extend({ sessionId: Id.nullish() });
export type ReversalInput = z.infer<typeof ReversalInput>;
/** A small picture sent with the entry. Stored privately; the web app shrinks it first. */
export const Photo = z.string().max(450_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "JPG, PNG or WebP under 300 KB").nullish().transform((v) => v || undefined);
export const PayMethod = z.enum(PAY_METHODS);

/** `kind: got` = money received, `gave` = credit given. `date`: when it happened, if not today. */
export const KhataEntryInput = z.object({
  kind: z.enum(["gave", "got"]), amount: Amount, note: optText(200), photo: Photo, date: DhakaDate.nullish(), method: PayMethod.nullish().transform((v) => v ?? null), trxId: optText(80),
  branchId: Id.nullish().transform((v) => v ?? null), /** the drawer this cash goes into */ sessionId: Id.nullish().transform((v) => v ?? null),
}).refine((e) => !e.sessionId || (e.kind === "got" && e.method === "cash"), { path: ["sessionId"], message: "Only cash goes into the drawer" });
export type KhataEntryInput = z.infer<typeof KhataEntryInput>;

export const KhataEntryView = z.object({
  id: z.string(), customerId: z.string(), kind: z.enum(["gave", "got"]), amount: z.number(), refType: z.enum(KHATA_REFS), refId: z.string().nullable(), method: PayMethod.nullable(), trxId: z.string().optional(),
  branchId: z.string().nullable(), sessionId: z.string().nullable(), note: z.string().optional(), /** GET …/khata/:id/photo */ hasPhoto: z.boolean(), at: z.string(), by: z.string(),
  reverses: z.string().nullable(), reversedBy: z.string().nullable(), reason: z.string().optional(), /** what the customer owed after this entry */ balance: z.number().optional(),
});
export type KhataEntryView = z.infer<typeof KhataEntryView>;
export const KhataQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(100) });
export type KhataQuery = z.infer<typeof KhataQuery>;
/** Newest first, with the running balance. */
export const KhataPage = cursorPage(KhataEntryView);
export type KhataPage = z.infer<typeof KhataPage>;
/** `due` > 0: the customer owes the shop; < 0: the shop owes the customer. */
export type Balance = { customerId: string; due: number; points: number };
export type KhataDone = { entry: KhataEntryView; balance: Balance };

export const ReminderInput = z.object({ channel: z.enum(["sms", "whatsapp"]), /** 0 stops it */ everyDays: z.number().int().min(0).max(60) });
export type ReminderInput = z.infer<typeof ReminderInput>;
export type ReminderView = { id: string; customerId: string; channel: "sms" | "whatsapp"; everyDays: number; nextAt: string; active: boolean; createdAt: string; by: string };

export const MESSAGE_STATUS = ["queued", "sent", "delivered", "failed", "held_dnd", "blocked_opt_out", "blocked_limit"] as const;
export type MessageStatus = (typeof MESSAGE_STATUS)[number];
/** WhatsApp opens on the person's own phone; the server only keeps a record of it. */
export const MessageInput = z.object({ channel: z.enum(["sms", "whatsapp"]), kind: z.enum(["reminder", "statement", "receipt"]), body: z.string().trim().min(1).max(1000), /** a receipt to somebody who isn't saved */ to: z.string().trim().max(30).optional(), customerId: Id.nullish() })
  .refine((m) => m.customerId || (m.to && m.kind === "receipt"), { path: ["customerId"], message: "Pick the customer" });
export type MessageInput = z.infer<typeof MessageInput>;
export type MessageView = { id: string; channel: "sms" | "whatsapp"; to: string; customerId: string | null; kind: "reminder" | "statement" | "receipt" | "otp" | "notice" | "order" | "offer" | "unfinished"; body: string; segments: number; status: MessageStatus; at: string; sendAt: string; sentAt: string | null; by: string };
/** SMS parts this month. `limit` null = unlimited. */
export type SmsUsage = { used: number; limit: number | null; /** bought parts, used after the month's own */ credits: number };
export type MessageDone = { message: MessageView; sms: SmsUsage };

export const ShareLinkInput = z.object({ days: z.number().int().min(1).max(90).optional() });
export type ShareLinkInput = z.infer<typeof ShareLinkInput>;
export type ShareLinkView = { token: string; customerId: string; createdAt: string; expiresAt: string; views: number; by: string; revokedAt: string | null };

/** Everybody with a balance, how old it is, today's entries and who to remind: the khata home screen. */
export type KhataAccount = { customerId: string; due: number; lastAt: string | null; ageing: Buckets };
export type KhataOverview = {
  get: number; give: number; owing: number; accounts: KhataAccount[]; today: KhataEntryView[]; recent: KhataEntryView[]; reminders: ReminderView[]; /** SMS waiting for the quiet hours to end */ held: MessageView[]; sms: SmsUsage;
};

/** What anyone with the link sees: this customer's statement and how to pay. Nothing the shop wrote for itself. */
export type StatementView = {
  shop: { nameEn: string; nameBn: string; logo: string | null; phone: string; address: string };
  customer: { nameEn: string; nameBn: string | null };
  due: number; /** what was owed before the first entry shown */ before: number; entries: { at: string; kind: "gave" | "got"; amount: number; balance: number; what: "sale" | "return" | "void" | "payment" | "credit" | "opening" | "correction"; ref: string | null; method: string | null }[];
  expiresAt: string; wallets: { method: string; number: string; type: string }[];
};
