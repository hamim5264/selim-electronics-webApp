import { z } from "zod";
import { DEFAULT_VARIANCE_REASON_OVER } from "@devengine/core/cash";
import { DEFAULT_KHATA, DEFAULT_SMS_TEMPLATES } from "@devengine/core/khata";
import { DEFAULT_KISTI } from "@devengine/core/kisti";
import { VAT_RATES } from "@devengine/core/vat";
import { DEFAULT_LOYALTY } from "@devengine/core/rewards";
import { DEFAULT_RETURN_WINDOW_DAYS, TENDERS } from "@devengine/core/sales";
import { DEFAULT_HR_SETTINGS } from "@devengine/core/hr";
import { DEFAULT_NOTICE_PREFS, NOTICE_KINDS, type NoticeKind } from "@devengine/core/notices";
import { DEFAULT_MENU, MENU_PART_KEYS } from "@devengine/core/menu";
import { Id, Paisa } from "./common.ts";
import { HrSettingsInput } from "./hr.ts";

/**
 * Shop settings the till, the receipt and the tax invoice need (H3). Each section is saved on its own with the
 * version it was loaded at (If-Match), so two people can't overwrite each other. The rest of Settings comes with H7.
 */
const text = (max: number) => z.string().trim().max(max);
const Wallet = z.object({ number: z.string().trim().regex(/^(01[3-9]\d{8})?$/, "01XXXXXXXXX"), type: z.enum(["personal", "merchant"]) });
const Time = z.string().regex(/^\d{2}:\d{2}$/);
/** A small picture kept with the settings so receipts print without a connection. */
const Picture = z.string().max(450_000).regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,/, "PNG, JPG or WebP under 300 KB").optional();

export { VAT_RATES };
export const VatStatus = z.enum(["none", "turnover", "vat"]);

export const BusinessSettings = z.object({
  nameEn: text(160).min(1), nameBn: text(160), logo: Picture, /** the small picture in the browser tab of the shop's website */ favicon: Picture, phone: text(30),
  address: z.object({ division: text(60), district: text(60), upazila: text(80), area: text(300) }),
  business: z.object({
    legalName: text(200), tradeLicence: text(80), ownerName: text(160), email: z.union([z.literal(""), z.email().max(200)]),
    hours: z.array(z.object({ day: z.number().int().min(0).max(6), open: Time, close: Time, closed: z.boolean() })).max(7),
  }),
});
const Vat = z.object({ status: VatStatus, bin: text(20).optional(), pricesIncludeVat: z.boolean(), defaultRate: z.number().refine((r) => VAT_RATES.includes(r), "Choose a VAT rate from the list") });
const TaxExtra = z.object({ circle: text(120), division: text(120), sdRate: z.number().min(0).max(500), efdMode: z.enum(["none", "manual", "device"]) });
export const TaxSettingsInput = z.object({
  vat: Vat, tax: TaxExtra, buyerInfoThreshold: Paisa.min(0),
  /** needed when the VAT status changes: reports split at this date */ effectiveFrom: z.iso.datetime().optional(),
}).refine((t) => t.vat.status !== "vat" || /^\d{13}$/.test(t.vat.bin ?? ""), { path: ["vat", "bin"], message: "A VAT-registered shop needs its 13-digit BIN" });
export type TaxSettingsInput = z.infer<typeof TaxSettingsInput>;

const Tender = z.enum(TENDERS);
export const PaymentSettings = z.object({
  payments: z.object({
    cash: z.boolean(), bkash: z.boolean(), nagad: z.boolean(), rocket: z.boolean(), upay: z.boolean(), card: z.boolean(), bangla_qr: z.boolean(), walletNumber: text(20), qrImage: Picture,
  }).refine((p) => p.cash || p.bkash || p.nagad || p.rocket || p.upay || p.card || p.bangla_qr, "Keep at least one payment method on"),
  pay: z.object({
    order: z.array(Tender).max(20), wallets: z.object({ bkash: Wallet, nagad: Wallet, rocket: Wallet, upay: Wallet }), cardBank: text(120), requireTrx: z.partialRecord(Tender, z.boolean()),
  }),
  mdr: z.partialRecord(Tender, z.number().min(0).max(10)),
});

