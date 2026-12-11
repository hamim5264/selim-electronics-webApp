import { z } from "zod";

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
