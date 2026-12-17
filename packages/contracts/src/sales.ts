import { z } from "zod";
import { SALE_FLAGS } from "@devengine/core/sales";
import type { AppliedPromo } from "@devengine/core/promotions";
import type { CatalogueSetup, ProductView } from "./catalogue.ts";
import type { SessionView } from "./cash.ts";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import { CustomerView, type CustomerGroupView } from "./customers.ts";
import type { TillPromotion } from "./promotions.ts";
import type { GiftCardView } from "./rewards.ts";
import type { ShopSettingsValues, ShopSettingsView } from "./shop-settings.ts";
import type { BatchView, LevelView, StockView } from "./stock.ts";

/** Sales, returns, exchanges and voids (H3). Money in paisa; the server works out every total again. */
const Money = Paisa.min(0).max(100_000_000_000);
const Discount = z.object({ kind: z.enum(["fixed", "pct"]), value: z.number().min(0).max(100_000_000_000) }).refine((d) => d.kind !== "pct" || d.value <= 100, "0 to 100%");
const Reason = (min: number) => z.string().trim().min(min).max(500);

/** What a till takes. khata, gift_card and loyalty are paid from a balance, not into a drawer. */
export const SALE_TENDERS = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "khata", "gift_card", "loyalty"] as const;
const PaymentInput = z.object({ method: z.enum(SALE_TENDERS), amount: Money, trxId: z.string().trim().max(80).optional(), /** gift_card: which one */ giftCardId: Id.optional() });
/** How a return is paid back. gift_card goes back to the card that paid; store_credit makes or tops up the customer's own. */
export const REFUND_METHODS = [...SALE_TENDERS, "store_credit"] as const;
const RefundInput = z.object({ method: z.enum(REFUND_METHODS), amount: Money, trxId: z.string().trim().max(80).optional() });
const Promo = z.object({ id: z.string().max(80), name: z.string().max(160), amount: Money });

/** Sold by the carton: `qty` of the line stays in the product's own unit (factor × pack.qty) and the money is pack.qty × pack.price. */
const PackLine = z.object({ unitId: Id, name: z.string().trim().min(1).max(40), nameBn: z.string().trim().max(40).optional(), factor: z.number().positive().max(1_000_000), qty: Quantity.positive().max(1_000_000), price: Money });
export const SaleLineInput = z.object({
  pack: PackLine.optional(),
  productId: Id, qty: Quantity.positive().max(1_000_000), unitPrice: Money, discount: Discount.default({ kind: "fixed", value: 0 }),
  /** a price typed at the till instead of the product's own */ priceOverride: z.boolean().default(false),
  serialIds: z.array(Id).max(500).optional(),
  /** offline sales: the tax rates the receipt was made with */ tax: z.object({ vatRate: z.number().min(0).max(100), sdRate: z.number().min(0).max(500), inclusive: z.boolean() }).optional(),
  /** offline sales: what offers took off this line on the receipt */ promoDiscount: Money.optional(),
}).refine((l) => !l.pack || Math.round(l.pack.factor * l.pack.qty * 1000) === Math.round(l.qty * 1000), { path: ["qty"], message: "The pieces don't match the cartons" });
export type SaleLineInput = z.infer<typeof SaleLineInput>;

const SaleBase = z.object({
  /** made by the till: the same id is the same sale, however often it is sent */ id: Id,
  branchId: Id, registerId: Id, sessionId: Id.nullable().default(null), customerId: Id.nullable().default(null),
  lines: z.array(SaleLineInput).min(1).max(300), cartDiscount: Discount.default({ kind: "fixed", value: 0 }),
  payments: z.array(PaymentInput).max(20),
  /** what the till showed: a different result on the server is price_changed, never a silent change */ total: Money,
  note: z.string().trim().max(500).optional(), approvalIds: z.array(Id).max(10).default([]), couponCode: z.string().trim().max(40).nullish(),
});
export const OfflineInfo = z.object({
  receiptNo: z.string().regex(/^R\d{1,4}-\d{4,9}$/), soldAt: z.iso.datetime(), cashierId: Id, rounding: z.union([z.literal(0), z.literal(1), z.literal(5)]),
  /** version of the receipt template it was printed with */ receiptVersion: z.number().int().min(1).optional(),
  /** offers the till applied */ promotions: z.array(Promo).max(50).default([]),
});
export const SaleInput = SaleBase.extend({ /** sold as quoted: exactly its lines, at its prices, once */ quotationId: Id.nullish(), /** set when the sale was made without a connection */ offline: OfflineInfo.optional() });
export type SaleInput = z.infer<typeof SaleInput>;