const Receipt = z.object({ width: z.union([z.literal(58), z.literal(80)]), lang: z.enum(["en", "bn", "both"]), footer: text(300), showVatBreakdown: z.boolean() });
const ReceiptExtra = z.object({
  paper: z.union([z.literal(58), z.literal(80), z.literal("a4")]), showLogo: z.boolean(), header: text(200), headerBn: text(200), footerBn: text(300),
  showBin: z.boolean(), mushak63: z.boolean(), qr: z.boolean(), digits: z.enum(["en", "bn"]), returnPolicy: text(300), version: z.number().int().min(1),
});
export const ReceiptSettingsInput = z.object({ receipt: Receipt, receiptX: ReceiptExtra.omit({ version: true }) });
export type ReceiptSettingsInput = z.infer<typeof ReceiptSettingsInput>;

export const LanguageSettingsInput = z.object({
  language: z.object({
    uiLang: z.enum(["en", "bn"]), uiDigits: z.enum(["en", "bn"]), receiptDigits: z.enum(["en", "bn"]), dateFormat: z.enum(["d_mon_y", "dmy", "ymd"]), bnCalendar: z.boolean(),
    /** the total is rounded to this many taka */ rounding: z.enum(["none", "1", "5"]),
  }),
});
export const SellingSettings = z.object({
  allowNegativeStock: z.boolean(), returnWindowDays: z.number().int().min(0).max(365),
  /** a bigger difference at closing needs a reason */ cash: z.object({ varianceReasonOver: Paisa.min(0) }),
  /** days a held sale waits before it is let go */ heldDays: z.number().int().min(1).max(90).optional(),
});

const Hour = z.number().int().min(0).max(23);
/** Reminders and statements (H4). */
export const KhataSettings = z.object({ khata: z.object({
  reminderTemplate: z.string().trim().min(10, "The reminder message is too short").max(500).refine((t) => t.includes("{amount}"), "Keep {amount} in the message"), dndStart: Hour, dndEnd: Hour,
  statementDays: z.number().int().min(1).max(90), overdueDays: z.number().int().min(1).max(365),
}) });
const KistiText = z.string().trim().min(10, "The reminder message is too short").max(500).refine((t) => t.includes("{amount}"), "Keep {amount} in the message");
/** Instalments: when the customer is reminded, and whether a charge for paying later may be added. */
export const KistiSettings = z.object({ kisti: z.object({
  remind: z.boolean(), beforeDays: z.number().int().min(0).max(14), lateEvery: z.number().int().min(0).max(60), charge: z.boolean(), template: KistiText, templateLate: KistiText,
}) });
export const LoyaltySettings = z.object({ loyalty: z.object({
  enabled: z.boolean(), earnPer100: z.number().min(0).max(100), redeemValuePerPoint: Paisa.min(1), minRedeem: z.number().int().min(0).max(1_000_000), expiryMonths: z.number().int().min(1).max(60).nullish(), excludePromoItems: z.boolean(),
}) });

/** Online orders (H5). The shop's usual courier is kept with the courier itself. */
export const OrderSettings = z.object({ orders: z.object({
  /** where orders are packed; null = the first branch */ branchId: Id.nullable(), /** a customer with a bad record waits for a look */ autoHoldHigh: z.boolean(), /** COD above this asks for an advance */ advanceAbove: Paisa.min(0).nullable(),
  /** 0 = never */ autoCancelDays: z.number().int().min(0).max(60), /** count outcomes with other shops, and see theirs */ networkSharing: z.boolean(),
}) });

