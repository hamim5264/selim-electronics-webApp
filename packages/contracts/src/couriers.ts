import { z } from "zod";
import { HTTP_METHODS, STATUS_ACTIONS, type CourierDefinition, type DefinitionProblem } from "@devengine/core/couriers/definition";

/**
 * Couriers as Super Admin sees them (H5): a definition says how to talk to one, so a new courier is added on a page
 * instead of in code. What the parts mean is in packages/core/src/couriers/definition.ts.
 */
const t = (max: number) => z.string().trim().max(max);
const opt = (max: number) => t(max).optional().transform((v) => v || undefined);
const Headers = z.record(t(100).min(1), z.string().max(2000)).refine((h) => Object.keys(h).every((k) => /^[A-Za-z0-9-]+$/.test(k) && !/^(host|content-length|connection|transfer-encoding)$/i.test(k)), "Use plain header names").optional();
const Call = { method: z.enum(HTTP_METHODS), path: t(1000), headers: Headers, type: z.enum(["json", "form"]).optional(), body: z.json().optional() };
const Path = t(300);

export const CourierDefinitionInput = z.object({
  key: t(30), name: t(60), nameBn: t(60).default(""), help: opt(400), helpBn: opt(400), website: opt(300), api: z.boolean(), baseUrl: z.object({ live: t(300), sandbox: opt(300) }).optional(),
  fields: z.array(z.object({ key: t(40), label: t(80), labelBn: opt(80), secret: z.boolean().optional(), optional: z.boolean().optional(), help: opt(300), store: z.boolean().optional() })).max(15).default([]),
  headers: Headers,
  login: z.object({ ...Call, tokenPath: Path, expiresPath: opt(300), ttl: z.number().int().min(60).max(31_536_000).optional() }).optional(),
  test: z.object(Call).optional(),
  stores: z.object({ ...Call, listPath: Path, idPath: Path, namePath: Path }).optional(),
  areas: z.array(z.object({ ...Call, key: t(30), label: t(80), labelBn: opt(80), listPath: Path, idPath: Path, namePath: Path, optional: z.boolean().optional(), match: z.enum(["district", "upazila"]).optional() })).max(5).optional(),
  book: z.object({ ...Call, consignmentPath: Path, trackingPath: opt(300), feePath: opt(300) }).optional(),
  cancel: z.object(Call).optional(),
  status: z.object({ ...Call, statusPath: Path, feePath: opt(300), collectedPath: opt(300) }).optional(),
  history: z.object({ ...Call, deliveredPath: Path, returnedPath: opt(300), totalPath: opt(300) }).optional(),
  errorPaths: z.array(Path).max(10).optional(),
  statuses: z.record(t(100).min(1), z.enum(STATUS_ACTIONS)).default({}),
  webhook: z.object({
    auth: z.object({ kind: z.enum(["bearer", "header", "hmac", "url"]), header: opt(100), encoding: z.enum(["hex", "base64"]).optional() }),
    consignmentPath: Path, statusPath: Path, notePath: opt(300), timePath: opt(300), feePath: opt(300), collectedPath: opt(300), idPath: opt(300),
    reply: z.object({ status: z.number().int().min(200).max(299).optional(), headers: Headers, body: z.json().optional() }).optional(),
  }).optional(),
  trackingUrl: opt(500),
  payout: z.object({ consignmentId: z.array(t(80)).max(10).optional(), collected: z.array(t(80)).max(10).optional(), deliveryFee: z.array(t(80)).max(10).optional(), codFee: z.array(t(80)).max(10).optional(), returnFee: z.array(t(80)).max(10).optional() }).optional(),
}).strict().refine((d) => JSON.stringify(d).length <= 60_000, "Too long");

/** `version`: the one that was opened (0 = a new courier). */
export const CourierSaveInput = z.object({ version: z.number().int().min(0), active: z.boolean(), definition: CourierDefinitionInput, note: t(300).default("") });
export type CourierSaveInput = z.infer<typeof CourierSaveInput>;
export const CourierActiveInput = z.object({ active: z.boolean() });

export type CourierAdminView = {
  key: string; definition: CourierDefinition; version: number; active: boolean; builtIn: boolean; /** shops connected to it */ shops: number; updatedAt: string; updatedBy: string | null;
  /** status words it sent that the definition doesn't know, with how often */ unknownWords: { word: string; times: number; lastAt: string }[];
};
export type CourierVersionView = { version: number; definition: CourierDefinition; note: string; at: string; by: string };

export const COURIER_ACTIONS = ["login", "test", "stores", "areas", "book", "status", "cancel", "history"] as const;
/**
 * One request of a definition that doesn't have to be saved yet. `send: false` only shows it. The keys typed in are
 * used once and never stored.
 */
export const CourierTryInput = z.object({
  definition: CourierDefinitionInput, action: z.enum(COURIER_ACTIONS), send: z.boolean().default(false), sandbox: z.boolean().default(true), fields: z.record(z.string().max(40), z.string().max(2000)).default({}),
  area: z.record(z.string().max(40), z.string().max(160)).default({}), /** areas: which level */ level: z.string().max(30).optional(), consignmentId: opt(120),
  order: z.object({ phone: opt(20), name: opt(160), address: opt(500), cod: z.number().int().min(0).max(100_000_000).optional(), weightKg: z.number().positive().max(100).optional() }).prefault({}),
});
export type CourierTryInput = z.infer<typeof CourierTryInput>;
export type CourierTryResult = {
  problems: DefinitionProblem[]; /** keys and tokens are blacked out */ request: { method: string; url: string; headers: Record<string, string>; body?: string } | null;
  response: { status: number; ms: number; body: string } | null; ok: boolean | null; message: string | null; /** what was read from the answer */ read: Record<string, string> | null; items: { id: string; name: string }[] | null;
};
/** A webhook body pasted by hand: what would happen with it. */
export const HookTryInput = z.object({ definition: CourierDefinitionInput, body: z.string().min(2).max(50_000) });
export type HookTryInput = z.infer<typeof HookTryInput>;
export type HookTryResult = { ok: boolean; message: string; read: Record<string, string> | null };
