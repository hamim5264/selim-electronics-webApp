// Warranty claims and repair jobs: how a job moves and what may be done at each step. Shared by the web app and the
// backend. Pure: no I/O.

export const JOB_KINDS = ["claim", "repair"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

/** `not_repairable`: still at the shop, waiting for its owner to take it back as it is. */
export const JOB_STATUS = ["received", "checking", "waiting_parts", "with_supplier", "at_brand", "ready", "not_repairable", "delivered", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUS)[number];
export const OPEN_STATUS = JOB_STATUS.filter((s) => s !== "delivered" && s !== "cancelled");
export const jobOpen = (s: string) => s !== "delivered" && s !== "cancelled";
/** Ready to go: nobody is late with these any more, the customer is. */
export const jobDone = (s: string) => s === "ready" || s === "not_repairable" || !jobOpen(s);
/** Any open step can follow any other: a set that came back from the brand may need checking again. Handing over and cancelling have their own actions. */
export const jobCanMove = (from: string, to: string) => from !== to && jobOpen(from) && jobOpen(to);

export const CLAIM_RESULTS = ["repaired", "replaced", "money_back", "refused"] as const;
export type ClaimResult = (typeof CLAIM_RESULTS)[number];

/** Past its promised day and not finished. Days are YYYY-MM-DD. */
export const jobLate = (j: { status: string; promisedOn: string | null }, today: string) => !!j.promisedOn && !jobDone(j.status) && j.promisedOn < today;

export type WarrantyState = "in" | "over" | "none";
export const warrantyState = (until: string | Date | null | undefined, now: Date): WarrantyState => (!until ? "none" : new Date(until).getTime() >= now.getTime() ? "in" : "over");

export type JobPart = { qty: number; price: number; free: boolean };
/** What the customer pays for, before the shop's usual offers and rounding. */
export const jobCharges = (parts: JobPart[], service: number) => parts.filter((p) => !p.free).reduce((s, p) => s + Math.round(p.qty * p.price), 0) + service;
