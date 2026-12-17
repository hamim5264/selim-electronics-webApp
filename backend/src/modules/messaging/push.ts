import { SignJWT, importPKCS8 } from "jose";
import { z } from "zod";
import type { Env } from "../../config/env.js";

export type PushMessage = { title: string; body: string; /** the page to open */ url: string };
/** Push messages to the phones and browsers of a shop's people. "gone": that phone has no app any more. */
export interface PushSender {
  readonly live: boolean;
  send(token: string, m: PushMessage): Promise<"sent" | "gone">;
}
export const PUSH = Symbol("PUSH");

export class NoPush implements PushSender {
  readonly live = false;
  async send(): Promise<"sent"> {
    return "sent";
  }
}

const Account = z.object({ project_id: z.string(), client_email: z.string(), private_key: z.string(), token_uri: z.url().default("https://oauth2.googleapis.com/token") });

/** Firebase Cloud Messaging, HTTP v1. FCM_SERVICE_ACCOUNT is the service account's JSON file, base64. */
export class FcmPush implements PushSender {
  readonly live = true;
  private readonly account: z.infer<typeof Account>;
  private token: { value: string; until: number } | null = null;
  constructor(private readonly env: Env) {
    this.account = Account.parse(JSON.parse(Buffer.from(env.FCM_SERVICE_ACCOUNT!, "base64").toString("utf8")));
  }

  async send(token: string, m: PushMessage): Promise<"sent" | "gone"> {
    const res = await fetch(`${this.env.FCM_API_URL ?? "https://fcm.googleapis.com"}/v1/projects/${encodeURIComponent(this.account.project_id)}/messages:send`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${await this.access()}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { token, notification: { title: m.title, body: m.body }, data: { url: m.url }, webpush: { fcm_options: { link: m.url } } } }),
    });
    if (res.ok) return "sent";
    const said = await res.text().catch(() => "");
    if (res.status === 404 || said.includes("UNREGISTERED")) return "gone";
    throw new Error(`The push service answered ${res.status}`);
  }

  private async access(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const a = this.account;
    const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(a.client_email).setAudience(a.token_uri).setIssuedAt().setExpirationTime("1h").sign(await importPKCS8(a.private_key, "RS256"));
    const res = await fetch(a.token_uri, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
    if (!res.ok) throw new Error(`Signing in to the push service failed (${res.status})`);
    const r = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: r.access_token, until: Date.now() + (r.expires_in - 120) * 1000 };
    return r.access_token;
  }
}
