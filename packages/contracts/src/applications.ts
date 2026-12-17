import { z } from "zod";
import { IMAGE_TYPES } from "./files.ts";
import { DOC_KINDS, DocRule } from "./settings.ts";

/** Shop address on devengine (selim-electronics). Lowercase letters, digits and dashes. */
export const Slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "3–40 letters, digits or dashes");

export const ApplicationStatus = z.enum(["pending", "docs_requested", "approved", "rejected"]);
export type ApplicationStatus = z.infer<typeof ApplicationStatus>;

/** What the registration wizard submits. The phone comes from the signed-in account. */
export const ApplicationInput = z.object({
  businessName: z.string().trim().min(2).max(120),
  slug: Slug,
  ownerName: z.string().trim().min(2).max(80),
  email: z.email().max(120).optional(),
  vertical: z.string().trim().min(2).max(40).default("general"),
  district: z.string().trim().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  requestedPlanId: z.string().min(1).max(60),
  /** legal name, trade licence, BIN, billing choice … as entered in the wizard */
  details: z.record(z.string(), z.unknown()).default({}),
});
export type ApplicationInput = z.infer<typeof ApplicationInput>;

// ── papers ─────────────────────────────────────────────────────────────────────────────
export const DOC_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const DocInput = z.object({ kind: z.enum(DOC_KINDS), mime: z.enum(DOC_TYPES), size: z.number().int().min(1).max(MAX_DOC_BYTES) });
export type DocInput = z.infer<typeof DocInput>;
export const DocView = z.object({ id: z.string(), kind: z.enum(DOC_KINDS), mime: z.string(), size: z.number().int(), at: z.string() });
export type DocView = z.infer<typeof DocView>;
export const ApplicationMessageView = z.object({ id: z.string(), side: z.enum(["staff", "applicant"]), author: z.string(), body: z.string(), at: z.string() });
export type ApplicationMessageView = z.infer<typeof ApplicationMessageView>;
/** GET /applications/rules: may shops apply now, and what they send. */
export const SignupRules = z.object({ open: z.boolean(), note: z.string(), docs: z.record(z.enum(DOC_KINDS), DocRule) });
export type SignupRules = z.infer<typeof SignupRules>;
/** The applicant's answer. It puts the application back in the review queue. */
export const ApplicationReply = z.object({ body: z.string().trim().max(1000).default("") });
export type ApplicationReply = z.infer<typeof ApplicationReply>;
/** Whether a message of DevEngine reached the person. "off": that service isn't set up, or there is no such address. */
export const DeliveryView = z.object({ template: z.string(), at: z.string(), sms: z.enum(["waiting", "sent", "failed", "off"]), email: z.enum(["waiting", "sent", "failed", "off"]) });
export type DeliveryView = z.infer<typeof DeliveryView>;

export const ApplicationView = z.object({
  id: z.string(),
  businessName: z.string(),
  slug: z.string(),
  ownerName: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  vertical: z.string(),
  district: z.string().nullable(),
  address: z.string().nullable(),
  requestedPlanId: z.string(),
  status: ApplicationStatus,
  details: z.record(z.string(), z.unknown()),
  checklist: z.record(z.string(), z.unknown()),
  message: z.string().nullable(),
  submittedAt: z.string(),
  decidedAt: z.string().nullable(),
  approvedTenantId: z.string().nullable(),
  docs: z.array(DocView),
  thread: z.array(ApplicationMessageView),
  /** for reviewers only: who decided, and what was sent to the applicant */
  review: z.object({ decidedBy: z.string().nullable(), sent: z.array(DeliveryView) }).optional(),
});
export type ApplicationView = z.infer<typeof ApplicationView>;

export const ApplicationListQuery = z.object({ status: ApplicationStatus.optional() });

export const ApproveInput = z.object({
  /** defaults to the plan the shop asked for */
  planId: z.string().min(1).max(60).optional(),
  /** defaults to the plan version's trial length */
  trialDays: z.number().int().min(0).max(90).optional(),
  message: z.string().trim().max(500).optional(),
});
export type ApproveInput = z.infer<typeof ApproveInput>;

export const DecisionInput = z.object({ message: z.string().trim().min(3).max(500) });
export type DecisionInput = z.infer<typeof DecisionInput>;

export const ChecklistInput = z.object({ checklist: z.record(z.string(), z.unknown()) });
