// Phase C shop data (one mock database per shop). Mirrors the phase-H tables in
// docs/phase-C-pos-catalog-inventory.md §6. Money is integer paisa; quantities are in the product's base unit.
import type { ISODate, Paisa } from "../types";

export type Unit = { id: string; name: string; nameBn: string; base: boolean; decimals: 0 | 3; conversions: { unitId: string; factor: number }[] };
export type Category = { id: string; nameEn: string; nameBn: string; parentId?: string | null; icon?: string; sort: number; archivedAt?: ISODate | null };
export type Brand = { id: string; name: string; archivedAt?: ISODate | null };
export type PriceList = { id: string; name: string; nameBn: string; kind: "wholesale" | "dealer" | "custom" | "online"; minQty?: number; prices: Record<string, Paisa> };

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
  | "damaged" | "lost" | "found" | "expired" | "internal_use" | "correction" | "count" | "void" | "supplier_return";
export type RefType = "sale" | "return" | "grn" | "transfer_out" | "transfer_in" | "adjustment" | "count" | "opening" | "void" | "supplier_return" | "order";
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

export type Tender = "cash" | "bkash" | "nagad" | "rocket" | "upay" | "card" | "bangla_qr" | "khata" | "gift_card" | "loyalty" | "exchange"
  /** cash on delivery: collected by the courier, a receivable until the payout (phase E) */ | "cod";
/** How money moves outside a sale: supplier payments, expenses, khata collections, gift card sales. */
export type PayMethod = "cash" | "bank" | "bkash" | "nagad" | "rocket" | "card" | "cheque";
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
  serialIds?: string[]; batchAllocations?: { batchId: string; qty: number }[]; costSnapshot: Paisa;
  priceListId?: string | null; returnedQty?: number;
  categoryId?: string | null; brandId?: string | null;
};
export type SaleStatus = "completed" | "void" | "returned" | "partially_returned";
export type AppliedPromo = { id: string; name: string; amount: Paisa };
export type Sale = {
  id: string; invoiceNo: string; branchId: string; registerId: string; cashierId: string; customerId?: string | null;
  lines: SaleLine[]; subtotal: Paisa; discountTotal: Paisa; vatTotal: Paisa; sdTotal: Paisa; rounding: Paisa; total: Paisa;
  payments: SalePayment[]; status: SaleStatus; createdAt: ISODate; idempotencyKey: string;
  note?: string; voidReason?: string; voidedAt?: ISODate | null; exchangeOf?: string | null; approvedBy?: string | null;
  /** register session the money went into (phase D) */
  sessionId?: string | null; voidSessionId?: string | null;
  promotions?: AppliedPromo[]; couponCode?: string | null;
  loyalty?: { earned: number; redeemed: number };
  /** online order this invoice belongs to (phase E) */ orderId?: string | null;
  /** receipt template version it was issued under: reprints never pick up later template changes (phase G) */
  receiptVersion?: number;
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
};
export type HeldSale = { id: string; registerId: string; lines: CartLine[]; customerId?: string | null; cartDiscount: { kind: "fixed" | "pct"; value: number }; at: ISODate; note?: string };

export type Address = { id: string; label: string; line: string; area?: string; district?: string; phone?: string };
export type Customer = {
  id: string; nameEn: string; nameBn?: string; phone: string; email?: string; avatar?: string; priceListId?: string | null;
  /** cached Σ gave − Σ got over the khata ledger (positive = the customer owes the shop). verifyLedgers recomputes it. */
  due: Paisa;
  /** cached Σ loyalty transactions */
  loyaltyPoints: number;
  groupId?: string | null; creditLimit?: Paisa | null; optInSms: boolean;
  tag?: string; tags?: string[]; notes?: string; addresses?: Address[]; createdAt: ISODate;
};
export type CustomerGroup = { id: string; name: string; nameBn: string; priceListId?: string | null; discountPct?: number };
export type Supplier = {
  id: string; name: string; phone: string; contact?: string; bin?: string; address?: string;
  /** cached Σ opening + bill − payment − return over the supplier ledger (positive = we owe them) */
  payable: Paisa; createdAt: ISODate;
};

