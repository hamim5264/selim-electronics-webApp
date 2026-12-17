import { z } from "zod";
import { ALL_DISTRICTS } from "@devengine/core/address";
import { ACTIVITY_AREAS, type ActivityFacts } from "@devengine/core/activity";
import { MOVING_KINDS, type MovingKind, type Problem } from "@devengine/core/moving";
import { API_SCOPES, MAX_ENDPOINTS, WEBHOOK_EVENTS, type ApiScope, type WebhookEvent } from "@devengine/core/openData";
import { ORDER_SOURCES, ORDER_STATUSES } from "@devengine/core/orders";
import { toAsciiDigits } from "@devengine/core/format";
import { normPhone } from "@devengine/core/team/permissions";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import { SALE_STATUS } from "./sales.ts";

/**
 * A shop's data is its own: the copy of everything, moving in from another program or a paper khata, who did what, all
 * shops of one person, and the API and webhooks other software uses. Money in paisa, times in UTC.
 */
const Text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => Text(max).transform((v) => v || undefined).optional();
const Money = Paisa.min(0).max(100_000_000_000);

// ── the owner's copy of everything ─────────────────────────────────────────────────────
/** The owner types their password, or the PIN they use at the till. */
export const DataCopyInput = z.object({ password: z.string().min(1).max(200).optional(), pin: z.string().regex(/^\d{4,6}$/).optional() }).refine((i) => i.password || i.pin, { path: ["password"], message: "Type your password or PIN" });
export type DataCopyInput = z.infer<typeof DataCopyInput>;
export type DataCopyView = { id: string; status: "queued" | "done" | "failed"; size: number | null; rows: number | null; by: string; createdAt: string; expiresAt: string; /** still there to download */ ready: boolean };
export const KhataFileQuery = z.object({ format: z.enum(["xlsx", "pdf"]), lang: z.enum(["en", "bn"]).default("en") });
export type KhataFileQuery = z.infer<typeof KhataFileQuery>;