const PaidWith = z.object({ method: z.string(), amount: z.number(), trxId: z.string().optional(), tendered: z.number().optional(), change: z.number().optional(), giftCardId: z.string().optional(), points: z.number().optional() });
export const SALE_STATUS = ["completed", "void", "returned", "partially_returned"] as const;
export const SaleLineView = z.object({
  productId: z.string(), nameSnapshot: z.string(), qty: z.number(), unitId: z.string(), unitPrice: z.number(), discount: z.number(), cartDiscount: z.number(), promoDiscount: z.number().optional(),
  vatRate: z.number(), vatAmount: z.number(), sdAmount: z.number(), total: z.number(), /** null for people who don't see costs */ costSnapshot: z.number().nullable(),
  priceListId: z.string().nullable(), categoryId: z.string().nullable(), brandId: z.string().nullable(), returnedQty: z.number().optional(),
  serialIds: z.array(z.string()).optional(), /** in the same order as serialIds */ serialNos: z.array(z.string()).optional(), warrantyUntil: z.string().nullable().optional(),
  /** sold by the carton; returnedQty and qty count pieces */ pack: z.object({ unitId: z.string(), name: z.string(), nameBn: z.string().optional(), factor: z.number(), qty: z.number(), price: z.number() }).optional(),
  batchAllocations: z.array(z.object({ batchId: z.string(), batchNo: z.string(), qty: z.number() })).optional(),
});
export const SaleView = z.object({
  id: z.string(), invoiceNo: z.string(), receiptNo: z.string().nullable(), branchId: z.string(), /** "online" for an order's invoice */ registerId: z.string(), cashierId: z.string(), cashierName: z.string(), customerId: z.string().nullable(),
  /** the online order this is the invoice of */ orderId: z.string().nullable(), /** part of the total, on top of the lines */ deliveryCharge: z.number().optional(),
  lines: z.array(SaleLineView), subtotal: z.number(), discountTotal: z.number(), vatTotal: z.number(), sdTotal: z.number(), rounding: z.number(), total: z.number(),
  payments: z.array(PaidWith), status: z.enum(SALE_STATUS), createdAt: z.string(), note: z.string().optional(),
  voidReason: z.string().optional(), voidedAt: z.string().nullable(), exchangeOf: z.string().nullable(), approvedBy: z.string().nullable(),
  sessionId: z.string().nullable(), voidSessionId: z.string().nullable(), receiptVersion: z.number(), flags: z.array(z.enum(SALE_FLAGS)),
  promotions: z.custom<AppliedPromo[]>().optional(), couponCode: z.string().nullable(), loyalty: z.object({ earned: z.number(), redeemed: z.number() }).optional(),
});
export type SaleView = z.infer<typeof SaleView>;

export const ReturnView = z.object({
  id: z.string(), number: z.string(), saleId: z.string(), branchId: z.string(),
  lines: z.array(z.object({ index: z.number(), productId: z.string(), qty: z.number(), amount: z.number(), restock: z.boolean(), serialIds: z.array(z.string()).optional() })),
  total: z.number(), refunds: z.array(z.object({ method: z.string(), amount: z.number(), trxId: z.string().optional() })), reason: z.string(), at: z.string(), by: z.string(),
  exchangeSaleId: z.string().nullable(), approvedBy: z.string().nullable(), sessionId: z.string().nullable(), pointsReversed: z.number().optional(),
});
export type ReturnView = z.infer<typeof ReturnView>;

/** One sale with everything its page shows. */
export type SaleDetail = { sale: SaleView; returns: ReturnView[]; customer: CustomerView | null; exchangeSales: { id: string; invoiceNo: string }[]; /** the sale whose goods paid for this one */ exchangeFrom: { id: string; invoiceNo: string } | null; /** the quotation it was made from */ quotation?: { id: string; number: string } | null };
/** Stock after the change, for the products it touched. */
export type StockChange = { levels: LevelView[]; batches: BatchView[] };
/** `customer`: with their balances after it. */
export type SaleDone = { sale: SaleView; stock: StockChange; customer: CustomerView | null };

