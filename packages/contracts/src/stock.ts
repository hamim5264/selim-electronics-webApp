import { z } from "zod";
import { ADJUST_REASON_LIST } from "@devengine/core/stock";
import { CursorQuery, Id, Quantity, cursorPage } from "./common.ts";

/** Stock per branch, its movement history, adjustments, counts and transfers (H2). */

const Qty = Quantity.min(0).max(10_000_000);
const Note = z.string().trim().max(500).optional().transform((v) => v || undefined);
const SerialIds = z.array(Id).max(1000).optional();

export const LevelView = z.object({ productId: z.string(), branchId: z.string(), onHand: z.number(), reserved: z.number(), avgCost: z.number().nullable() });
export type LevelView = z.infer<typeof LevelView>;
export const SERIAL_STATUS = ["in_stock", "sold", "returned", "defective", "in_transfer", "picked", "in_service"] as const;
export const SerialView = z.object({ id: z.string(), productId: z.string(), serial: z.string(), status: z.enum(SERIAL_STATUS), branchId: z.string(), grnId: z.string().optional() });
export type SerialView = z.infer<typeof SerialView>;
export const BatchView = z.object({ id: z.string(), productId: z.string(), branchId: z.string(), batchNo: z.string(), mfgDate: z.string().nullable(), expiryDate: z.string(), qty: z.number() });
export type BatchView = z.infer<typeof BatchView>;
/** Everything on the shelves the member may see: levels, batches with stock, serials not sold yet. */
export const StockView = z.object({ levels: z.array(LevelView), batches: z.array(BatchView), serials: z.array(SerialView) });
export type StockView = z.infer<typeof StockView>;

export const MOVEMENT_REASONS = ["opening", "sale", "return", "grn", "transfer_out", "transfer_in", "transfer_loss", "damaged", "lost", "found", "expired", "internal_use", "correction", "count", "void", "supplier_return", "service"] as const;
export const REF_TYPES = ["sale", "return", "grn", "transfer_out", "transfer_in", "adjustment", "count", "opening", "void", "supplier_return", "order", "service"] as const;
export const MovementView = z.object({
  id: z.string(), productId: z.string(), branchId: z.string(), qty: z.number(), reason: z.enum(MOVEMENT_REASONS), refType: z.enum(REF_TYPES), refId: z.string(),
  unitCost: z.number().nullable(), serialIds: z.array(z.string()).optional(), batchId: z.string().optional(), at: z.string(), by: z.string(), note: z.string().optional(),
});
export type MovementView = z.infer<typeof MovementView>;
export const MovementQuery = CursorQuery.extend({
  productId: Id.optional(), branchId: Id.optional(), reason: z.enum(MOVEMENT_REASONS).optional(),
  /** also the variants of `productId` */
  withVariants: z.stringbool().default(false),
});
export type MovementQuery = z.infer<typeof MovementQuery>;
export const MovementPage = cursorPage(MovementView);
export type MovementPage = z.infer<typeof MovementPage>;

export const StockCheck = z.object({ ok: z.boolean(), checked: z.number(), mismatches: z.array(z.object({ productId: z.string(), branchId: z.string(), level: z.number(), movements: z.number() })) });
export type StockCheck = z.infer<typeof StockCheck>;

// ── adjustments ────────────────────────────────────────────────────────────────────────
export const AdjustInput = z.object({
  branchId: Id, reason: z.enum(ADJUST_REASON_LIST), note: Note,
  lines: z.array(z.object({ productId: Id, qty: Quantity.min(-10_000_000).max(10_000_000), batchId: Id.optional(), serialIds: SerialIds })).min(1).max(200),
});
export type AdjustInput = z.infer<typeof AdjustInput>;
export const AdjustmentView = z.object({
  id: z.string(), number: z.string(), branchId: z.string(), reason: z.enum(ADJUST_REASON_LIST), note: z.string().optional(),
  lines: z.array(z.object({ productId: z.string(), qty: z.number(), batchId: z.string().optional(), serialIds: z.array(z.string()).optional() })), at: z.string(), by: z.string(),
});
export type AdjustmentView = z.infer<typeof AdjustmentView>;

// ── transfers ──────────────────────────────────────────────────────────────────────────
export const TRANSFER_STATUS = ["draft", "sent", "received", "partially_received", "cancelled"] as const;
export const TransferInput = z.object({ fromBranchId: Id, toBranchId: Id, note: Note, lines: z.array(z.object({ productId: Id, qty: Qty, serialIds: SerialIds })).max(200) });
export type TransferInput = z.infer<typeof TransferInput>;
/** `index` is the line's place in the sent transfer. A line left out counts as fully received. */
export const TransferReceiveInput = z.object({ lines: z.array(z.object({ index: z.number().int().min(0), qty: Qty, serialIds: SerialIds })).max(500), lossReason: Note });
export type TransferReceiveInput = z.infer<typeof TransferReceiveInput>;
export const TransferView = z.object({
  id: z.string(), number: z.string(), fromBranchId: z.string(), toBranchId: z.string(), status: z.enum(TRANSFER_STATUS),
  lines: z.array(z.object({ productId: z.string(), qty: z.number(), receivedQty: z.number().optional(), serialIds: z.array(z.string()).optional(), batchId: z.string().nullable().optional() })),
  note: z.string().optional(), lossReason: z.string().optional(), createdAt: z.string(), sentAt: z.string().nullable(), receivedAt: z.string().nullable(), by: z.string(),
});
export type TransferView = z.infer<typeof TransferView>;

// ── counts ─────────────────────────────────────────────────────────────────────────────
export const COUNT_STATUS = ["counting", "submitted", "approved", "cancelled"] as const;
export const CountInput = z.object({ branchId: Id, scope: z.object({ kind: z.enum(["all", "category", "shelf"]), value: z.string().max(60).optional(), label: z.string().trim().min(1).max(160) }) });
export type CountInput = z.infer<typeof CountInput>;
export const CountLinesInput = z.object({ lines: z.array(z.object({ productId: Id, counted: Qty.nullable() })).min(1).max(500) });
export type CountLinesInput = z.infer<typeof CountLinesInput>;
export const CountView = z.object({
  id: z.string(), number: z.string(), branchId: z.string(), scope: z.object({ kind: z.enum(["all", "category", "shelf"]), value: z.string().optional(), label: z.string() }), status: z.enum(COUNT_STATUS),
  lines: z.array(z.object({ productId: z.string(), expected: z.number(), counted: z.number().nullable() })),
  createdAt: z.string(), submittedAt: z.string().nullable(), approvedAt: z.string().nullable(), by: z.string(),
});
export type CountView = z.infer<typeof CountView>;
