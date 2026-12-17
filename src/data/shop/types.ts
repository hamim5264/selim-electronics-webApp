// Phase C shop data (one mock database per shop). Mirrors the phase-H tables in
// docs/phase-C-pos-catalog-inventory.md §6. Money is integer paisa; quantities are in the product's base unit.
import type { MenuChoice } from "@devengine/core/menu";
import type { GiftCardPage, LoyaltyOverview } from "@devengine/contracts/rewards";
import type { HrState } from "@devengine/core/hr";
import type { AnyNoticeKind, NoticePrefs } from "@devengine/core/notices";
import type { SmsUsage } from "@devengine/contracts/khata";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import type { SessionSummary } from "@devengine/core/cash";
import type { Buckets, KhataRef, PayMethod, SupplierEntryKind } from "@devengine/core/khata";
import type { Medicine, SizeChartView } from "@devengine/contracts/catalogue";
import type { DealerLevelInput } from "@devengine/contracts/customers";
import type { Pack } from "@devengine/core/packs";
import type { AppliedPromo, CustomerGroup as PromoGroup, Promotion } from "@devengine/core/promotions";
import type { CourierView } from "@devengine/contracts/delivery";
import type { OrderView } from "@devengine/contracts/orders";
import type { AdvanceMethod, OrderPayment, OrderSource, OrderStatus, RiskSnapshot, ShipmentStatus } from "@devengine/core/orders";
import type { LoyaltyConfig } from "@devengine/core/rewards";
import type { SaleFlag } from "@devengine/core/sales";
import type { DomainStatus, MenuItem, StoreSettings, ThemeDoc } from "@devengine/core/storefront";
import type { ISODate, Paisa } from "../types";

export type { KhataRef, PayMethod, SupplierEntryKind } from "@devengine/core/khata";
export type { AppliedPromo, Promotion, PromoType } from "@devengine/core/promotions";
/** `level`: a dealer level (pack.wholesale) */
export type CustomerGroup = PromoGroup & { level?: DealerLevelInput };
/** Sold by the carton: qty counts cartons, price is for one. The line's own qty always counts pieces. */
export type LinePack = { unitId: string; name: string; nameBn?: string; factor: number; qty: number; price: Paisa };
/** Bought by the carton: what the supplier's bill says. */
export type BuyPack = { unitId: string; name?: string; factor?: number; qty: number; cost: Paisa };
export type { LoyaltyConfig } from "@devengine/core/rewards";

export type Unit = { id: string; name: string; nameBn: string; base: boolean; decimals: 0 | 3; conversions: { unitId: string; factor: number }[] };
export type Category = { id: string; nameEn: string; nameBn: string; parentId?: string | null; icon?: string; sort: number; archivedAt?: ISODate | null; sizeChartId?: string | null };
export type Brand = { id: string; name: string; archivedAt?: ISODate | null };
export type PriceList = { id: string; name: string; nameBn: string; kind: "wholesale" | "dealer" | "custom" | "online"; minQty?: number; prices: Record<string, Paisa> };

export type ProductKind = "standard" | "variant_parent" | "service" | "bundle";
export type Tracking = "none" | "serial" | "batch";
export type Product = {
  id: string; kind: ProductKind; nameEn: string; nameBn?: string; sku: string; barcode?: string;
  categoryId?: string | null; brandId?: string | null; unitId: string; img?: string; /** uploaded photo (connected mode) */ imageId?: string | null;
  trackStock: boolean; tracking: Tracking;
  vatRate: number; sdRate: number; priceIncludesVat: boolean;
  /** 0 when the server hides costs from this person's role (see useSeesCost) */
  cost: Paisa; price: Paisa; mrp?: Paisa; minPrice?: Paisa;
  warrantyMonths?: number; reorderLevel?: number; shelf?: string;
  online: { published: boolean; slug: string; description?: string };
  /** variant children: { Size: "M", Colour: "Navy" }; variant parents: attribute → values */
  attributes?: Record<string, string>;
  options?: { name: string; values: string[] }[];
  parentId?: string | null;
  bundleItems?: { productId: string; qty: number }[];
  /** connected mode: other units (1 carton = 24), photos after the cover, size chart, medicine details */
  packs?: Pack[]; gallery?: { id: string; image: { sm: string; md: string; lg: string } | null }[]; sizeChartId?: string | null; medicine?: Partial<Medicine> & { prescription: boolean };
  version: number; createdAt: ISODate; updatedAt: ISODate; archivedAt?: ISODate | null;
};

