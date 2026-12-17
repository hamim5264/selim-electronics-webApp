// What a store needs from its shop. The storefront app answers from the API, the demo from the browser's own data, the
// theme editor's preview from nothing at all.
import type {
  CartLine, CheckoutDone, CheckoutInput, DeliveryQuote, PayStart, QuoteInput, StoreAccount, StoreOrderView, StoreOtpInput, StoreOtpSent, StoreOtpVerified, StoreOtpVerifyInput, StoreQuote, StoreTrackInput,
} from "@devengine/contracts/storefront";
import type { EnquiryInput } from "@devengine/contracts/enquiries";
import type { DraftInput } from "@devengine/contracts/growth";
import type { ReviewInput } from "@devengine/contracts/sales-pages";
import type { CartItem } from "@devengine/core/storefront";

/** `shipTo` as the form has it: the server fills in the division. */
export type CheckoutSend = Omit<CheckoutInput, "note" | "shipTo"> & { note?: string; shipTo: { name: string; phone: string; district: string; upazila: string; line: string } };
export type StoreClient = {
  delivery: (q: { district: string; upazila?: string; amount: number }) => Promise<DeliveryQuote>;
  cart: (items: CartItem[]) => Promise<CartLine[]>;
  quote: (q: Omit<QuoteInput, "items"> & { items: CartItem[] }) => Promise<StoreQuote>;
  checkout: (o: CheckoutSend) => Promise<CheckoutDone>;
  order: (token: string) => Promise<StoreOrderView>;
  track: (q: StoreTrackInput) => Promise<StoreOrderView>;
  /** null: the order's own page takes the payment (the demo) */ pay: (token: string) => Promise<PayStart | null>;
  otp: (o: StoreOtpInput) => Promise<StoreOtpSent>;
  verify: (o: StoreOtpVerifyInput) => Promise<StoreOtpVerified>;
  logout: () => Promise<void>;
  /** null: nobody is signed in */ account: () => Promise<StoreAccount | null>;
  /** Their photo, made small already; null takes it away. Left out: no photos here. */ photo?: (picture: Blob | null) => Promise<{ avatar: string | null }>;
  wish: (productId: string, on: boolean) => Promise<void>;
  forget: (addressId: string) => Promise<void>;
  visit: () => Promise<void>;
  /** Keeps what was typed at the checkout. Left out: nothing is kept here. */ draft?: (d: DraftInput) => Promise<void>;
  /** A message to the shop from its website. Left out: the form isn't shown. */ enquire?: (e: EnquiryInput) => Promise<void>;
  /** Left out: no reviews here. */ review?: (token: string, r: ReviewInput) => Promise<void>;
};
/** Why the shop said no. `code` as in the API's contracts; "network" = no answer. */
export class StoreError extends Error {
  readonly code: string;
  readonly details: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "StoreError";
    this.code = code;
    this.details = details;
  }
  get reason(): string | undefined { return (this.details as { reason?: string } | undefined)?.reason; }
}

const BN: Record<string, string> = {
  network: "সার্ভারে যাওয়া যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।", rate_limited: "অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।", price_changed: "দাম বদলেছে। নতুন মোট দেখে আবার অর্ডার করুন।", out_of_stock: "কার্টের কোনো পণ্য যথেষ্ট স্টকে নেই। কার্টটি দেখুন।",
  approval_required: "আগে ফোন যাচাই করুন বা ডেলিভারি চার্জ দিন।", not_found: "পাওয়া যায়নি।", unavailable: "এখন করা যাচ্ছে না। দোকানে ফোন করুন।", unauthenticated: "আগে সাইন ইন করুন।", internal: "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।",
  closed: "দোকান এখন অর্ডার নিচ্ছে না।", sign_in: "এই দোকানে অর্ডার করতে আগে সাইন ইন করুন।", payment: "অন্য উপায়ে টাকা দিন।", min_order: "অর্ডারটি দোকানের সর্বনিম্ন অর্ডারের কম।", code: "কোডটি মেলেনি।", trx: "TrxID টি মেসেজ থেকে দেখে লিখুন। আগে ব্যবহার করা TrxID চলবে না।",
};
const EN: Record<string, string> = { price_changed: "The price has changed. Check the new total and order again.", network: "Can't reach the shop. Check your connection and try again." };
/** What went wrong, in the customer's language. */
export function sayError(e: unknown, bn: boolean): string {
  if (!(e instanceof StoreError)) return e instanceof Error && !bn ? e.message : bn ? BN.internal : "Something went wrong. Please try again.";
  const field = Array.isArray(e.details) ? (e.details as { path?: string; message?: string }[])[0] : undefined, first = field?.message;
  if (bn) return (e.reason && BN[e.reason]) || (field?.path === "code" && BN.code) || (field?.path === "wallet.trxId" && BN.trx) || BN[e.code] || "তথ্যগুলো দেখে আবার চেষ্টা করুন।";
  return EN[e.code] ?? (e.code === "validation_failed" && first && first !== "invalid" ? first : e.message);
}