// ── moving in ──────────────────────────────────────────────────────────────────────────
export const MAX_MOVING_ROWS = 5000;
const Line = z.number().int().min(1).max(1_000_000), Due = Paisa.min(-100_000_000_000).max(100_000_000_000), Phone = z.string().transform((p, ctx) => {
  const n = normPhone(toAsciiDigits(p));
  if (!n) ctx.addIssue({ code: "custom", message: "Enter a Bangladesh mobile number" });
  return n ?? "";
});
const Qty = Quantity.min(0).max(10_000_000), Code = optional(60);
export const MOVING_ROWS = {
  customers: z.object({ line: Line, name: Text(160).min(1), phone: Phone, due: Due.optional(), creditLimit: Money.optional(), address: optional(300), email: optional(200), notes: optional(2000) }),
  suppliers: z.object({ line: Line, name: Text(160).min(1), phone: Phone, payable: Money.optional(), contact: optional(160), address: optional(500), bin: optional(40) }),
  products: z.object({ line: Line, name: optional(160), nameBn: optional(160), sku: Code, barcode: Code, category: optional(160), brand: optional(160), unit: optional(60), price: Money.optional(), cost: Money.optional(), mrp: Money.optional(), vatRate: z.number().min(0).max(100).optional(), reorderLevel: Qty.optional(), qty: Qty.optional() }),
  stock: z.object({ line: Line, sku: Code, barcode: Code, name: optional(160), qty: Qty, cost: Money.optional() }),
} as const;
const Base = {
  /** made by the browser: the same id is the same import, however often it is sent */ id: Id, fileName: Text(200).default(""),
  /** where the stock is; needed for products and stock */ branchId: Id.nullable().default(null),
  /** what happens with customers, suppliers and products that are in the shop already */ onExisting: z.enum(["skip", "update"]).default("skip"),
  /** set: the quantity is what is on the shelf now; add: it comes on top */ stockMode: z.enum(["set", "add"]).default("set"),
  /** new products: the prices in the list have VAT in them */ priceIncludesVat: z.boolean().default(true),
};
const rows = <T extends z.ZodType>(row: T) => z.array(row).min(1).max(MAX_MOVING_ROWS);
export const MovingInput = z.discriminatedUnion("kind", [
  z.object({ ...Base, kind: z.literal("customers"), rows: rows(MOVING_ROWS.customers) }), z.object({ ...Base, kind: z.literal("suppliers"), rows: rows(MOVING_ROWS.suppliers) }),
  z.object({ ...Base, kind: z.literal("products"), rows: rows(MOVING_ROWS.products) }), z.object({ ...Base, kind: z.literal("stock"), rows: rows(MOVING_ROWS.stock) }),
]).superRefine((i, ctx) => {
  if ((i.kind === "products" || i.kind === "stock") && !i.branchId) ctx.addIssue({ code: "custom", path: ["branchId"], message: "Choose the branch" });
  if (new Set(i.rows.map((r) => r.line)).size !== i.rows.length) ctx.addIssue({ code: "custom", path: ["rows"], message: "A line is in here twice" });
});
export type MovingInput = z.infer<typeof MovingInput>;
/** What would happen with a row, or did. `note`: done, with something to know. */
export type MovingVerdict = { line: number; will: "create" | "update" | "skip" | "fail"; problem: Problem | null };
export type MovingCheck = { rows: MovingVerdict[]; counts: Record<MovingVerdict["will"], number> };
export type MovingView = {
  id: string; kind: MovingKind; fileName: string; status: "queued" | "running" | "done" | "failed" | "undoing" | "undone"; total: number; processed: number; created: number; updated: number; skipped: number; failed: number; /** lines an undo had to leave */ kept: number;
  by: string; createdAt: string; finishedAt: string | null; undoneAt: string | null; canUndo: boolean; /** the first 500 lines with something to say */ problems: { line: number; state: string; problem: Problem }[];
};

// ── who did what ───────────────────────────────────────────────────────────────────────
export const ShopActivityQuery = CursorQuery.extend({
  /** a member, or "support" or "system" (DevEngine, jobs and API keys) */ who: z.union([Id, z.enum(["support", "system"])]).optional(), area: z.enum(ACTIVITY_AREAS).optional(), from: DhakaDate.optional(), to: DhakaDate.optional(), q: Text(80).optional(), limit: z.coerce.number().int().min(1).max(500).default(50),
});
export type ShopActivityQuery = z.infer<typeof ShopActivityQuery>;
export type ShopActivityLine = { id: string; at: string; who: string; kind: "member" | "support" | "platform" | "system" | "api"; action: string; target: string | null; facts: ActivityFacts };
export type ShopActivityPage = { items: ShopActivityLine[]; nextCursor: string | null; /** people to filter by; first page only */ people: { id: string; name: string }[] | null };

// ── all my shops ───────────────────────────────────────────────────────────────────────
export type MyShop = {
  tenantId: string; slug: string; name: string; nameBn: string; logo: string | null; role: string; roleBn: string; isOwner: boolean; mode: "full" | "read_only" | "locked";
  /** null: their role or the plan doesn't show it */ today: { count: number; total: number; yesterday: number } | null; dues: { get: number; customers: number } | null; alerts: { newOrders: number | null; lowStock: number | null; unread: number } | null;
};

// ── API keys ───────────────────────────────────────────────────────────────────────────
export const ApiKeyInput = z.object({ name: Text(60).min(2, "Give the key a name"), scopes: z.array(z.enum(API_SCOPES)).min(1, "Choose what the key may do").transform((s) => [...new Set(s)]) });
export type ApiKeyInput = z.infer<typeof ApiKeyInput>;
export type ApiKeyView = { id: string; name: string; /** the first letters, to tell keys apart */ hint: string; scopes: ApiScope[]; createdAt: string; by: string; lastUsedAt: string | null; revokedAt: string | null };
/** `key` is shown this once and never again. */
export type ApiKeyMade = { item: ApiKeyView; key: string };