export type MovementReason =
  | "opening" | "sale" | "return" | "grn" | "transfer_out" | "transfer_in" | "transfer_loss"
  | "damaged" | "lost" | "found" | "expired" | "internal_use" | "correction" | "count" | "void" | "supplier_return" | /** parts and pieces used in a repair or claim */ "service";
export type RefType = "sale" | "return" | "grn" | "transfer_out" | "transfer_in" | "adjustment" | "count" | "opening" | "void" | "supplier_return" | "order" | "service";
export type StockMovement = {
  id: string; productId: string; branchId: string; qty: number; reason: MovementReason; refType: RefType; refId: string;
  unitCost: Paisa; serialIds?: string[]; batchId?: string; at: ISODate; by: string; note?: string;
};
/** Maintained by every action, like the phase-H trigger. `verifyStock` recomputes it from the movements. */
export type StockLevel = { onHand: number; avgCost: Paisa; /** connected mode: promised to online orders */ reserved?: number };

export type SerialStatus = "in_stock" | "sold" | "returned" | "defective" | "in_transfer" | /** packed for an online order */ "picked" | /** used in a repair that isn't handed over yet */ "in_service";
export type Serial = { id: string; productId: string; serial: string; status: SerialStatus; branchId: string; grnId?: string; saleId?: string | null; warrantyUntil?: ISODate | null };
/** Batch quantity is derived: Σ movements with this batchId. The server sends it as `qty`. */
export type Batch = { id: string; productId: string; branchId: string; batchNo: string; mfgDate?: ISODate | null; expiryDate: ISODate; qty?: number };

export type Tender = "cash" | "bkash" | "nagad" | "rocket" | "upay" | "card" | "bangla_qr" | "khata" | "gift_card" | "loyalty" | "exchange"
  /** cash on delivery: collected by the courier, a receivable until the payout (phase E) */ | "cod";
export type SalePayment = {
  method: Tender; amount: Paisa; trxId?: string; tendered?: Paisa; change?: Paisa;
  /** gift_card tender: which card */ giftCardId?: string;
  /** loyalty tender: points spent */ points?: number;
};
export type SaleLine = {
  productId: string; nameSnapshot: string; qty: number; unitId: string; unitPrice: Paisa;
  /** line discount in paisa after applying % or fixed */
  discount: Paisa; cartDiscount: Paisa; vatRate: number; vatAmount: Paisa; sdAmount: Paisa; total: Paisa;
  /** automatic promotion discount on this line (phase D) */
  promoDiscount?: Paisa;
  serialIds?: string[]; batchAllocations?: { batchId: string; /** connected mode */ batchNo?: string; qty: number }[]; costSnapshot: Paisa;
  /** connected mode: the numbers of serialIds, in the same order (a sold serial is no longer in the stock list) */ serialNos?: string[];
  priceListId?: string | null; returnedQty?: number; pack?: LinePack;
  categoryId?: string | null; brandId?: string | null;
};
export type SaleStatus = "completed" | "void" | "returned" | "partially_returned";
export type Sale = {
  id: string; invoiceNo: string; branchId: string; registerId: string; cashierId: string; customerId?: string | null;
  lines: SaleLine[]; subtotal: Paisa; discountTotal: Paisa; vatTotal: Paisa; sdTotal: Paisa; rounding: Paisa; total: Paisa;
  payments: SalePayment[]; status: SaleStatus; createdAt: ISODate; idempotencyKey: string;
  note?: string; voidReason?: string; voidedAt?: ISODate | null; exchangeOf?: string | null; approvedBy?: string | null;
  /** register session the money went into (phase D) */
  sessionId?: string | null; voidSessionId?: string | null;
  promotions?: AppliedPromo[]; couponCode?: string | null;
  loyalty?: { earned: number; redeemed: number };
  /** online order this invoice belongs to (phase E) */ orderId?: string | null; /** connected mode: part of the total, not a product */ deliveryCharge?: Paisa;
  /** receipt template version it was issued under: reprints never pick up later template changes (phase G) */
  receiptVersion?: number;
  // connected mode (H3)
  cashierName?: string;
  /** lists from the server carry the name; the customer itself isn't always loaded */ customerName?: string | null;
  /** number on the receipt when the sale was made without a connection: R1-0004 */ receiptNo?: string | null;
  /** still in this till's outbox */ pending?: boolean;
  /** what an offline sale needs checked, until someone has looked at it */ flags?: SaleFlag[];
};

