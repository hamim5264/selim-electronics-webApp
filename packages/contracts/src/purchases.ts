import { z } from "zod";
import { SUPPLIER_KINDS, SUPPLIER_REF_NEEDED, type Buckets } from "@devengine/core/khata";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import { Amount, PayMethod } from "./khata.ts";

/** Suppliers and what they are owed, purchase orders, goods received and sent back (H2, H4). */

const Price = Paisa.min(0).max(100_000_000_000);
const Qty = Quantity.min(0).max(10_000_000);
const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

export const SupplierInput = z.object({
  name: z.string().trim().min(1).max(160), phone: z.string().trim().min(5).max(30), contact: optText(160), bin: optText(40), address: optText(500),
  /** new suppliers only: what the shop already owes them */ opening: Price.optional(),
});
export type SupplierInput = z.infer<typeof SupplierInput>;
export const SupplierView = z.object({ id: z.string(), name: z.string(), phone: z.string(), contact: z.string().optional(), bin: z.string().optional(), address: z.string().optional(), createdAt: z.string(),
  /** > 0: the shop owes them */ payable: z.number(), ageing: z.custom<Buckets>().optional(), /** reversed payments left out */ paidThisMonth: z.number() });
export type SupplierView = z.infer<typeof SupplierView>;

/** Bought by the carton: `qty` of the line counts pieces, the bill is pack.qty × pack.cost. The server works out qty and cost from it. */
const PackBuy = z.object({ unitId: Id, qty: Qty.positive(), cost: Price });
const PackBought = z.object({ unitId: z.string(), name: z.string(), factor: z.number(), qty: z.number(), cost: z.number() });
export const PO_STATUS = ["draft", "ordered", "partially_received", "received", "closed", "cancelled"] as const;
export const PurchaseInput = z.object({
  supplierId: Id, branchId: Id, note: optText(500), expectedAt: DhakaDate.nullable().default(null),
  lines: z.array(z.object({ productId: Id, qty: Qty.positive(), cost: Price, pack: PackBuy.optional() })).min(1).max(300),
});
export type PurchaseInput = z.infer<typeof PurchaseInput>;
export const PurchaseStatusInput = z.object({ to: z.enum(["ordered", "cancelled", "closed"]) });
export type PurchaseStatusInput = z.infer<typeof PurchaseStatusInput>;
export const PurchaseView = z.object({
  id: z.string(), number: z.string(), supplierId: z.string(), branchId: z.string(), status: z.enum(PO_STATUS),
  lines: z.array(z.object({ productId: z.string(), qty: z.number(), cost: z.number(), receivedQty: z.number(), pack: PackBought.optional() })),
  note: z.string().optional(), expectedAt: z.string().nullable(), createdAt: z.string(), orderedAt: z.string().nullable(), closedAt: z.string().nullable(),
});
export type PurchaseView = z.infer<typeof PurchaseView>;

/** The supplier's Mushak-6.3 for goods received: without it their VAT can't be deducted (VAT Act s.46). */
export const VatInvoiceInput = z.object({ no: z.string().trim().min(1).max(60), date: DhakaDate, vat: Price, /** all of it paid through a bank or mobile banking */ paidByBank: z.boolean() });
export type VatInvoiceInput = z.infer<typeof VatInvoiceInput>;
export const VatInvoiceChange = z.object({ vatInvoice: VatInvoiceInput.nullable() });
export type VatInvoiceChange = z.infer<typeof VatInvoiceChange>;

