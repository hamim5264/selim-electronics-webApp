// Status badges used by the legacy customer pages (phase D rebuilds them on the shop data).
import type { BadgeVariant } from "../../ui/legacy/primitives";

export type SaleStatus = "paid" | "partial" | "due" | "returned" | "refunded" | "cancelled";

export const salesStatusBadge: Record<SaleStatus, { v: BadgeVariant; l: string }> = {
  paid: { v: "success", l: "Paid" }, partial: { v: "partial", l: "Partially Paid" }, due: { v: "error", l: "Due" },
  returned: { v: "muted", l: "Returned" }, refunded: { v: "info", l: "Refunded" }, cancelled: { v: "muted", l: "Cancelled" },
};
