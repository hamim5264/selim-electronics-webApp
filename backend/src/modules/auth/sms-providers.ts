import { sha256 } from "../../common/crypto/tokens.js";
import { newId } from "../../common/ids.js";
import type { Env } from "../../config/env.js";
import type { SmsReport, SmsSender } from "./sms.js";

const TIMEOUT_MS = 15_000;

/** What a provider said when it refused. Its own words may hold the number or the key, so only its code is kept. */
export class SmsRefused extends Error {
  constructor(provider: string, code: string | number) {
    super(`${provider} refused the SMS (${String(code).replace(/[^\w.-]/g, "").slice(0, 20)})`);
    this.name = `SmsRefused_${String(code).replace(/\W/g, "").slice(0, 20)}`;
  }
}

async function ask(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = (await res.json().catch(() => null)) as unknown;
  if (!body || typeof body !== "object") throw new SmsRefused("The SMS service", `http_${res.status}`);
  return body as Record<string, unknown>;
}
/** +8801… → 8801… */
const digits = (phone: string) => phone.replace(/\D/g, "");

/** SSL Wireless ISMS Plus, API v3 (https://ismsplus.sslwireless.com/api-documentation). The server's IP must be allowed in its panel. */
export class SslWirelessSender implements SmsSender {
  readonly live = true;
  constructor(private readonly env: Env) {}

  async send(phone: string, text: string, _kind: "otp" | "notice", ref = newId(), from?: string): Promise<string | null> {
    const r = await ask(`${this.env.SMS_API_URL ?? "https://smsplus.sslwireless.com"}/api/v3/send-sms`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
      // Its own id for us may have 20 characters and must be new each day.
      body: JSON.stringify({ api_token: this.env.SSLWIRELESS_TOKEN, sid: from ?? this.env.SSLWIRELESS_SID, msisdn: digits(phone), sms: text, csms_id: sha256(ref).slice(0, 20) }),
    });
    if (r.status !== "SUCCESS") throw new SmsRefused("SSL Wireless", String(r.status_code ?? "unknown"));
    const [info] = (Array.isArray(r.smsinfo) ? r.smsinfo : []) as { sms_status?: string; reference_id?: string }[];
    if (info?.sms_status && info.sms_status !== "SUCCESS") throw new SmsRefused("SSL Wireless", info.sms_status);
    return info?.reference_id ?? null;
  }
}

/** Alpha SMS, api.sms.net.bd (https://www.alpha.net.bd/SMS/API). Delivery is asked for: it calls nobody back. */
export class SmsNetBdSender implements SmsSender {
  readonly live = true;
  constructor(private readonly env: Env) {}
  private url(path: string): string {
    return `${this.env.SMS_API_URL ?? "https://api.sms.net.bd"}${path}`;
  }

  async send(phone: string, text: string, _kind: "otp" | "notice", _ref?: string, from = this.env.SMSNETBD_SENDER): Promise<string | null> {
    const form = new URLSearchParams({ api_key: this.env.SMSNETBD_KEY!, msg: text, to: digits(phone), ...(from ? { sender_id: from } : {}) });
    const r = await ask(this.url("/sendsms"), { method: "POST", body: form });
    if (Number(r.error) !== 0) throw new SmsRefused("Alpha SMS", String(r.error));
    const id = (r.data as { request_id?: number | string } | undefined)?.request_id;
    return id === undefined ? null : String(id);
  }

  async report(providerId: string): Promise<SmsReport> {
    const r = await ask(`${this.url(`/report/request/${encodeURIComponent(providerId)}/`)}?${new URLSearchParams({ api_key: this.env.SMSNETBD_KEY! })}`, {});
    if (Number(r.error) !== 0) return "waiting";
    const d = r.data as { request_status?: string; recipients?: { status?: string }[] } | undefined;
    const status = d?.recipients?.[0]?.status?.toLowerCase() ?? "";
    if (/fail|reject|undeliver|expired/.test(status)) return "failed";
    return d?.request_status === "Complete" && /sent|deliver/.test(status) ? "delivered" : "waiting";
  }
}
