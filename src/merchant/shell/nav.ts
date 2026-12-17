// Merchant navigation (docs/phase-A-foundation.md §3.1). `id` is the URL segment: /:shop/admin/:id
import type { FeatureKey } from "../../entitlements/catalogue";
import type { MessageKey } from "../../i18n";

export type NavItem = { id: string; label: MessageKey; icon: string; feature?: FeatureKey };
export type NavGroup = { key: string; label: MessageKey; items: NavItem[] };

export const MERCHANT_NAV: NavGroup[] = [
  {
    key: "main",
    label: "navg.main",
    items: [
      { id: "dashboard", label: "nav.dashboard", icon: "dashboard" },
      { id: "pos", label: "nav.pos", icon: "pos", feature: "pos.core" },
      { id: "sales", label: "nav.sales", icon: "receipt", feature: "pos.core" },
      { id: "quotations", label: "nav.quotations", icon: "copy", feature: "sales.quotations" },
      { id: "kisti", label: "nav.kisti", icon: "calendar", feature: "sales.installments" },
      { id: "service", label: "nav.service", icon: "shield", feature: "service.repairs" },
    ],
  },
  {
    key: "catalogue",
    label: "navg.catalogue",
    items: [
      { id: "products", label: "nav.products", icon: "products" },
      { id: "categories", label: "nav.categories", icon: "tag" },
      { id: "labels", label: "nav.labels", icon: "barcode", feature: "catalog.labels" },
      { id: "inventory", label: "nav.inventory", icon: "inventory" },
      { id: "transfers", label: "nav.transfers", icon: "layers", feature: "inventory.transfers" },
      { id: "purchases", label: "nav.purchases", icon: "purchases", feature: "purchases.orders" },
      { id: "used-goods", label: "nav.used-goods", icon: "phone", feature: "purchases.used_goods" },
    ],
  },
  {
    key: "people",
    label: "navg.people",
    items: [
      { id: "customers", label: "nav.customers", icon: "customers" },
      { id: "khata", label: "nav.khata", icon: "book", feature: "khata.core" },
      { id: "suppliers", label: "nav.suppliers", icon: "suppliers" },
      { id: "supplier-payables", label: "nav.supplier-payables", icon: "wallet", feature: "suppliers.payables" },
      { id: "staff", label: "nav.employees", icon: "employees" },
    ],
  },
  {
    key: "online",
    label: "navg.online",
    items: [
      { id: "orders", label: "nav.orders", icon: "orders", feature: "orders.inbox" },
      { id: "unfinished", label: "nav.unfinished", icon: "shoppingCart", feature: "orders.incomplete" },
      { id: "delivery", label: "nav.delivery", icon: "truck", feature: "delivery.manual" },
      { id: "online-store", label: "nav.online-store", icon: "store", feature: "storefront.basic" },
    ],
  },
  {
    key: "growth",
    label: "navg.growth",
    items: [
      { id: "promotions", label: "nav.promotions", icon: "sparkle", feature: "promo.discount_rules" },
      { id: "campaigns", label: "nav.campaigns", icon: "send", feature: "promo.sms_campaigns" },
      { id: "gift-cards", label: "nav.gift-cards", icon: "gift", feature: "promo.gift_cards" },
      { id: "loyalty", label: "nav.loyalty", icon: "star", feature: "promo.loyalty" },
    ],
  },
  {
    key: "money",
    label: "navg.money",
    items: [
      { id: "cash", label: "nav.cash", icon: "banknote", feature: "pos.register_sessions" },
      { id: "accounts", label: "nav.accounts", icon: "bank", feature: "money.accounts" },
      { id: "expenses", label: "nav.expenses", icon: "expenses", feature: "expenses.core" },
      { id: "finance", label: "nav.finance", icon: "finance", feature: "reports.advanced" },
      { id: "reports", label: "nav.reports", icon: "reports", feature: "reports.basic" },
    ],
  },
  {
    key: "setup",
    label: "navg.setup",
    items: [
      { id: "billing", label: "nav.subscription", icon: "zap" },
      { id: "activity", label: "nav.activity", icon: "activity", feature: "staff.activity_log" },
      { id: "notifications", label: "nav.notifications", icon: "bell" },
      { id: "settings", label: "nav.settings", icon: "settings" },
      { id: "help", label: "nav.help", icon: "help" },
    ],
  },
];

/** Phone bottom tabs. "more" opens the full module sheet. */
export const BOTTOM_TABS: { id: string; label: MessageKey; icon: string }[] = [
  { id: "dashboard", label: "nav.dashboard", icon: "dashboard" },
  { id: "pos", label: "nav.pos", icon: "pos" },
  { id: "orders", label: "nav.orders", icon: "orders" },
  { id: "khata", label: "nav.khata", icon: "book" },
  { id: "more", label: "nav.more", icon: "grid" },
];

export const ALL_NAV_ITEMS = MERCHANT_NAV.flatMap(g => g.items);
/** Old URLs that now live elsewhere (bookmarks, notifications). */
export const NAV_ALIASES: Record<string, string> = { "customer-dues": "khata", registers: "cash", employees: "staff", subscription: "billing", branches: "settings" };
export const navItem = (id: string) => ALL_NAV_ITEMS.find(i => i.id === (NAV_ALIASES[id] ?? id));