export type RefundMethod = Tender | "store_credit";
export type ReturnLine = { productId: string; qty: number; amount: Paisa; restock: boolean; serialIds?: string[]; batchAllocations?: { batchId: string; qty: number }[] };
export type SaleReturn = {
  id: string; number: string; saleId: string; branchId: string; lines: ReturnLine[]; total: Paisa;
  refunds: { method: RefundMethod; amount: Paisa }[]; reason: string; at: ISODate; by: string;
  exchangeSaleId?: string | null; approvedBy?: string | null; sessionId?: string | null;
  /** loyalty points taken back because the goods came back */ pointsReversed?: number;
};

export type CartLine = {
  key: string; productId: string; qty: number; unitPrice: Paisa; discount: { kind: "fixed" | "pct"; value: number };
  serialIds?: string[]; priceListId?: string | null; priceOverride?: boolean;
  /** what the product sells for: a lower typed price counts as a discount */ listPrice?: Paisa;
  pack?: LinePack & { listPrice?: Paisa };
};
export type HeldSale = { id: string; registerId: string; lines: CartLine[]; customerId?: string | null; cartDiscount: { kind: "fixed" | "pct"; value: number }; at: ISODate; note?: string;
  /** connected mode: on the server for every counter of the branch, or still waiting on this device */ by?: string; branchId?: string; total?: Paisa; onServer?: boolean; /** sent, but no answer came: the server may have it */ tried?: boolean; expiresAt?: ISODate };

export type Address = { id: string; label: string; line: string; area?: string; district?: string; phone?: string };
export type Customer = {
  id: string; nameEn: string; nameBn?: string; phone: string; email?: string; avatar?: string | null; priceListId?: string | null;
  /** cached Σ gave − Σ got over the khata ledger (positive = the customer owes the shop). verifyLedgers recomputes it. */
  due: Paisa;
  /** cached Σ loyalty transactions */
  loyaltyPoints: number;
  groupId?: string | null; creditLimit?: Paisa | null; optInSms: boolean; /** no offers by SMS */ noOffers?: boolean;
  tag?: string; tags?: string[]; notes?: string; addresses?: Address[]; createdAt: ISODate;
  /** BIN, or the NID of a buyer without one: the big-invoice list (Mushak-6.10) needs it */ taxId?: string;
};
export type Supplier = {
  id: string; name: string; phone: string; contact?: string; bin?: string; address?: string;
  /** cached Σ opening + bill − payment − return over the supplier ledger (positive = we owe them) */
  payable: Paisa; createdAt: ISODate;
  // connected mode: as the server added them up, because the ledger is loaded only on the supplier's own page
  ageing?: Buckets; paidThisMonth?: Paisa;
};

// ── phase D: ledgers ─────────────────────────────────────────────────────────────
/** Append-only. A correction is a reversal entry of the opposite kind (`reverses`), never an edit. */
export type KhataEntry = {
  id: string; customerId: string; kind: "gave" | "got"; amount: Paisa; refType: KhataRef; refId?: string | null;
  method?: PayMethod | null; trxId?: string; branchId?: string | null; sessionId?: string | null;
  note?: string; photo?: string; /** connected mode: the picture is fetched when somebody opens it */ hasPhoto?: boolean; at: ISODate; by: string;
  reverses?: string | null; reversedBy?: string | null; reason?: string;
};
export type SupplierEntry = {
  id: string; number?: string; supplierId: string; kind: SupplierEntryKind; amount: Paisa; refId?: string | null;
  method?: PayMethod | null; reference?: string; branchId?: string | null; sessionId?: string | null;
  note?: string; at: ISODate; by: string; reverses?: string | null; reversedBy?: string | null; reason?: string;
};
export type SupplierReturn = {
  id: string; number: string; supplierId: string; branchId: string; lines: { productId: string; qty: number; cost: Paisa; batchId?: string | null }[];
  total: Paisa; reason: string; at: ISODate; by: string;
};