export const GrnInput = z.object({
  poId: Id.nullable().default(null), supplierId: Id, branchId: Id, note: optText(500),
  lines: z.array(z.object({
    productId: Id, qty: Qty.positive(), cost: Price, pack: PackBuy.optional(),
    serials: z.array(z.string().trim().min(1).max(80)).max(1000).optional(), batchNo: optText(60), expiryDate: DhakaDate.optional(), mfgDate: DhakaDate.optional(),
  })).min(1).max(300),
  charges: z.array(z.object({ label: z.string().trim().min(1).max(80), amount: Price })).max(20).default([]),
  vatInvoice: VatInvoiceInput.nullable().default(null),
});
export type GrnInput = z.infer<typeof GrnInput>;
export const GrnView = z.object({
  id: z.string(), number: z.string(), poId: z.string().nullable(), supplierId: z.string(), branchId: z.string(),
  lines: z.array(z.object({
    productId: z.string(), qty: z.number(), cost: z.number(), landedCost: z.number(), pack: PackBought.optional(),
    serials: z.array(z.string()).optional(), batchNo: z.string().optional(), expiryDate: z.string().optional(), mfgDate: z.string().optional(),
  })),
  charges: z.array(z.object({ label: z.string(), amount: z.number() })), total: z.number(), at: z.string(), by: z.string(), note: z.string().optional(),
  vatInvoice: VatInvoiceInput.nullable(),
});
export type GrnView = z.infer<typeof GrnView>;

/** Everything the purchases screens list. */
export const PurchasesView = z.object({ suppliers: z.array(SupplierView), orders: z.array(PurchaseView), grns: z.array(GrnView) });
export type PurchasesView = z.infer<typeof PurchasesView>;

// ── what the shop owes suppliers (H4) ──────────────────────────────────────────────────
export const SupplierPaymentInput = z.object({ amount: Amount, method: PayMethod, reference: optText(80), note: optText(200), branchId: Id, /** the drawer the cash comes out of */ sessionId: Id.nullish().transform((v) => v ?? null) })
  .superRefine((p, ctx) => {
    if (SUPPLIER_REF_NEEDED.includes(p.method) && !p.reference) ctx.addIssue({ code: "custom", path: ["reference"], message: p.method === "cheque" ? "Enter the cheque number" : "Enter the transaction reference" });
    if (p.sessionId && p.method !== "cash") ctx.addIssue({ code: "custom", path: ["sessionId"], message: "Only cash comes out of the drawer" });
  });
export type SupplierPaymentInput = z.infer<typeof SupplierPaymentInput>;
export const SupplierEntryView = z.object({
  id: z.string(), supplierId: z.string(), number: z.string().optional(), kind: z.enum(SUPPLIER_KINDS), amount: z.number(), refId: z.string().nullable(), method: PayMethod.nullable(), reference: z.string().optional(), branchId: z.string().nullable(),
  sessionId: z.string().nullable(), note: z.string().optional(), at: z.string(), by: z.string(), reverses: z.string().nullable(), reversedBy: z.string().nullable(), reason: z.string().optional(), balance: z.number().optional(),
});
export type SupplierEntryView = z.infer<typeof SupplierEntryView>;
export const SupplierLedgerQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(100) });
export type SupplierLedgerQuery = z.infer<typeof SupplierLedgerQuery>;
export const SupplierLedgerPage = cursorPage(SupplierEntryView);
export type SupplierLedgerPage = z.infer<typeof SupplierLedgerPage>;
export type SupplierEntryDone = { entry: SupplierEntryView; supplier: SupplierView };

/** Goods sent back: stock leaves, and the shop owes `qty × cost` less. Batch products need the batch. */
export const SupplierReturnInput = z.object({
  branchId: Id, reason: z.string().trim().min(3).max(300), lines: z.array(z.object({ productId: Id, qty: Qty.positive(), cost: Price, batchId: Id.nullish().transform((v) => v ?? null) })).min(1).max(300),
});
export type SupplierReturnInput = z.infer<typeof SupplierReturnInput>;
export type SupplierReturnView = { id: string; number: string; supplierId: string; branchId: string; lines: { productId: string; qty: number; cost: number; batchId: string | null }[]; total: number; reason: string; at: string; by: string };
export type SupplierReturnDone = { ret: SupplierReturnView; supplier: SupplierView };
