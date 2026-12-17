import { createHmac, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { waParam } from "@devengine/core/growth";
import { ENV, type Env } from "../../config/env.js";

/** The version of Meta's Graph API this code was written for (27.0, November 2026). One place for WhatsApp and Facebook. */
export const GRAPH_VERSION = "v27.0";
export const graphUrl = (env: Env) => `${(env.META_GRAPH_URL ?? "https://graph.facebook.com").replace(/\/$/, "")}/${GRAPH_VERSION}`;

/** What Meta said no to. `retry`: it may work later (busy, or not reachable). */
export class MetaError extends Error {
  constructor(message: string, readonly retry: boolean, readonly code?: number) { super(message); }
}
type ErrorBody = { error?: { message?: string; code?: number; error_user_msg?: string; error_data?: { details?: string } } };
/** One call to Meta. Its own words about what is wrong are for the shop; keys are never in them. */
export async function metaCall<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new MetaError("Meta can't be reached right now.", true);
  }
  const body = (await res.json().catch(() => null)) as (T & ErrorBody) | null;
  if (res.ok && body && !body.error) return body;
  const e = body?.error, code = e?.code;
  // 1, 2: a short trouble at Meta. 4, 17, 80007, 130429: too many calls.
  throw new MetaError((e?.error_user_msg || e?.error_data?.details || e?.message || `Meta answered with error ${res.status}.`).slice(0, 300), res.status >= 500 || res.status === 429 || [1, 2, 4, 17, 80007, 130429].includes(code ?? -1), code);
}

export type WaKeys = { accessToken: string; appSecret: string; verifyToken: string };
export const WA_SECRET = "whatsapp";
export type Filled = { name: string; lang: string; params: string[] };

/** WhatsApp Business Platform, Cloud API: the number of a shop itself. Meta bills the shop, not DevEngine. */
@Injectable()
export class WhatsappApi {
  constructor(@Inject(ENV) private readonly env: Env) {}

  /** Are the keys good, and which number is it? */
  async number(phoneNumberId: string, accessToken: string): Promise<string | null> {
    const r = await metaCall<{ display_phone_number?: string }>(`${graphUrl(this.env)}/${phoneNumberId}?fields=display_phone_number,verified_name`, { headers: { authorization: `Bearer ${accessToken}` } });
    return r.display_phone_number ?? null;
  }

  /** Sends an approved template. `to` as 8801…. Returns Meta's id of the message, which its reports use. */
  async send(phoneNumberId: string, accessToken: string, to: string, t: Filled): Promise<string> {
    const r = await metaCall<{ messages?: { id?: string }[] }>(`${graphUrl(this.env)}/${phoneNumberId}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", recipient_type: "individual", to: to.replace(/\D/g, ""), type: "template",
        template: { name: t.name, language: { code: t.lang }, ...(t.params.length ? { components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text: waParam(text) })) }] } : {}) },
      }),
    });
    const id = r.messages?.[0]?.id;
    if (!id) throw new MetaError("Meta didn't take the message.", false);
    return id;
  }
}

/** X-Hub-Signature-256: "sha256=" and the HMAC of the raw body with the app's secret. */
export function signedByMeta(raw: Buffer, header: unknown, appSecret: string): boolean {
  if (typeof header !== "string" || !header.startsWith("sha256=")) return false;
  const want = createHmac("sha256", appSecret).update(raw).digest(), got = Buffer.from(header.slice(7), "hex");
  return got.length === want.length && timingSafeEqual(want, got);
}