// ── phase D: ledgers ─────────────────────────────────────────────────────────────
export type KhataRef = "sale" | "return" | "void" | "collection" | "manual" | "payment_link" | "opening";
/** Append-only. A correction is a reversal entry of the opposite kind (`reverses`), never an edit. */
export type KhataEntry = {
  id: string; customerId: string; kind: "gave" | "got"; amount: Paisa; refType: KhataRef; refId?: string | null;
  method?: PayMethod | null; trxId?: string; branchId?: string | null; sessionId?: string | null;
  note?: string; photo?: string; at: ISODate; by: string;
  reverses?: string | null; reversedBy?: string | null; reason?: string;
};
export type SupplierEntryKind = "opening" | "bill" | "payment" | "return";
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
export type MessageStatus = "sent" | "held_dnd" | "blocked_opt_out" | "blocked_limit";
export type Message = {
  id: string; channel: "sms" | "whatsapp"; to: string; customerId?: string | null; kind: "reminder" | "receipt" | "statement" | "otp" | "order";
  body: string; segments: number; status: MessageStatus; at: ISODate; sendAt: ISODate; sentAt?: ISODate | null; by: string;
};
export type Reminder = { id: string; customerId: string; channel: "sms" | "whatsapp"; everyDays: number; nextAt: ISODate; active: boolean; createdAt: ISODate; by: string };
export type ShareLink = { token: string; kind: "statement"; customerId: string; createdAt: ISODate; expiresAt: ISODate; views: number; by: string; revokedAt?: ISODate | null };

// ── promotions, gift cards, loyalty ──────────────────────────────────────────────
export type PromoType = "percent_off" | "amount_off" | "bxgy" | "bundle_price" | "tiered";
export type Promotion = {
  id: string; name: string; nameBn?: string; type: PromoType;
  scope: { all?: boolean; productIds?: string[]; categoryIds?: string[]; brandIds?: string[] };
  /** percent_off: %. amount_off: paisa off each eligible unit (or off the order). bundle_price: paisa for `bundleQty` units. */
  value: number;
  /** amount_off only: "each" eligible unit (default) or once for the whole "order" */
  applyTo?: "each" | "order";
  minQty?: number; minAmount?: Paisa;
  /** bxgy: buy `buyQty`, get `getQty` at `getPercentOff` % off (100 = free); the cheapest eligible units are the "get" items */
  buyQty?: number; getQty?: number; getPercentOff?: number;
  bundleQty?: number;
  /** tiered: spend ≥ minAmount on eligible items → pct off them (highest tier reached wins) */
  tiers?: { minAmount: Paisa; pct: number }[];
  channels: ("pos" | "online")[]; customerGroupIds?: string[];
  startsAt: ISODate; endsAt?: ISODate | null; daysOfWeek?: number[]; hours?: [number, number] | null;
  priority: number; stackable: boolean; allowBelowMin?: boolean;
  couponCode?: string | null; usageLimit?: number | null; perCustomerLimit?: number | null;
  active: boolean; createdAt: ISODate; archivedAt?: ISODate | null;
};
export type PromoRedemption = { promotionId: string; saleId: string; customerId?: string | null; amount: Paisa; at: ISODate };

export type GiftCard = {
  id: string; code: string; kind: "gift" | "store_credit"; initial: Paisa;
  /** cached Σ txns */ balance: Paisa;
  customerId?: string | null; expiresAt?: ISODate | null; status: "active" | "void"; createdAt: ISODate; by: string;
};
export type GiftCardTxn = {
  id: string; cardId: string; kind: "issue" | "redeem" | "refund" | "topup" | "void"; amount: Paisa;
  saleId?: string | null; returnId?: string | null; method?: PayMethod | null; trxId?: string; branchId?: string | null; sessionId?: string | null;
  at: ISODate; by: string; note?: string;
};
export type LoyaltyConfig = { enabled: boolean; earnPer100: number; redeemValuePerPoint: Paisa; minRedeem: number; expiryMonths?: number | null; excludePromoItems: boolean };
export type LoyaltyTxn = { id: string; customerId: string; kind: "earn" | "redeem" | "reverse" | "refund" | "expire" | "adjust"; points: number; saleId?: string | null; returnId?: string | null; note?: string; at: ISODate; by: string };

// ── cash drawer and expenses ─────────────────────────────────────────────────────
/** note value in taka → count */
export type Denoms = Record<string, number>;
export type RegisterSession = {
  id: string; number: string; registerId: string; branchId: string; status: "open" | "closed";
  openedBy: string; openedAt: ISODate; float: Paisa; floatDenoms?: Denoms;
  closedBy?: string | null; closedAt?: ISODate | null; counted?: Paisa | null; countedDenoms?: Denoms; expected?: Paisa | null; variance?: Paisa | null;
  note?: string; heldDiscarded?: number;
};
export type CashMoveReason = "bank_deposit" | "petty_expense" | "owner_withdrawal" | "change_float" | "other";
export type CashMovement = { id: string; sessionId: string; kind: "cash_in" | "cash_out"; reason: CashMoveReason; amount: Paisa; note?: string; at: ISODate; by: string };
export type ExpenseCategory = { id: string; nameEn: string; nameBn: string; icon: string; archivedAt?: ISODate | null };
export type Expense = {
  id: string; number: string; branchId: string; categoryId: string; amount: Paisa; method: PayMethod;
  /** paid from the register drawer: lowers the session's expected cash */ fromDrawer: boolean; sessionId?: string | null;
  vendor?: string; note?: string; receipt?: string; at: ISODate; by: string; voidedAt?: ISODate | null; voidReason?: string;
};

