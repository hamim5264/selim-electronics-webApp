// Phase C shop data (one mock database per shop). Mirrors the phase-H tables in
// docs/phase-C-pos-catalog-inventory.md §6. Money is integer paisa; quantities are in the product's base unit.
import type { ISODate, Paisa } from "../types";

export type Unit = { id: string; name: string; nameBn: string; base: boolean; decimals: 0 | 3; conversions: { unitId: string; factor: number }[] };
export type Category = { id: string; nameEn: string; nameBn: string; parentId?: string | null; icon?: string; sort: number; archivedAt?: ISODate | null };
export type Brand = { id: string; name: string; archivedAt?: ISODate | null };
export type PriceList = { id: string; name: string; nameBn: string; kind: "wholesale" | "dealer" | "custom"; minQty?: number; prices: Record<string, Paisa> };

export type ProductKind = "standard" | "variant_parent" | "service" | "bundle";
export type Tracking = "none" | "serial" | "batch";
export type Product = {
  id: string; kind: ProductKind; nameEn: string; nameBn?: string; sku: string; barcode?: string;
  categoryId?: string | null; brandId?: string | null; unitId: string; img?: string;
  trackStock: boolean; tracking: Tracking;
  vatRate: number; sdRate: number; priceIncludesVat: boolean;
  cost: Paisa; price: Paisa; mrp?: Paisa; minPrice?: Paisa;
  warrantyMonths?: number; reorderLevel?: number; shelf?: string;
  online: { published: boolean; slug: string; description?: string };
  /** variant children: { Size: "M", Colour: "Navy" }; variant parents: attribute → values */
  attributes?: Record<string, string>;
  options?: { name: string; values: string[] }[];
  parentId?: string | null;
  bundleItems?: { productId: string; qty: number }[];
  version: number; createdAt: ISODate; updatedAt: ISODate; archivedAt?: ISODate | null;
};

export type MovementReason =
  | "opening" | "sale" | "return" | "grn" | "transfer_out" | "transfer_in" | "transfer_loss"
  | "damaged" | "lost" | "found" | "expired" | "internal_use" | "correction" | "count" | "void";
export type RefType = "sale" | "return" | "grn" | "transfer_out" | "transfer_in" | "adjustment" | "count" | "opening" | "void";
export type StockMovement = {
  id: string; productId: string; branchId: string; qty: number; reason: MovementReason; refType: RefType; refId: string;
  unitCost: Paisa; serialIds?: string[]; batchId?: string; at: ISODate; by: string; note?: string;
};
/** Maintained by every action, like the phase-H trigger. `verifyStock` recomputes it from the movements. */
export type StockLevel = { onHand: number; avgCost: Paisa };

export type SerialStatus = "in_stock" | "sold" | "returned" | "defective" | "in_transfer";
export type Serial = { id: string; productId: string; serial: string; status: SerialStatus; branchId: string; grnId?: string; saleId?: string | null; warrantyUntil?: ISODate | null };
/** Batch quantity is derived: Σ movements with this batchId. */
export type Batch = { id: string; productId: string; branchId: string; batchNo: string; mfgDate?: ISODate | null; expiryDate: ISODate };

export type Tender = "cash" | "bkash" | "nagad" | "rocket" | "upay" | "card" | "bangla_qr" | "khata" | "gift_card" | "exchange";
export type SalePayment = { method: Tender; amount: Paisa; trxId?: string; tendered?: Paisa; change?: Paisa };
export type SaleLine = {
  productId: string; nameSnapshot: string; qty: number; unitId: string; unitPrice: Paisa;
  /** line discount in paisa after applying % or fixed */
  discount: Paisa; cartDiscount: Paisa; vatRate: number; vatAmount: Paisa; sdAmount: Paisa; total: Paisa;
  serialIds?: string[]; batchAllocations?: { batchId: string; qty: number }[]; costSnapshot: Paisa;
  priceListId?: string | null; returnedQty?: number;
};
export type SaleStatus = "completed" | "void" | "returned" | "partially_returned";
export type Sale = {
  id: string; invoiceNo: string; branchId: string; registerId: string; cashierId: string; customerId?: string | null;
  lines: SaleLine[]; subtotal: Paisa; discountTotal: Paisa; vatTotal: Paisa; sdTotal: Paisa; rounding: Paisa; total: Paisa;
  payments: SalePayment[]; status: SaleStatus; createdAt: ISODate; idempotencyKey: string;
  note?: string; voidReason?: string; voidedAt?: ISODate | null; exchangeOf?: string | null; approvedBy?: string | null;
};

export type ReturnLine = { productId: string; qty: number; amount: Paisa; restock: boolean; serialIds?: string[]; batchAllocations?: { batchId: string; qty: number }[] };
export type SaleReturn = {
  id: string; number: string; saleId: string; branchId: string; lines: ReturnLine[]; total: Paisa;
  refunds: { method: Tender | "store_credit"; amount: Paisa }[]; reason: string; at: ISODate; by: string;
  exchangeSaleId?: string | null; approvedBy?: string | null;
};

