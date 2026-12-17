import { Inject, Injectable } from "@nestjs/common";
import type { AdvanceMethod } from "@devengine/core/orders";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { CourierHttp } from "../couriers/http.js";

/** SSLCommerz v4: start a payment page, then ask its own API what really happened. Its redirects and reports prove nothing. */
export type Keys = { storeId: string; password: string; sandbox: boolean };
export type SessionInput = { tranId: string; amount: number; returnUrl: string; ipnUrl: string; product: string; pieces: number; customer: { name: string; phone: string; email: string; address: string; city: string } };
/** What the validation API says about one payment. Amounts in paisa. */
export type Verdict = { valid: boolean; tranId: string; valId: string; amount: number; currency: string; risky: boolean; method: AdvanceMethod; bankTranId: string; raw: Record<string, unknown> };

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const down = () => new AppError("unavailable", "The payment service can't be reached right now. Try again in a moment.");

export function methodOf(cardType: string): AdvanceMethod {
  const t = cardType.toLowerCase();
  return t.includes("bkash") ? "bkash" : t.includes("nagad") ? "nagad" : t.includes("rocket") || t.includes("dbblmobile") ? "rocket" : "card";
}
export function readVerdict(b: Record<string, unknown>): Verdict {
  return {
    valid: ["VALID", "VALIDATED"].includes(str(b.status)), tranId: str(b.tran_id), valId: str(b.val_id), amount: Math.round(Number(str(b.amount) || 0) * 100), currency: str(b.currency_type) || str(b.currency), risky: str(b.risk_level) === "1",
    method: methodOf(str(b.card_type)), bankTranId: str(b.bank_tran_id), raw: b,
  };
}

@Injectable()
export class SslCommerz {
  constructor(@Inject(CourierHttp) private readonly http: CourierHttp, @Inject(ENV) private readonly env: Env) {}

  private base(k: Keys): string {
    return this.env.SSLCOMMERZ_URL ?? (k.sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com");
  }

  /** Asks for a payment that doesn't exist: the answer says whether the keys are right. */
  async test(k: Keys): Promise<void> {
    const r = await this.get(k, "/validator/api/merchantTransIDvalidationAPI.php", { tran_id: "devengine-connection-test" });
    if (str(r.APIConnect) === "DONE") return;
    throw new AppError("validation_failed", str(r.APIConnect) === "INACTIVE" ? "SSLCommerz says this store is not active." : "SSLCommerz doesn't accept this store ID and password.", [{ path: "password", message: "refused" }]);
  }

  /** Opens a payment page; its address is where the customer goes. */
  async start(k: Keys, i: SessionInput): Promise<{ url: string } | { problem: string }> {
    const c = i.customer;
    const r = await this.post(k, "/gwprocess/v4/api.php", {
      total_amount: (i.amount / 100).toFixed(2), currency: "BDT", tran_id: i.tranId, success_url: `${i.returnUrl}/success`, fail_url: `${i.returnUrl}/fail`, cancel_url: `${i.returnUrl}/cancel`, ipn_url: i.ipnUrl, cus_name: c.name.slice(0, 50), cus_email: c.email.slice(0, 50),
      cus_add1: c.address.slice(0, 50), cus_city: c.city.slice(0, 50), cus_postcode: "1000", cus_country: "Bangladesh", cus_phone: c.phone, shipping_method: "NO", num_of_item: String(i.pieces), product_name: i.product.slice(0, 250), product_category: "Retail", product_profile: "general",
    });
    const url = str(r.GatewayPageURL);
    if (str(r.status) === "SUCCESS" && /^https?:\/\//.test(url)) return { url };
    return { problem: str(r.failedreason).slice(0, 300) || "refused" };
  }

  validate(k: Keys, valId: string): Promise<Verdict> {
    return this.get(k, "/validator/api/validationserverAPI.php", { val_id: valId, v: "1" }).then(readVerdict);
  }

  /** The confirmation number of a payment we only know by our own reference, when the money came. */
  async find(k: Keys, tranId: string): Promise<string | null> {
    const r = await this.get(k, "/validator/api/merchantTransIDvalidationAPI.php", { tran_id: tranId });
    if (str(r.APIConnect) !== "DONE") throw down();
    const list = Array.isArray(r.element) ? (r.element as Record<string, unknown>[]) : [];
    return str(list.find((e) => ["VALID", "VALIDATED"].includes(str(e.status)))?.val_id) || null;
  }

  private get(k: Keys, path: string, q: Record<string, string>): Promise<Record<string, unknown>> {
    return this.send({ method: "GET", url: `${this.base(k)}${path}?${new URLSearchParams({ ...q, store_id: k.storeId, store_passwd: k.password, format: "json" })}`, headers: {} });
  }
  private post(k: Keys, path: string, f: Record<string, string>): Promise<Record<string, unknown>> {
    return this.send({ method: "POST", url: `${this.base(k)}${path}`, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ store_id: k.storeId, store_passwd: k.password, ...f }).toString() });
  }
  private async send(r: { method: "GET" | "POST"; url: string; headers: Record<string, string>; body?: string }): Promise<Record<string, unknown>> {
    const a = await this.http.send(r).catch(() => { throw down(); }); // never the address: it holds the password
    if (a.status >= 400 || !a.json || typeof a.json !== "object") throw down();
    return a.json as Record<string, unknown>;
  }
}