export const SaleQuery = CursorQuery.extend({
  q: z.string().trim().max(100).optional(), from: DhakaDate.optional(), to: DhakaDate.optional(), branchId: Id.optional(), status: z.enum(SALE_STATUS).optional(),
  method: z.enum([...SALE_TENDERS, "exchange", "cod"]).optional(), cashierId: Id.optional(), customerId: Id.optional(), sessionId: Id.optional(), /** offline sales nobody has looked at yet */ flagged: z.stringbool().default(false),
});
export type SaleQuery = z.infer<typeof SaleQuery>;
export const SalePage = cursorPage(SaleView.extend({ customerName: z.string().nullable() })).extend({
  /** of everything that matches, voided sales left out; first page only */
  summary: z.object({ count: z.number(), total: z.number(), discount: z.number(), vat: z.number(), refunded: z.number(), flagged: z.number() }).nullable(),
});
export type SalePage = z.infer<typeof SalePage>;

// ── returns, exchanges, voids ──────────────────────────────────────────────────────────
/** `index` is the line's place on the sale. `restock: false` = damaged, it doesn't go back on the shelf. */
const ReturnLineInput = z.object({ index: z.number().int().min(0).max(299), qty: Quantity.positive().max(1_000_000), restock: z.boolean(), serialIds: z.array(Id).max(500).optional() });
const ReturnBase = z.object({ lines: z.array(ReturnLineInput).min(1).max(300), reason: Reason(3), sessionId: Id.nullable().default(null), approvalIds: z.array(Id).max(10).default([]) });
export const ReturnInput = ReturnBase.extend({ refunds: z.array(RefundInput).max(10) });
export type ReturnInput = z.infer<typeof ReturnInput>;
/** `storeCredit`: the card that was made or topped up. */
export type ReturnDone = { sale: SaleView; ret: ReturnView; stock: StockChange; customer: CustomerView | null; storeCredit: GiftCardView | null };
/** A return and a new sale in one step: only the difference is paid, or given back with `refundMethod`. */
export const ExchangeInput = ReturnBase.extend({ refundMethod: z.enum(REFUND_METHODS).default("cash"), refundTrxId: z.string().trim().max(80).optional(), sale: SaleBase.omit({ approvalIds: true, sessionId: true }) });
export type ExchangeInput = z.infer<typeof ExchangeInput>;
export type ExchangeDone = { original: SaleView; ret: ReturnView; sale: SaleView; stock: StockChange; customer: CustomerView | null; storeCredit: GiftCardView | null };
export const VoidInput = z.object({ reason: Reason(5), sessionId: Id.nullable().default(null), approvalIds: z.array(Id).max(10).default([]) });
export type VoidInput = z.infer<typeof VoidInput>;

// ── approvals ──────────────────────────────────────────────────────────────────────────
/** What somebody with the permission can allow a colleague once, by typing their PIN at the till. */
export const APPROVABLE = ["sales.discount.above_limit", "sales.price.below_min", "sales.void", "sales.return.after_window", "sales.credit.above_limit"] as const;
export type Approvable = (typeof APPROVABLE)[number];
export const ApprovalInput = z.object({ permission: z.enum(APPROVABLE), pin: z.string().regex(/^\d{4,6}$/), reason: z.string().trim().max(200).default("") });
export type ApprovalInput = z.infer<typeof ApprovalInput>;
export const ApprovalView = z.object({ id: z.string(), permission: z.enum(APPROVABLE), approver: z.string(), expiresAt: z.string() });
export type ApprovalView = z.infer<typeof ApprovalView>;

// ── the till ───────────────────────────────────────────────────────────────────────────
export const BootstrapQuery = z.object({ /** `at` of the last answer: only what changed since then */ since: z.iso.datetime().optional() });
export type BootstrapQuery = z.infer<typeof BootstrapQuery>;
/**
 * Everything a till needs to sell, also without a connection. With `since`, products, stock and customers hold only
 * what changed (sold serials and emptied batches included); the short lists always come whole.
 */
export type Bootstrap = {
  /** last receipt number (R1-0007: 7) sold offline on each register, so another browser there goes on from it */ receipts: Record<string, number>;
  at: string; full: boolean; products: ProductView[]; setup: CatalogueSetup; stock: StockView; customers: CustomerView[]; groups: CustomerGroupView[]; promotions: TillPromotion[]; settings: ShopSettingsView;
  /** open sessions at the branches this person works at */ sessions: SessionView[];
};

/** What a receipt prints: the sale as it was made and the template it was issued under. */
export type ReceiptView = {
  sale: SaleView; returns: ReturnView[]; customer: Pick<CustomerView, "nameEn" | "nameBn" | "phone"> | null; branch: { nameEn: string; nameBn: string | null }; registerName: string;
  business: ShopSettingsValues["business"]; tax: Pick<ShopSettingsValues["tax"], "vat">; template: { receipt: ShopSettingsValues["receipts"]["receipt"]; extra: ShopSettingsValues["receipts"]["receiptX"] };
};
