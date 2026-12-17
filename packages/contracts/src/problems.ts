import { z } from "zod";

/** Super Admin → Settings → Problems: errors of the server, jobs that failed and screens that crashed. */
export const ProblemView = z.object({
  id: z.string(),
  source: z.enum(["server", "job", "screen"]),
  place: z.string(),
  message: z.string(),
  /** places in the code, for the developer */
  stack: z.string(),
  times: z.number().int(),
  firstAt: z.string(),
  lastAt: z.string(),
  /** the shop it last happened to */
  shop: z.object({ id: z.string(), name: z.string() }).nullable(),
  requestId: z.string().nullable(),
  version: z.string(),
  /** it happened again after somebody marked it as fixed */
  cameBack: z.boolean(),
  fixedAt: z.string().nullable(),
  fixedBy: z.string().nullable(),
});
export type ProblemView = z.infer<typeof ProblemView>;
/** The newest 200 open and the newest 200 fixed. `open`: how many are open in all. */
export const ProblemList = z.object({ open: z.number().int(), items: z.array(ProblemView) });
export type ProblemList = z.infer<typeof ProblemList>;

export const FixedInput = z.object({ ids: z.array(z.uuid()).min(1).max(200), fixed: z.boolean() });
export type FixedInput = z.infer<typeof FixedInput>;

/** `page`: the address without ids and without the shop's name. */
export const ScreenProblemInput = z.object({
  name: z.string().regex(/^[A-Za-z]{1,40}$/).catch("Error"),
  message: z.string().max(1000),
  stack: z.string().max(8000).catch(""),
  page: z.string().regex(/^\/[\w:/.-]{0,150}$/).catch("/"),
  shop: z.string().regex(/^[a-z0-9-]{1,60}$/).optional().catch(undefined),
});
export type ScreenProblemInput = z.infer<typeof ScreenProblemInput>;