// ── VAT ──────────────────────────────────────────────────────────────────────────
/** Mushak-6.8: the price of a sale went up after the invoice (amount includes VAT). */
export type DebitNote = { id: string; number: string; saleId: string; amount: Paisa; vat: Paisa; reason: string; at: ISODate; by: string };

export type ShopAudit = { id: string; at: ISODate; by: string; action: string; target: string; detail?: string; customerId?: string | null; supplierId?: string | null };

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
  scale: { prefix: string; itemDigits: number; valueDigits: number; mode: "weight" | "price"; decimals?: number };
  // phase D
  khata: { reminderTemplate: string; dndStart: number; dndEnd: number; statementDays: number; overdueDays: number };
  cash: { varianceReasonOver: Paisa };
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
export type NoticeKind = "low_stock" | "online_order" | "large_discount" | "void" | "khata_due" | "session_variance" | "plan_usage" | "leave_request";
export type NoticeChannel = "in_app" | "sms" | "email" | "push";
export type NoticePrefs = { largeDiscountPct: number; rules: Record<NoticeKind, { to: ("owner" | "manager")[]; channels: NoticeChannel[] }> };
export type Notice = {
  id: string; kind: NoticeKind; title: string; titleBn: string; body: string; bodyBn: string;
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
export type SmsCredit = { id: string; delta: number; reason: "purchase" | "monthly" | "send" | "adjust"; note?: string; at: ISODate; by: string };
export type LanguageSettings = {
  uiLang: "en" | "bn"; uiDigits: "en" | "bn"; receiptDigits: "en" | "bn";
  dateFormat: "d_mon_y" | "dmy" | "ymd"; bnCalendar: boolean; rounding: "none" | "1" | "5";
};

export type Permission = string;
export type Role = { id: string; name: string; nameBn: string; system: boolean; permissions: Permission[]; discountLimitPct: number };
export type MemberStatus = "invited" | "active" | "deactivated";
export type Member = {
  id: string; name: string; phone: string; email?: string; roleId: string;
  /** branches this member may work in; empty = every branch */
  branchIds: string[];
  status: MemberStatus;
  /** demo only: phase H stores an Argon2id hash on the server */
  pin: string;
  owner?: boolean;
  lastActiveAt?: ISODate | null; createdAt: ISODate; invitedBy?: string;
};

export type ShopDb = {
  schema: 6;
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
  // ── phase D ──
  khata: KhataEntry[];
  customerGroups: CustomerGroup[];
  supplierEntries: SupplierEntry[];
  supplierReturns: SupplierReturn[];
  messages: Message[];
  reminders: Reminder[];
  shareLinks: ShareLink[];
  promotions: Promotion[];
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
/** "YYYY-MM-DD" in Dhaka time */
export type DayKey = string;
export type LeaveType = { id: string; name: string; nameBn: string; daysPerYear: number; paid: boolean };
export type HrSettings = {
  /** 0 = Sunday … 6 = Saturday; Bangladesh shops usually close on Friday */
  weeklyOff: number[];
  /** "HH:MM", Dhaka time */
  shiftStart: string; shiftEnd: string;
  /** minutes after the shift start before a clock-in counts as late */
  graceMin: number;
  /** meal allowance per day worked (paisa); 0 = none */
  mealPerDay: Paisa;
  overtime: { enabled: boolean; multiplier: number };
  /** cut a day's pay for each absent day and unpaid leave day */
  deductAbsence: boolean;
  /** every N late days cost one day's pay; 0 = never */
  lateDaysPerDeduction: number;
  holidays: { date: DayKey; name: string }[];
  leaveTypes: LeaveType[];
};
export type Allowance = { id: string; name: string; amount: Paisa; per: "month" | "day_worked" };
export type PayProfile = {
  memberId: string; designation?: string; joinDate?: DayKey;
  /** monthly base salary (paisa) */
  baseSalary: Paisa;
  allowances: Allowance[];
  mealEligible: boolean;
  payMethod: "cash" | "bkash" | "nagad" | "bank";
  payAccount?: string;
};
export type AttendanceStatus = "present" | "late" | "half_day" | "absent" | "leave";
export type Attendance = {
  id: string; memberId: string; date: DayKey; in?: ISODate | null; out?: ISODate | null; status: AttendanceStatus;
  note?: string; by: string; editedBy?: string;
};
export type LeaveRequest = {
  id: string; memberId: string; typeId: string; from: DayKey; to: DayKey; days: number; reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled"; at: ISODate; by: string; decidedBy?: string; decidedAt?: ISODate; decisionNote?: string;
};
export type SalaryAdvance = { id: string; memberId: string; amount: Paisa; perMonth: Paisa; recovered: Paisa; note?: string; at: ISODate; by: string; expenseId?: string | null };
export type PayItem = { label: string; amount: Paisa };
export type PayLine = {
  memberId: string; name: string; designation?: string; base: Paisa;
  workDays: number; present: number; late: number; halfDays: number; absent: number; paidLeave: number; unpaidLeave: number; overtimeHours: number;
  earnings: PayItem[]; deductions: PayItem[];
  /** manual bonus (+) or deduction (−) set on the draft */
  adjustment: Paisa; adjustmentNote?: string;
  gross: Paisa; net: Paisa;
  advanceRecovery: { advanceId: string; amount: Paisa }[];
  expenseId?: string | null;
};
export type PayrollRun = {
  id: string; number: string; month: string; status: "draft" | "final" | "paid"; lines: PayLine[];
  createdAt: ISODate; by: string; finalizedAt?: ISODate; paidAt?: ISODate; paidBy?: string; method?: PayProfile["payMethod"];
};
export type HrState = {
  settings: HrSettings; profiles: PayProfile[]; attendance: Attendance[]; leaves: LeaveRequest[]; advances: SalaryAdvance[]; payroll: PayrollRun[];
};

// ── phase E: online orders and delivery ─────────────────────────────────────────
export type OrderSource = "storefront" | "facebook" | "instagram" | "whatsapp" | "phone" | "walk_in_delivery" | "other";
export type OrderStatus = "pending_payment" | "new" | "confirmed" | "packed" | "shipped" | "delivered" | "returned" | "cancelled" | "on_hold";
export type ShipTo = { name: string; phone: string; division: string; district: string; upazila: string; area?: string; line: string };
export type OrderLine = {
  productId: string; nameSnapshot: string; qty: number; unitPrice: Paisa; total: Paisa;
  /** picked at the pack step */ serialIds?: string[];
  /** average cost when the goods left (ship) */ costSnapshot?: Paisa;
  /** FEFO batches taken at ship */ batchAllocations?: { batchId: string; qty: number }[];
  /** RTO inspection result */ returnedGood?: number; returnedDamaged?: number;
};
export type AdvanceMethod = "bkash" | "nagad" | "rocket" | "card" | "cash";
export type OrderPayment = { mode: "cod" | "advance_cod" | "prepaid"; advance: Paisa; codAmount: Paisa; method?: AdvanceMethod | null; trxId?: string };
export type RiskLevel = "new" | "trusted" | "watch" | "high";
export type RiskSnapshot = {
  level: RiskLevel; delivered: number; returned: number; cancelled: number; successPct: number | null;
  source: "shop" | "network" | "both" | "none"; blocked: boolean; recentReturn: boolean; at: ISODate;
};
export type CourierKey = "steadfast" | "pathao" | "redx" | "ecourier" | "paperfly" | "manual";
export type ShipmentStatus = "booked" | "picked_up" | "in_transit" | "out_for_delivery" | "failed_attempt" | "delivered" | "returning" | "returned" | "cancelled";
export type TrackingEvent = { status: ShipmentStatus; note?: string; at: ISODate };
export type Shipment = {
  courier: CourierKey; consignmentId: string; trackingCode: string; areaRef: string; weightKg: number; weightPhoto?: string;
  charge: Paisa; codFee: Paisa; codAmount: Paisa; status: ShipmentStatus; events: TrackingEvent[];
  /** what the courier says it collected (set on delivery, checked against the payout) */ collected?: Paisa | null;
  payoutId?: string | null; bookedAt: ISODate; idempotencyKey: string; rtoReceivedAt?: ISODate | null;
};
export type OrderEvent = { from: OrderStatus | null; to: OrderStatus; at: ISODate; by: string; note?: string };
export type Order = {
  id: string; orderNo: string; source: OrderSource; customerId: string | null; shipTo: ShipTo;
  items: OrderLine[]; subtotal: Paisa; discount: Paisa; deliveryCharge: Paisa; total: Paisa; weightKg: number;
  payment: OrderPayment; status: OrderStatus; /** where it goes back to when the hold is released */ holdFrom?: OrderStatus | null;
  risk?: RiskSnapshot | null; branchId: string; shipment?: Shipment | null; saleId?: string | null;
  notes?: string; comments: { text: string; at: ISODate; by: string }[]; tags: string[]; events: OrderEvent[];
  cancelReason?: string; idempotencyKey: string; createdAt: ISODate; updatedAt: ISODate;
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
  orderId?: string | null; expected?: Paisa | null; status: "matched" | "mismatch" | "unknown";
};
export type CourierPayout = {
  id: string; number: string; courier: CourierKey; ref: string; amount: Paisa; receivedAt: ISODate; lines: PayoutLine[];
  /** amount received − what the matched lines say is due (0 = clean) */ difference: Paisa; expenseId?: string | null; by: string;
};
export type DisputeStatus = "open" | "sent" | "resolved" | "rejected";
export type Dispute = {
  id: string; number: string; orderId: string; courier: CourierKey; kind: "weight" | "charge" | "cod";
  claimed: Paisa; charged: Paisa; note: string; evidence?: string; status: DisputeStatus; credit?: Paisa | null;
  at: ISODate; by: string; resolvedAt?: ISODate | null;
};
export type BlockEntry = { phone: string; reason: string; at: ISODate; by: string };

// ── phase F: storefront ─────────────────────────────────────────────────────────
/** a theme from the catalogue in data/shop/themes.ts (Super Admin decides which plans get it) */
export type ThemeKey = string;
/** How a theme draws things: font, card, button and header style. */
export type ThemeLook = { font: "sans" | "serif" | "rounded"; card: "border" | "shadow" | "flat"; button: "solid" | "pill" | "outline"; header: "classic" | "centered" | "dark" };
export type SectionType =
  | "announcement" | "hero" | "categories" | "products" | "flash_sale" | "brands" | "image_text" | "testimonials" | "trust" | "whatsapp" | "newsletter";
export type SectionInstance = { id: string; type: SectionType; hidden?: boolean; settings: Record<string, unknown> };
export type ThemeTokens = { primary: string; accent: string; bg: string; text: string; radius: number; fontScale: number };
export type MenuItem = { id: string; label: string; labelBn?: string; href: string };
export type ThemeDoc = {
  themeKey: ThemeKey; tokens: ThemeTokens; home: SectionInstance[];
  /** missing on stores made before themes had a look: the theme's default is used */ look?: ThemeLook;
  /** the template the home sections started from, and the palette the colours came from (null = custom colours) */
  templateKey?: string; paletteKey?: string | null;
  header: { logoSize: number; search: boolean; sticky: boolean };
  footer: { about: string; address: string; showPayments: boolean; copyright: string };
};
export type ThemeVersion = { id: string; doc: ThemeDoc; at: ISODate; by: string; note?: string };
export type StorePage = { id: string; slug: string; title: string; titleBn?: string; body: string; published: boolean; updatedAt: ISODate };
export type PolicyKind = "privacy" | "returns" | "shipping" | "terms";
export type StoreSettings = {
  logoText: string; tagline: string;
  checkout: {
    cod: boolean; /** COD orders pay the delivery charge first */ advanceDeliveryCharge: "off" | "always" | "risk_based"; online: boolean;
    otpRequired: "never" | "cod_only" | "always"; minOrder: Paisa | null; guestCheckout: boolean;
  };
  accounts: boolean; whatsapp: string; messengerUrl: string; phone: string;
  social: { facebook: string; instagram: string; youtube: string };
  seo: { title: string; description: string; ogImage: string }; pixelId: string; ga4Id: string;
  closed: { on: boolean; message: string };
  policies: Record<PolicyKind, string>;
};
export type DomainStatus = "pending_dns" | "verifying" | "ssl" | "live" | "failed";
export type StoreDomain = { hostname: string; status: DomainStatus; token: string; addedAt: ISODate; checkedAt?: ISODate | null; checks: number };
export type StoreCustomer = { phone: string; customerId: string | null; wishlist: string[]; addresses: ShipTo[]; createdAt: ISODate; lastLogin: ISODate };
export type StoreState = {
  status: "draft" | "live"; settings: StoreSettings; draft: ThemeDoc; published: ThemeDoc | null; versions: ThemeVersion[];
  pages: StorePage[]; menus: { header: MenuItem[]; footer: MenuItem[] }; domain: StoreDomain | null;
  customers: StoreCustomer[]; visits: Record<string, number>; draftSavedAt?: ISODate | null;
};