// ── messaging and share links ────────────────────────────────────────────────────
export type MessageStatus = /** connected mode: on its way, arrived, or the gateway refused it */ "queued" | "delivered" | "failed" | "sent" | "held_dnd" | "blocked_opt_out" | "blocked_limit";
export type Message = {
  id: string; channel: "sms" | "whatsapp"; to: string; customerId?: string | null; kind: "reminder" | "receipt" | "statement" | "otp" | "order" | "notice" | "offer" | "unfinished";
  body: string; segments: number; status: MessageStatus; at: ISODate; sendAt: ISODate; sentAt?: ISODate | null; by: string;
};
export type Reminder = { id: string; customerId: string; channel: "sms" | "whatsapp"; everyDays: number; nextAt: ISODate; active: boolean; createdAt: ISODate; by: string };
export type ShareLink = { token: string; kind: "statement"; customerId: string; createdAt: ISODate; expiresAt: ISODate; views: number; by: string; revokedAt?: ISODate | null };

// ── promotions, gift cards, loyalty ──────────────────────────────────────────────
/** Connected mode: how often an offer was used and what it gave away, counted by the server. `usedBy`: per customer, where that is limited. */
export type ShopPromotion = Promotion & { used?: number; given?: number; month?: { used: number; given: number }; usedBy?: Record<string, number> };
export type PromoRedemption = { promotionId: string; saleId: string; customerId?: string | null; amount: Paisa; at: ISODate };

export type GiftCard = {
  id: string; code: string; kind: "gift" | "store_credit"; initial: Paisa;
  /** cached Σ txns */ balance: Paisa;
  customerId?: string | null; expiresAt?: ISODate | null; status: "active" | "void"; createdAt: ISODate; by: string;
};
export type GiftCardTxn = {
  id: string; cardId: string; kind: "issue" | "redeem" | "refund" | "topup" | "void" | "expire"; amount: Paisa;
  saleId?: string | null; returnId?: string | null; method?: PayMethod | null; trxId?: string; branchId?: string | null; sessionId?: string | null;
  at: ISODate; by: string; note?: string;
};
export type LoyaltyTxn = { id: string; customerId: string; kind: "earn" | "redeem" | "reverse" | "refund" | "expire" | "adjust"; points: number; saleId?: string | null; returnId?: string | null; note?: string; at: ISODate; by: string };

// ── cash drawer and expenses ─────────────────────────────────────────────────────
/** note value in taka → count */
export type Denoms = Record<string, number>;
export type RegisterSession = {
  id: string; number: string; registerId: string; branchId: string; status: "open" | "closed";
  openedBy: string; openedAt: ISODate; float: Paisa; floatDenoms?: Denoms;
  closedBy?: string | null; closedAt?: ISODate | null; counted?: Paisa | null; countedDenoms?: Denoms; expected?: Paisa | null; variance?: Paisa | null;
  note?: string; heldDiscarded?: number;
  /** connected mode: the figures as the server added them up */ summary?: SessionSummary;
};
export type CashMoveReason = "bank_deposit" | "petty_expense" | "owner_withdrawal" | "change_float" | "other";
export type CashMovement = { id: string; sessionId: string; kind: "cash_in" | "cash_out"; reason: CashMoveReason; amount: Paisa; note?: string; at: ISODate; by: string };
export type ExpenseCategory = { id: string; nameEn: string; nameBn: string; icon: string; archivedAt?: ISODate | null };
export type Expense = {
  id: string; number: string; branchId: string; categoryId: string; amount: Paisa; method: PayMethod;
  /** paid from the register drawer: lowers the session's expected cash */ fromDrawer: boolean; sessionId?: string | null;
  vendor?: string; note?: string; receipt?: string; /** connected mode: fetched when somebody opens it */ hasReceipt?: boolean; at: ISODate; by: string; voidedAt?: ISODate | null; voidReason?: string;
};

// ── VAT ──────────────────────────────────────────────────────────────────────────
/** Mushak-6.8: the price of a sale went up after the invoice (amount includes VAT). */
export type DebitNote = { id: string; number: string; saleId: string; amount: Paisa; vat: Paisa; reason: string; at: ISODate; by: string };

export type ShopAudit = { id: string; at: ISODate; by: string; action: string; target: string; detail?: string; customerId?: string | null; supplierId?: string | null };

