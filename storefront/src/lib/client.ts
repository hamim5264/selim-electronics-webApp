// The shop's API as a customer's browser calls it, on the same address as the page.
import type { ErrorBody } from "@devengine/contracts/errors";
import type { AdClick } from "@devengine/contracts/growth";
import type { CartLine, CheckoutDone, DeliveryQuote, PayStart, StoreAccount, StoreOrderView, StoreOtpSent, StoreOtpVerified, StoreQuote } from "@devengine/contracts/storefront";
import { StoreError, type StoreClient } from "@devengine/storefront-ui/client";

async function call<T>(method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, credentials: "same-origin", headers: body === undefined ? {} : { "content-type": body instanceof Blob ? body.type : "application/json" }, body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new StoreError("network", "");
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as unknown;
  if (res.ok && json !== null) return json as T;
  const e = (json as ErrorBody | null)?.error;
  throw e ? new StoreError(e.code, e.message, e.details) : new StoreError("network", ""); // a proxy's own page: the shop is out of reach
}

/** `click`: what the ad networks left in this browser, sent along with an order when the shop measures its adverts. */
export function apiClient(shop: string, click: () => AdClick | undefined = () => undefined): StoreClient {
  const at = `/api/v1/store/${shop}`, id = encodeURIComponent;
  return {
    delivery: q => call<DeliveryQuote>("GET", `${at}/delivery?${new URLSearchParams({ district: q.district, upazila: q.upazila ?? "", amount: String(q.amount) })}`),
    cart: items => call<CartLine[]>("POST", `${at}/cart`, { items }),
    quote: q => call<StoreQuote>("POST", `${at}/quote`, q),
    checkout: o => call<CheckoutDone>("POST", `${at}/checkout`, { ...o, ad: click() }),
    order: token => call<StoreOrderView>("GET", `${at}/orders/${id(token)}`),
    track: q => call<StoreOrderView>("POST", `${at}/track`, q),
    pay: token => call<PayStart>("POST", `${at}/payments/${id(token)}/start`),
    otp: o => call<StoreOtpSent>("POST", `${at}/otp`, o),
    verify: o => call<StoreOtpVerified>("POST", `${at}/otp/verify`, o),
    logout: () => call<void>("POST", `${at}/logout`),
    account: () => call<StoreAccount>("GET", `${at}/account`).catch((e: unknown) => { if (e instanceof StoreError && e.code === "unauthenticated") return null; throw e; }),
    photo: picture => call<{ avatar: string | null }>(picture ? "PUT" : "DELETE", `${at}/account/avatar`, picture ?? undefined),
    wish: (productId, on) => call<void>(on ? "PUT" : "DELETE", `${at}/wishlist/${id(productId)}`),
    forget: addressId => call<void>("DELETE", `${at}/addresses/${id(addressId)}`),
    draft: d => call<void>("POST", `${at}/checkout/draft`, d),
    enquire: e => call<void>("POST", `${at}/enquiries`, e),
    review: (token, r) => call<void>("POST", `${at}/orders/${id(token)}/reviews`, r),
    visit: () => call<void>("POST", `${at}/visit`),
  };
}
