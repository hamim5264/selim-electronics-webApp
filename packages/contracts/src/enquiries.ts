import { z } from "zod";
import { DhakaDate, Id } from "./common.ts";
import { BdPhone } from "./orders.ts";

/** Messages people send a shop from its website: a visit to a flat, a table, an appointment, a quote. */
const t = (n: number) => z.string().trim().max(n);
export const EnquiryInput = z.object({
  /** made by the browser: pressing Send twice is one message */ id: Id, name: t(80).min(1, "Enter your name"), phone: BdPhone, /** one of the form's choices */ topic: t(120).default(""), /** the flat, package or tour they pressed */ about: t(200).default(""),
  date: DhakaDate.nullable().default(null), message: t(1000).default(""), /** hidden on the form: only programs fill it in */ site: z.string().max(300).default(""),
});
export type EnquiryInput = z.input<typeof EnquiryInput>;
export type EnquirySent = z.output<typeof EnquiryInput>;
export const ENQUIRY_STATUSES = ["new", "contacted", "closed"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export type EnquiryView = { id: string; name: string; phone: string; topic: string; about: string; date: string | null; message: string; status: EnquiryStatus; /** the shop's own words */ note: string; at: string; by: string | null };
export type EnquiryList = { items: EnquiryView[]; counts: Record<EnquiryStatus, number> };
export const EnquiryQuery = z.object({ status: z.enum(ENQUIRY_STATUSES).default("new") });
export type EnquiryQuery = z.infer<typeof EnquiryQuery>;
export const EnquiryChange = z.object({ status: z.enum(ENQUIRY_STATUSES), note: t(500).default("") });
export type EnquiryChange = z.infer<typeof EnquiryChange>;