export type PoStatus = "draft" | "ordered" | "partially_received" | "received" | "closed" | "cancelled";
export type PoLine = { productId: string; qty: number; cost: Paisa; receivedQty: number; pack?: BuyPack };
export type PurchaseOrder = {
  id: string; number: string; supplierId: string; branchId: string; status: PoStatus; lines: PoLine[];
  note?: string; expectedAt?: ISODate | null; createdAt: ISODate; orderedAt?: ISODate | null; closedAt?: ISODate | null;
};
export type GrnLine = { productId: string; pack?: BuyPack; qty: number; cost: Paisa; landedCost: Paisa; serials?: string[]; batchNo?: string; expiryDate?: ISODate; mfgDate?: ISODate };
export type Grn = {
  id: string; number: string; poId?: string | null; supplierId: string; branchId: string; lines: GrnLine[];
  charges: { label: string; amount: Paisa }[]; total: Paisa; at: ISODate; by: string; note?: string;
  /** the supplier's Mushak-6.3 for these goods: needed for input credit */ vatInvoice?: VatInvoice | null;
};
export type VatInvoice = { no: string; /** YYYY-MM-DD */ date: string; vat: Paisa; /** all of it paid through a bank or mobile banking */ paidByBank: boolean };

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
  nameEn: string; nameBn: string; logo?: string; /** the tab icon of the website */ favicon?: string; phone: string;
  address: { division: string; district: string; upazila: string; area: string };
  hours: string;
  vat: { status: VatStatus; bin?: string; pricesIncludeVat: boolean; defaultRate: number };
  rounding: boolean; allowNegativeStock: boolean; returnWindowDays: number;
  managerPin: string; cashierDiscountCapPct: number;
  receipt: { width: 58 | 80; lang: "en" | "bn" | "both"; footer: string; showVatBreakdown: boolean };
  payments: Record<"cash" | "bkash" | "nagad" | "rocket" | "upay" | "card" | "bangla_qr", boolean> & { walletNumber: string; qrImage?: string };
  scale: { prefix: string; itemDigits: number; valueDigits: number; mode: "weight" | "price"; decimals?: number };
  // phase D
  khata: { reminderTemplate: string; dndStart: number; dndEnd: number; statementDays: number; overdueDays: number };
  cash: { varianceReasonOver: Paisa };
  /** days a held sale waits (connected mode; 7 when left out) */ heldDays?: number;
  /** connected mode: instalments */ kisti?: ShopSettingsView["kisti"]["value"]["kisti"];
  loyalty: LoyaltyConfig;
  /** merchant discount rate per tender, % (for the payment-method report; unverified defaults) */
  mdr: Partial<Record<Tender, number>>;
  /** Mushak-6.3: ask for the buyer's name, address and BIN above this total (unverified default ৳25,000) */
  buyerInfoThreshold: Paisa;
  // phase E
  orders: OrderSettings;
  // phase G
  /** cash rounding step when `rounding` is on (৳1 or ৳5) */
  roundingStep?: 1 | 5;
  business: BusinessSettings;
  /** the parts of the menu the owner put away (connected mode) */
  menu?: MenuChoice;
  tax: TaxExtra;
  pay: PaymentSettings;
  receiptX: ReceiptExtra;
  receiptVersions: { version: number; at: ISODate; by: string; receipt: ShopSettings["receipt"]; extra: ReceiptExtra }[];
  printers: PrinterProfile[];
  labels: LabelSettings;
  barcode: { internalPrefix: string; nextNumber: number };
  notify: NoticePrefs;
  sms: SmsSettings;
  language: LanguageSettings;
  data: { backupEmail: string; backupEvery: "off" | "weekly" | "monthly"; closureRequestedAt?: ISODate | null; closureReason?: string };
  developer: { offline: boolean };
  /** optimistic concurrency per section (phase H: 409 on a stale If-Match) */
  versions: Record<string, number>;
};