// ── webhooks ───────────────────────────────────────────────────────────────────────────
export const EndpointInput = z.object({
  url: z.string().trim().max(500).refine((u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password; } catch { return false; } }, "Use an address that starts with https://"),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Choose at least one event").transform((e) => [...new Set(e)]), active: z.boolean().default(true),
});
export type EndpointInput = z.infer<typeof EndpointInput>;
export type EndpointView = { id: string; url: string; events: WebhookEvent[]; active: boolean; /** switched off by itself, after too many failures */ offAt: string | null; failures: number; createdAt: string; lastOkAt: string | null };
/** `secret` is shown when the address is added and when it is made anew, never in a list. */
export type EndpointMade = { item: EndpointView; secret: string };
export type DeliveryView = { id: string; endpointId: string; event: WebhookEvent | "test"; status: "waiting" | "sent" | "failed"; tries: number; httpStatus: number | null; error: string | null; createdAt: string; lastTryAt: string | null; nextTryAt: string | null };
export type OpenSetup = { keys: ApiKeyView[]; endpoints: EndpointView[]; maxEndpoints: typeof MAX_ENDPOINTS; docsUrl: string | null };

// ── the open API: /api/v1/open/… ───────────────────────────────────────────────────────
const at = { createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
export const OpenProduct = z.object({
  id: Id, name: z.string(), nameBn: z.string().nullable(), sku: z.string(), barcode: z.string().nullable(), kind: z.string(), /** the product this is a variant of */ parentId: Id.nullable(), attributes: z.record(z.string(), z.string()).nullable(),
  category: z.string().nullable(), brand: z.string().nullable(), unit: z.string(), /** paisa */ price: z.number(), mrp: z.number().nullable(), vatRate: z.number(), priceIncludesVat: z.boolean(), active: z.boolean(), ...at,
});
export type OpenProduct = z.infer<typeof OpenProduct>;
export const OpenProductInput = z.object({
  name: Text(160).min(1), nameBn: optional(160), sku: Text(60).min(1), barcode: optional(60), /** by name; made when the shop doesn't have it */ category: optional(160), brand: optional(160), /** by name; left out: the shop's usual unit */ unit: optional(60),
  price: Money, mrp: Money.optional(), vatRate: z.number().min(0).max(100).default(0), priceIncludesVat: z.boolean().default(true), reorderLevel: Qty.optional(),
});
export type OpenProductInput = z.infer<typeof OpenProductInput>;
export const OpenStock = z.object({ productId: Id, sku: z.string(), branchId: Id, branch: z.string(), onHand: z.number(), /** promised to online orders */ reserved: z.number(), available: z.number(), updatedAt: z.iso.datetime() });
export type OpenStock = z.infer<typeof OpenStock>;
export const OpenCustomer = z.object({ id: Id, name: z.string(), nameBn: z.string().nullable(), phone: z.string(), email: z.string().nullable(), /** paisa; above 0: owes the shop */ due: z.number(), active: z.boolean(), ...at });
export type OpenCustomer = z.infer<typeof OpenCustomer>;
export const OpenCustomerInput = z.object({ name: Text(160).min(1), nameBn: optional(160), phone: Phone, email: z.email().max(200).optional(), notes: optional(2000) });
export type OpenCustomerInput = z.infer<typeof OpenCustomerInput>;
export const OpenOrder = z.object({
  id: Id, orderNo: z.string(), status: z.enum(ORDER_STATUSES), source: z.enum(ORDER_SOURCES), branchId: Id, customerId: Id.nullable(),
  shipTo: z.object({ name: z.string(), phone: z.string(), district: z.string(), upazila: z.string(), area: z.string().nullable(), line: z.string() }),
  items: z.array(z.object({ productId: Id, name: z.string(), qty: z.number(), unitPrice: z.number(), total: z.number() })),
  subtotal: z.number(), discount: z.number(), deliveryCharge: z.number(), total: z.number(), /** what the courier collects */ cod: z.number(), courier: z.string().nullable(), trackingCode: z.string().nullable(), notes: z.string().nullable(), tags: z.array(z.string()), ...at,
});
export type OpenOrder = z.infer<typeof OpenOrder>;
export const OpenOrderInput = z.object({
  shipTo: z.object({ name: Text(160).min(1), phone: Text(40), district: z.string().refine((d) => ALL_DISTRICTS.includes(d), "Use one of the 64 districts, in English"), upazila: Text(80).default(""), area: optional(120), line: Text(500).min(3) }),
  items: z.array(z.object({ productId: Id, qty: Quantity.positive().max(100_000), /** left out: the product's own price */ unitPrice: Money.optional() })).min(1).max(100),
  source: z.enum(ORDER_SOURCES).exclude(["storefront"]).default("other"), branchId: Id.nullable().default(null), discount: Money.default(0), /** left out: from the shop's delivery areas */ deliveryCharge: Money.nullable().default(null), notes: optional(1000), tags: z.array(Text(40).min(1)).max(10).default([]),
});
export type OpenOrderInput = z.infer<typeof OpenOrderInput>;
export const OpenSale = z.object({
  id: Id, invoiceNo: z.string(), status: z.enum(SALE_STATUS), branchId: Id, customerId: Id.nullable(), orderId: Id.nullable(), lines: z.array(z.object({ productId: Id, name: z.string(), qty: z.number(), unitPrice: z.number(), discount: z.number(), vat: z.number(), total: z.number() })),
  subtotal: z.number(), discount: z.number(), vat: z.number(), total: z.number(), payments: z.array(z.object({ method: z.string(), amount: z.number() })), soldAt: z.iso.datetime(),
});
export type OpenSale = z.infer<typeof OpenSale>;
const Page = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(100).default(50) });
/** `updatedSince`: only what changed since a moment, for keeping a copy up to date. */
export const OpenListQuery = Page.extend({ updatedSince: z.iso.datetime({ offset: true }).optional() });
export type OpenListQuery = z.infer<typeof OpenListQuery>;
export const OpenProductQuery = OpenListQuery.extend({ sku: Text(60).optional(), barcode: Text(60).optional() });
export type OpenProductQuery = z.infer<typeof OpenProductQuery>;
export const OpenStockQuery = Page.extend({ productId: Id.optional(), branchId: Id.optional() });
export type OpenStockQuery = z.infer<typeof OpenStockQuery>;
export const OpenCustomerQuery = OpenListQuery.extend({ phone: Phone.optional() });
export type OpenCustomerQuery = z.infer<typeof OpenCustomerQuery>;
export const OpenOrderQuery = Page.extend({ status: z.enum(ORDER_STATUSES).optional(), from: DhakaDate.optional(), to: DhakaDate.optional() });
export type OpenOrderQuery = z.infer<typeof OpenOrderQuery>;
export const OpenSaleQuery = Page.extend({ from: DhakaDate.optional(), to: DhakaDate.optional() });
export type OpenSaleQuery = z.infer<typeof OpenSaleQuery>;
export const OpenProductPage = cursorPage(OpenProduct), OpenStockPage = cursorPage(OpenStock), OpenCustomerPage = cursorPage(OpenCustomer), OpenOrderPage = cursorPage(OpenOrder), OpenSalePage = cursorPage(OpenSale);
export type OpenPage<T> = { items: T[]; nextCursor: string | null };
/** What a webhook sends. `data` is the same shape the open API gives. */
export type WebhookBody = { id: string; event: WebhookEvent | "test"; createdAt: string; shop: string; data: unknown };
