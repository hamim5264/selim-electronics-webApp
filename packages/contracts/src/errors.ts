import { z } from "zod";

/**
 * Every error the API can return. The web app and the Flutter app map each code to
 * Bangla and English text, so a code is never renamed once it has shipped.
 */
export const ERROR_CODES = [
  "unauthenticated",
  "forbidden",
  "feature_locked",
  "feature_paused",
  "limit_reached",
  "tenant_read_only",
  "tenant_locked",
  "validation_failed",
  "not_found",
  "already_exists",
  "version_conflict",
  "idempotency_mismatch",
  "idempotency_in_progress",
  "price_changed",
  "out_of_stock",
  "approval_required",
  "credit_limit",
  "rate_limited",
  "unavailable",
  "internal",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Default HTTP status for each code. A thrower may override it. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  feature_locked: 403,
  feature_paused: 403,
  limit_reached: 403,
  tenant_read_only: 403,
  tenant_locked: 403,
  validation_failed: 400,
  not_found: 404,
  already_exists: 409,
  version_conflict: 409,
  idempotency_mismatch: 422,
  idempotency_in_progress: 409,
  price_changed: 409,
  out_of_stock: 409,
  approval_required: 409,
  credit_limit: 409,
  rate_limited: 429,
  unavailable: 503,
  internal: 500,
};

/** The body of every error response: `{ error: { code, message, details?, requestId } }`. */
export const ErrorBody = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;