// ── phase G: settings, staff and roles, notifications ──
export type BusinessSettings = {
  legalName: string; tradeLicence: string; ownerName: string; email: string;
  /** 0 = Sunday … 6 = Saturday */
  hours: { day: number; open: string; close: string; closed: boolean }[];
};
export type TaxExtra = {
  circle: string; division: string; sdRate: number;
  efdMode: "none" | "manual" | "device";
  /** VAT status changes with the date each one took effect: reports split at these dates */
  history: { status: VatStatus; from: ISODate; at: ISODate; by: string }[];
};
export type WalletKey = "bkash" | "nagad" | "rocket" | "upay";
export type PaymentSettings = {
  order: Tender[];
  wallets: Record<WalletKey, { number: string; type: "personal" | "merchant" }>;
  cardBank: string;
  requireTrx: Partial<Record<Tender, boolean>>;
  gateway: { storeId: string; mode: "sandbox" | "live"; secretSet: boolean; secretLast4: string; updatedAt?: ISODate | null };
};
export type ReceiptExtra = {
  paper: 58 | 80 | "a4"; showLogo: boolean; header: string; headerBn: string; footerBn: string;
  showBin: boolean; mushak63: boolean; qr: boolean; digits: "en" | "bn"; returnPolicy: string; version: number;
};
export type PrinterConnection = "dialog" | "usb" | "serial" | "bluetooth" | "agent";
export type PrinterProfile = {
  id: string; name: string; registerId: string | null; connection: PrinterConnection; paper: 58 | 80;
  bangla: "raster" | "text"; autoCut: boolean; drawerKick: boolean; copies: number;
};
export type LabelSettings = {
  size: "38x25" | "50x25" | "50x30" | "a4_65"; barcode: "code128" | "ean13"; language: "tspl" | "zpl" | "browser";
  fields: { name: boolean; price: boolean; sku: boolean; barcode: boolean; shop: boolean; mrp: boolean };
};
export type { AnyNoticeKind, NoticeChannel, NoticeKind, NoticePrefs } from "@devengine/core/notices";
export type Notice = {
  id: string; kind: AnyNoticeKind; title: string; titleBn: string; body: string; bodyBn: string;
  /** admin path after /:shop/admin/ */
  link?: string; at: ISODate; readAt?: ISODate | null;
  /** de-duplication key: one notice per event */
  key: string;
};
export type SmsTemplate = { id: string; name: string; en: string; bn: string };
export type SmsSettings = {
  sender: "shared" | "masking"; maskingId: string; maskingStatus: "none" | "requested" | "approved" | "rejected";
  templates: SmsTemplate[];
};
export type SmsCredit = { id: string; delta: number; reason: "purchase" | "monthly" | "send" | "refund" | "adjust"; note?: string; at: ISODate; by: string };
export type LanguageSettings = {
  uiLang: "en" | "bn"; uiDigits: "en" | "bn"; receiptDigits: "en" | "bn";
  dateFormat: "d_mon_y" | "dmy" | "ymd"; bnCalendar: boolean; rounding: "none" | "1" | "5";
};

export type Permission = string;
export type Role = { id: string; name: string; nameBn: string; system: boolean; permissions: Permission[]; discountLimitPct: number };
export type MemberStatus = "invited" | "active" | "deactivated";
export type Member = {
  id: string; name: string; /** public address of their photo */ avatar?: string | null; phone: string; email?: string; roleId: string;
  /** branches this member may work in; empty = every branch */
  branchIds: string[];
  status: MemberStatus;
  /** demo only: phase H stores an Argon2id hash on the server */
  pin: string;
  owner?: boolean;
  /** connected mode: the person's account, which sales are booked under */ userId?: string;
  /** connected mode: they chose a PIN (the PIN itself never leaves the server) */ hasPin?: boolean;
  /** connected mode, invited: the link stops working then */ expiresAt?: ISODate | null;
  lastActiveAt?: ISODate | null; createdAt: ISODate; invitedBy?: string;
};

/**
 * Connected mode: totals the server added up over whole ledgers. The screens use them where they would otherwise add
 * up the entries themselves, because only a part of those is loaded.
 */