// ── messages and hardware (H7) ──
const NoticeRule = z.object({ to: z.array(z.enum(["owner", "manager"])).max(2), channels: z.array(z.enum(["in_app", "sms", "email", "push"])).max(4) });
export const NotificationSettings = z.object({ notify: z.object({ largeDiscountPct: z.number().int().min(1).max(100), rules: z.object(Object.fromEntries(NOTICE_KINDS.map((k) => [k, NoticeRule])) as Record<NoticeKind, typeof NoticeRule>) }) });
/** Texts the shop's people pick from. The sender name is DevEngine's until masking is approved. */
export const SmsSettings = z.object({ sms: z.object({
  templates: z.array(z.object({ id: z.string().min(1).max(60), name: z.string().trim().min(1).max(60), en: text(600), bn: text(600) }).refine((t) => t.en || t.bn, "Write the message")).max(40),
}) });
export const PrinterSettings = z.object({ printers: z.array(z.object({
  id: z.string().min(1).max(60), name: text(60).min(1), registerId: Id.nullable(), connection: z.enum(["dialog", "usb", "serial", "bluetooth", "agent"]), paper: z.union([z.literal(58), z.literal(80)]), bangla: z.enum(["raster", "text"]),
  autoCut: z.boolean(), drawerKick: z.boolean(), copies: z.number().int().min(1).max(5),
})).max(50) });
export const LabelSettings = z.object({ labels: z.object({
  size: z.enum(["38x25", "50x25", "50x30", "a4_65"]), barcode: z.enum(["code128", "ean13"]), language: z.enum(["tspl", "zpl", "browser"]),
  fields: z.object({ name: z.boolean(), price: z.boolean(), sku: z.boolean(), barcode: z.boolean(), shop: z.boolean(), mrp: z.boolean() }),
}) });
export const BarcodeSettings = z.object({
  barcode: z.object({ internalPrefix: z.string().regex(/^\d{1,3}$/), nextNumber: z.number().int().min(1).max(999_999_999) }),
  scale: z.object({ prefix: z.string().regex(/^2\d?$/), itemDigits: z.number().int().min(3).max(6), valueDigits: z.number().int().min(4).max(6), mode: z.enum(["weight", "price"]), decimals: z.number().int().min(0).max(3).optional() }),
});

/** Which parts of the admin are in the menu. It changes what is shown, never what is stored or allowed. */
export const MenuSettings = z.object({ menu: z.object({ simple: z.boolean(), hidden: z.array(z.string().refine((k) => MENU_PART_KEYS.includes(k), "Unknown part")).max(60).transform((x) => [...new Set(x)]) }) });

export const SETTINGS_INPUT = { business: BusinessSettings, tax: TaxSettingsInput, payments: PaymentSettings, receipts: ReceiptSettingsInput, language: LanguageSettingsInput, selling: SellingSettings, khata: KhataSettings, kisti: KistiSettings, loyalty: LoyaltySettings, orders: OrderSettings,
  notifications: NotificationSettings, sms: SmsSettings, printers: PrinterSettings, labels: LabelSettings, barcode: BarcodeSettings, hr: HrSettingsInput, menu: MenuSettings } as const;
export type SettingsSection = keyof typeof SETTINGS_INPUT;
export const SETTINGS_SECTIONS = Object.keys(SETTINGS_INPUT) as SettingsSection[];

/** What each section is stored and sent as: a piece of the web app's ShopSettings. */
export type ShopSettingsValues = {
  business: z.infer<typeof BusinessSettings>;
  tax: { vat: z.infer<typeof Vat>; tax: z.infer<typeof TaxExtra> & { history: { status: z.infer<typeof VatStatus>; from: string; at: string; by: string }[] }; buyerInfoThreshold: number };
  payments: z.infer<typeof PaymentSettings>;
  receipts: {
    receipt: z.infer<typeof Receipt>; receiptX: z.infer<typeof ReceiptExtra>;
    receiptVersions: { version: number; at: string; by: string; receipt: z.infer<typeof Receipt>; extra: z.infer<typeof ReceiptExtra> }[];
  };
  language: z.infer<typeof LanguageSettingsInput>;
  selling: z.infer<typeof SellingSettings>;
  khata: z.infer<typeof KhataSettings>;
  kisti: z.infer<typeof KistiSettings>;
  loyalty: z.infer<typeof LoyaltySettings>;
  orders: z.infer<typeof OrderSettings>;
  notifications: z.infer<typeof NotificationSettings>;
  sms: z.infer<typeof SmsSettings>;
  printers: z.infer<typeof PrinterSettings>;
  labels: z.infer<typeof LabelSettings>;
  barcode: z.infer<typeof BarcodeSettings>;
  hr: z.infer<typeof HrSettingsInput>;
  menu: z.infer<typeof MenuSettings>;
};
export type ShopSettingsView = { [K in SettingsSection]: { version: number; value: ShopSettingsValues[K] } };