export type CartLine = {
  key: string; productId: string; qty: number; unitPrice: Paisa; discount: { kind: "fixed" | "pct"; value: number };
  serialIds?: string[]; priceListId?: string | null; priceOverride?: boolean;
};
export type HeldSale = { id: string; registerId: string; lines: CartLine[]; customerId?: string | null; cartDiscount: { kind: "fixed" | "pct"; value: number }; at: ISODate; note?: string };

export type Customer = { id: string; nameEn: string; nameBn?: string; phone: string; avatar?: string; priceListId?: string | null; due: Paisa; tag?: string; createdAt: ISODate };
export type Supplier = { id: string; name: string; phone: string; contact?: string; bin?: string; address?: string; payable: Paisa; createdAt: ISODate };

export type PoStatus = "draft" | "ordered" | "partially_received" | "received" | "closed" | "cancelled";
export type PoLine = { productId: string; qty: number; cost: Paisa; receivedQty: number };
export type PurchaseOrder = {
  id: string; number: string; supplierId: string; branchId: string; status: PoStatus; lines: PoLine[];
  note?: string; expectedAt?: ISODate | null; createdAt: ISODate; orderedAt?: ISODate | null; closedAt?: ISODate | null;
};
export type GrnLine = { productId: string; qty: number; cost: Paisa; landedCost: Paisa; serials?: string[]; batchNo?: string; expiryDate?: ISODate; mfgDate?: ISODate };
export type Grn = {
  id: string; number: string; poId?: string | null; supplierId: string; branchId: string; lines: GrnLine[];
  charges: { label: string; amount: Paisa }[]; total: Paisa; at: ISODate; by: string; note?: string;
};

export type TransferStatus = "draft" | "sent" | "received" | "partially_received" | "cancelled";
export type TransferLine = { productId: string; qty: number; receivedQty?: number; serialIds?: string[]; batchId?: string | null };
export type Transfer = {
  id: string; number: string; fromBranchId: string; toBranchId: string; status: TransferStatus; lines: TransferLine[];
  note?: string; lossReason?: string; createdAt: ISODate; sentAt?: ISODate | null; receivedAt?: ISODate | null; by: string;
};

export type CountStatus = "counting" | "submitted" | "approved" | "cancelled";
export type StockCount = {
  id: string; number: string; branchId: string; scope: { kind: "all" | "category" | "shelf"; value?: string; label: string };
  status: CountStatus; lines: { productId: string; expected: number; counted: number | null }[];
  createdAt: ISODate; submittedAt?: ISODate | null; approvedAt?: ISODate | null; by: string;
};

export type Adjustment = { id: string; number: string; branchId: string; reason: MovementReason; note?: string; lines: { productId: string; qty: number; batchId?: string; serialIds?: string[] }[]; at: ISODate; by: string };

export type VatStatus = "none" | "turnover" | "vat";
export type ShopSettings = {
  nameEn: string; nameBn: string; logo?: string; phone: string;
  address: { division: string; district: string; upazila: string; area: string };
  hours: string;
  vat: { status: VatStatus; bin?: string; pricesIncludeVat: boolean; defaultRate: number };
  rounding: boolean; allowNegativeStock: boolean; returnWindowDays: number;
  managerPin: string; cashierDiscountCapPct: number;
  receipt: { width: 58 | 80; lang: "en" | "bn" | "both"; footer: string; showVatBreakdown: boolean };
  payments: Record<"cash" | "bkash" | "nagad" | "rocket" | "upay" | "card" | "bangla_qr", boolean> & { walletNumber: string; qrImage?: string };
  scale: { prefix: string; itemDigits: number; valueDigits: number; mode: "weight" | "price" };
};

export type ShopDb = {
  schema: 1;
  tenantId: string;
  vertical: string;
  /** branch ids in the tenant's order: fixes the BR1/BR2 document prefixes */
  branchIds: string[];
  products: Product[];
  categories: Category[];
  brands: Brand[];
  units: Unit[];
  priceLists: PriceList[];
  /** key `${productId}|${branchId}` */
  levels: Record<string, StockLevel>;
  movements: StockMovement[];
  serials: Serial[];
  batches: Batch[];
  sales: Sale[];
  returns: SaleReturn[];
  held: HeldSale[];
  customers: Customer[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  grns: Grn[];
  transfers: Transfer[];
  counts: StockCount[];
  adjustments: Adjustment[];
  settings: ShopSettings;
  onboarding: { done: boolean; step: number; checklistDismissed: boolean; firstProducts?: "quick" | "import" | "sample" | null; storefrontPublished: boolean; courierConnected: boolean };
  invites: { phone: string; role: "manager" | "cashier" | "stock"; at: ISODate }[];
  labelQueue: { productId: string; qty: number }[];
  /** `${branchId}:${doc}:${year}` → next number */
  seq: Record<string, number>;
};