export type ServerFigures = {
  /** customers with a balance: when the khata last changed and how old the debt is */ khata: Record<string, { lastAt: ISODate | null; ageing: Buckets }>;
  sms?: SmsUsage; cards?: NonNullable<GiftCardPage["totals"]> & { liability: Paisa }; points?: Omit<LoyaltyOverview, "txns">;
};
export type HrPerson = { id: string; userId: string; name: string; roleId: string; left: boolean };
export type ShopDb = {
  figures?: ServerFigures;
  /** connected mode: who is signed in. The team list holds only people who work at the shop, and only for those who may see it. */
  me?: Member;
  myRole?: Role;
  /** connected mode: whose days and pay the server sent, and for each loaded month who was on its sheet and whether its payroll is final */
  hrServer?: { people: HrPerson[]; months: Record<string, { ids: string[]; locked: boolean }> };
  /** connected mode: older notices can be asked for with this */ noticePage?: { next: string | null; unread: number };
  schema: 6;
  tenantId: string;
  vertical: string;
  /** branch ids in the tenant's order: fixes the BR1/BR2 document prefixes */
  branchIds: string[];
  products: Product[];
  categories: Category[];
  brands: Brand[];
  units: Unit[];
  /** connected mode */ sizeCharts?: SizeChartView[];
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
  /** connected mode only */ website?: Website;
  invites: { phone: string; role: "manager" | "cashier" | "stock"; at: ISODate }[];
  labelQueue: { productId: string; qty: number; /** the label of this unit: its barcode and price */ unitId?: string }[];
  /** `${branchId}:${doc}:${year}` → next number */
  seq: Record<string, number>;
  // ── phase D ──
  khata: KhataEntry[];
  customerGroups: CustomerGroup[];
  supplierEntries: SupplierEntry[];
  supplierReturns: SupplierReturn[];
  messages: Message[];
  reminders: Reminder[];
  shareLinks: ShareLink[];
  promotions: ShopPromotion[];
  promoRedemptions: PromoRedemption[];
  giftCards: GiftCard[];
  giftCardTxns: GiftCardTxn[];
  loyaltyTxns: LoyaltyTxn[];
  sessions: RegisterSession[];
  cashMovements: CashMovement[];
  expenseCategories: ExpenseCategory[];
  expenses: Expense[];
  debitNotes: DebitNote[];
  audit: ShopAudit[];
  /** monthly turnover before the shop moved to DevEngine ("YYYY-MM" → paisa): feeds the rolling 12-month turnover monitor */
  turnoverBefore: Record<string, Paisa>;
  // ── phase E ──
  orders: Order[];
  courierAccounts: CourierAccount[];
  /** connected mode: what the shop can ship with, and its own accounts */ couriers?: CourierView[];
  zones: DeliveryZone[];
  payouts: CourierPayout[];
  disputes: Dispute[];
  blocklist: BlockEntry[];
  // ── phase F ──
  store: StoreState;
  // ── phase G ──
  members: Member[];
  roles: Role[];
  notices: Notice[];
  smsCredits: SmsCredit[];
  // ── staff management (HR) ──
  hr: HrState;
};

// ── staff management: attendance, leave, salary, payroll ───────────────────────
// The shapes live in @devengine/core (shared with the backend).
export type {
  Allowance, Attendance, AttendanceStatus, DayKey, HrSettings, HrState, LeaveRequest, LeaveType, PayItem, PayLine, PayProfile, PayrollRun, SalaryAdvance,
} from "@devengine/core/hr";