const DEFAULT_SCALE = { prefix: "2", itemDigits: 5, valueDigits: 5, mode: "weight" as const };
/** What a shop works with until it saves a section. Version 0 = never saved. */
export function defaultSettings(t: { nameEn: string; nameBn?: string | null; ownerName?: string | null; ownerPhone?: string | null; district?: string | null; createdAt: string }): ShopSettingsValues {
  const receipt = { width: 80 as const, lang: "both" as const, footer: "Thank you! Goods sold are exchangeable within 7 days with the receipt.", showVatBreakdown: false };
  const receiptX = {
    paper: 80 as const, showLogo: true, header: "", headerBn: "", footerBn: "ধন্যবাদ, আবার আসবেন", showBin: true, mushak63: false, qr: false, digits: "en" as const,
    returnPolicy: "Returns within 7 days with this receipt.", version: 1,
  };
  const wallet = { number: "", type: "personal" as const };
  return {
    business: {
      nameEn: t.nameEn, nameBn: t.nameBn ?? "", phone: t.ownerPhone ?? "", address: { division: "", district: t.district ?? "", upazila: "", area: "" },
      business: { legalName: t.nameEn, tradeLicence: "", ownerName: t.ownerName ?? "", email: "", hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: "10:00", close: "21:00", closed: day === 5 })) },
    },
    tax: {
      vat: { status: "none", pricesIncludeVat: true, defaultRate: 0 }, tax: { circle: "", division: "", sdRate: 0, efdMode: "none", history: [{ status: "none", from: t.createdAt, at: t.createdAt, by: t.ownerName ?? "" }] },
      buyerInfoThreshold: 2_500_000,
    },
    payments: {
      payments: { cash: true, bkash: true, nagad: true, rocket: false, upay: false, card: true, bangla_qr: false, walletNumber: "" },
      pay: { order: ["cash", "bkash", "nagad", "card", "rocket", "upay", "bangla_qr"], wallets: { bkash: wallet, nagad: wallet, rocket: wallet, upay: wallet }, cardBank: "", requireTrx: { bkash: true, nagad: true, rocket: true, upay: true } },
      mdr: {},
    },
    receipts: { receipt, receiptX, receiptVersions: [{ version: 1, at: t.createdAt, by: t.ownerName ?? "", receipt, extra: receiptX }] },
    language: { language: { uiLang: "en", uiDigits: "en", receiptDigits: "en", dateFormat: "d_mon_y", bnCalendar: false, rounding: "1" } },
    selling: { allowNegativeStock: false, returnWindowDays: DEFAULT_RETURN_WINDOW_DAYS, cash: { varianceReasonOver: DEFAULT_VARIANCE_REASON_OVER } },
    khata: { khata: DEFAULT_KHATA }, kisti: { kisti: DEFAULT_KISTI }, loyalty: { loyalty: DEFAULT_LOYALTY },
    orders: { orders: { branchId: null, autoHoldHigh: false, advanceAbove: 500_000, autoCancelDays: 7, networkSharing: true } },
    notifications: { notify: DEFAULT_NOTICE_PREFS }, sms: { sms: { templates: DEFAULT_SMS_TEMPLATES } },
    printers: { printers: [{ id: "prn_1", name: "Counter printer", registerId: null, connection: "dialog", paper: 80, bangla: "raster", autoCut: true, drawerKick: true, copies: 1 }] },
    labels: { labels: { size: "38x25", barcode: "code128", language: "browser", fields: { name: true, price: true, sku: false, barcode: true, shop: true, mrp: false } } },
    barcode: { barcode: { internalPrefix: "29", nextNumber: 1 }, scale: DEFAULT_SCALE }, hr: { hr: DEFAULT_HR_SETTINGS }, menu: { menu: DEFAULT_MENU },
  };
}
/** Rounding step in taka; 0 = the exact total. */
export const roundingStep = (l: ShopSettingsValues["language"]): 0 | 1 | 5 => (l.language.rounding === "none" ? 0 : l.language.rounding === "5" ? 5 : 1);
