// The open API and the webhooks of a shop: what a key may do, what is told to other software, and when a failed
// delivery is tried again. Pure: no I/O.

export const API_SCOPES = ["products.read", "products.write", "stock.read", "customers.read", "customers.write", "orders.read", "orders.write", "sales.read"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const SCOPE_TEXT: Record<ApiScope, { en: string; bn: string }> = {
  "products.read": { en: "See products and prices", bn: "পণ্য ও দাম দেখা" }, "products.write": { en: "Add products", bn: "পণ্য যোগ" }, "stock.read": { en: "See stock", bn: "স্টক দেখা" },
  "customers.read": { en: "See customers and dues", bn: "গ্রাহক ও বাকি দেখা" }, "customers.write": { en: "Add customers", bn: "গ্রাহক যোগ" }, "orders.read": { en: "See orders", bn: "অর্ডার দেখা" },
  "orders.write": { en: "Create orders", bn: "অর্ডার তৈরি" }, "sales.read": { en: "See sales", bn: "বিক্রি দেখা" },
};
/** What a key can do, in the words of the shop's own roles. Cost prices and profit are in none of them. */
export const SCOPE_PERMISSIONS: Record<ApiScope, string[]> = {
  "products.read": ["products.view"], "products.write": ["products.view", "products.create"], "stock.read": ["stock.view"], "customers.read": ["customers.view", "khata.view"], "customers.write": ["customers.view", "customers.create"],
  "orders.read": ["orders.view"], "orders.write": ["orders.view", "orders.create"], "sales.read": ["sales.view", "sales.view_all"],
};
export const KEY_PREFIX = "dek_";
export const MAX_KEYS = 20;
export const MAX_ENDPOINTS = 10;
/** Requests one key may make a minute. */
export const API_PER_MINUTE = 120;

export const WEBHOOK_EVENTS = ["order.created", "order.status_changed", "sale.created", "stock.low", "product.updated"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export const EVENT_TEXT: Record<WebhookEvent, { en: string; bn: string }> = {
  "order.created": { en: "A new order", bn: "নতুন অর্ডার" }, "order.status_changed": { en: "An order moved on", bn: "অর্ডারের অবস্থা বদলেছে" }, "sale.created": { en: "A sale", bn: "বিক্রি" },
  "stock.low": { en: "A product runs low", bn: "পণ্যের স্টক কম" }, "product.updated": { en: "A product was added or changed", bn: "পণ্য যোগ বা বদল" },
};

/** Minutes until the next try, after the first, the second, … failure. Then it is given up: about a day and a half. */
const WAIT_MIN = [1, 5, 30, 120, 360, 720, 1440];
export const MAX_TRIES = WAIT_MIN.length + 1;
/** null: no more tries. */
export const nextTry = (failures: number, now: Date): Date | null => (failures >= 1 && failures <= WAIT_MIN.length ? new Date(now.getTime() + WAIT_MIN[failures - 1] * 60_000) : null);
/** Given-up deliveries in a row after which an address is switched off. */
export const OFF_AFTER = 5;
/** A signature older than this shouldn't be trusted by whoever gets it. */
export const SIGNATURE_MINUTES = 5;
/** What is signed: the moment and the exact body, so an old message can't be sent again with a new time. */
export const signedText = (timestamp: number, body: string) => `${timestamp}.${body}`;