// ── phase E: online orders and delivery ─────────────────────────────────────────
export type { OrderSource, OrderStatus, AdvanceMethod, OrderPayment, RiskLevel, RiskSnapshot, ShipmentStatus } from "@devengine/core/orders";
export type ShipTo = { name: string; phone: string; division: string; district: string; upazila: string; area?: string; line: string };
export type OrderLine = {
  productId: string; nameSnapshot: string; qty: number; unitPrice: Paisa; total: Paisa;
  /** picked at the pack step */ serialIds?: string[]; /** connected mode: their numbers, in the same order */ serialNos?: string[];
  /** average cost when the goods left (ship) */ costSnapshot?: Paisa;
  /** FEFO batches taken at ship */ batchAllocations?: { batchId: string; qty: number }[];
  /** RTO inspection result */ returnedGood?: number; returnedDamaged?: number;
};
/** Any courier: Super Admin can add one at any time. */
export type CourierKey = string;
export type TrackingEvent = { status: ShipmentStatus; note?: string; at: ISODate };
export type Shipment = {
  courier: CourierKey; consignmentId: string; trackingCode: string; areaRef: string; weightKg: number; weightPhoto?: string;
  charge: Paisa; codFee: Paisa; codAmount: Paisa; status: ShipmentStatus; events: TrackingEvent[];
  /** what the courier says it collected (set on delivery, checked against the payout) */ collected?: Paisa | null;
  payoutId?: string | null; bookedAt: ISODate; idempotencyKey?: string; rtoReceivedAt?: ISODate | null;
  // connected mode (H5)
  trackingUrl?: string | null; /** the courier reports by itself */ live?: boolean; canCancel?: boolean; hasWeightPhoto?: boolean;
};
export type OrderEvent = { from: OrderStatus | null; to: OrderStatus; at: ISODate; by: string; note?: string };
export type Order = {
  id: string; orderNo: string; source: OrderSource; customerId: string | null; shipTo: ShipTo;
  items: OrderLine[]; subtotal: Paisa; discount: Paisa; deliveryCharge: Paisa; total: Paisa; weightKg: number;
  payment: OrderPayment; status: OrderStatus; /** where it goes back to when the hold is released */ holdFrom?: OrderStatus | null;
  risk?: RiskSnapshot | null; branchId: string; shipment?: Shipment | null; saleId?: string | null;
  notes?: string; comments: { text: string; at: ISODate; by: string }[]; tags: string[]; events: OrderEvent[];
  cancelReason?: string; idempotencyKey: string; createdAt: ISODate; updatedAt: ISODate;
  /** connected mode: a booking that is running or didn't end well */ booking?: OrderView["booking"]; invoiceNo?: string | null;
  /** storefront: an online payment (or advance) the customer still has to complete */ pendingPayment?: { amount: Paisa; method: AdvanceMethod; expiresAt: ISODate; attempts: number } | null;
  /** storefront: opens the confirmation page without signing in */ trackToken?: string;
};
export type OrderSettings = {
  /** online fulfilment branch (null = the first branch) */ branchId: string | null;
  autoHoldHigh: boolean; /** COD above this needs an advance (null = off) */ advanceAbove: Paisa | null;
  autoCancelDays: number; /** contribute to and read the network risk counts */ networkSharing: boolean; defaultCourier: CourierKey | null;
};
export type CourierAccount = { id: string; courier: CourierKey; pickupStore: string; isDefault: boolean; status: "connected" | "error"; maskedKey: string; connectedAt: ISODate };
export type DeliveryZone = {
  id: string; name: string; nameBn: string; districts: string[]; upazilas?: string[];
  baseCharge: Paisa; baseKg: number; perExtraKg: Paisa; codFeePct: number; freeAbove?: Paisa | null; etaText: string;
};
export type PayoutLine = {
  consignmentId: string; collected: Paisa; deliveryFee: Paisa; codFee: Paisa; returnFee: Paisa;
  orderId?: string | null; orderNo?: string | null; expected?: Paisa | null; status: "matched" | "mismatch" | "unknown";
};
export type CourierPayout = {
  id: string; number: string; courier: CourierKey; ref: string; amount: Paisa; receivedAt: ISODate; lines: PayoutLine[];
  /** amount received − what the matched lines say is due (0 = clean) */ difference: Paisa; expenseId?: string | null; by: string;
};
export type DisputeStatus = "open" | "sent" | "resolved" | "rejected";
export type Dispute = {
  id: string; number: string; orderId: string; orderNo?: string; courier: CourierKey; kind: "weight" | "charge" | "cod";
  claimed: Paisa; charged: Paisa; note: string; evidence?: string; status: DisputeStatus; credit?: Paisa | null;
  at: ISODate; by: string; resolvedAt?: ISODate | null;
};
export type BlockEntry = { phone: string; reason: string; at: ISODate; by: string };

// ── phase F: storefront ─────────────────────────────────────────────────────────
export type { ThemeKey, ThemeLook, SectionType, SectionInstance, ThemeTokens, MenuItem, ThemeDoc, PolicyKind, StoreSettings, DomainStatus } from "@devengine/core/storefront";
export type ThemeVersion = { id: string; doc: ThemeDoc; at: ISODate; by: string; note?: string };
export type StorePage = { id: string; slug: string; title: string; titleBn?: string; body: string; published: boolean; updatedAt: ISODate };
export type StoreDomain = { hostname: string; status: DomainStatus; token: string; addedAt: ISODate; checkedAt?: ISODate | null; checks: number };
export type StoreCustomer = { phone: string; customerId: string | null; wishlist: string[]; addresses: ShipTo[]; createdAt: ISODate; lastLogin: ISODate };
/** connected mode: the website as /context describes it */
export type Website = { url: string; live: boolean; gateway: "live" | "test" | null; pixelId: string; ga4Id: string };
export type StoreState = {
  status: "draft" | "live"; settings: StoreSettings; draft: ThemeDoc; published: ThemeDoc | null; versions: ThemeVersion[];
  pages: StorePage[]; menus: { header: MenuItem[]; footer: MenuItem[] }; domain: StoreDomain | null;
  customers: StoreCustomer[]; visits: Record<string, number>; draftSavedAt?: ISODate | null;
};
