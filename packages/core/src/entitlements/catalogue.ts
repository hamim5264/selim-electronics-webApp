// Single source of truth for every sellable capability and numeric limit.
// Mirrors the `features` table in phase H (docs/phase-A-foundation.md §7).
// Keys are stable identifiers: never rename a key, add a new one and migrate.

export type FeatureGroup =
  | "selling"
  | "catalogue"
  | "inventory"
  | "vertical"
  | "purchases"
  | "customers"
  | "growth"
  | "online"
  | "delivery"
  | "money"
  | "team"
  | "platform";

export const FEATURE_GROUPS: { key: FeatureGroup; label: string; labelBn: string }[] = [
  { key: "selling", label: "Selling", labelBn: "বিক্রয়" },
  { key: "catalogue", label: "Catalogue", labelBn: "পণ্য তালিকা" },
  { key: "inventory", label: "Inventory", labelBn: "স্টক" },
  { key: "vertical", label: "Vertical packs", labelBn: "ব্যবসার ধরন প্যাক" },
  { key: "purchases", label: "Purchases & suppliers", labelBn: "ক্রয় ও সরবরাহকারী" },
  { key: "customers", label: "Customers & khata", labelBn: "গ্রাহক ও খাতা" },
  { key: "growth", label: "Promotions & loyalty", labelBn: "অফার ও লয়্যালটি" },
  { key: "online", label: "Online store & orders", labelBn: "অনলাইন স্টোর ও অর্ডার" },
  { key: "delivery", label: "Delivery", labelBn: "ডেলিভারি" },
  { key: "money", label: "Money & reports", labelBn: "হিসাব ও রিপোর্ট" },
  { key: "team", label: "Team & branches", labelBn: "টিম ও শাখা" },
  { key: "platform", label: "Platform", labelBn: "প্ল্যাটফর্ম" },
];

type FeatureMeta = { group: FeatureGroup; label: string; description: string };

export const FEATURES = {
  "pos.core": { group: "selling", label: "POS checkout", description: "Sell at the counter with barcode scanning and receipts." },
  "pos.split_tender": { group: "selling", label: "Split payment", description: "Take one sale across cash, bKash, card and more." },
  "pos.hold_resume": { group: "selling", label: "Hold & resume sales", description: "Park a sale and continue it later." },
  "pos.returns": { group: "selling", label: "Returns & exchanges", description: "Refund or exchange with a linked credit note." },
  "pos.manager_pin": { group: "selling", label: "Manager PIN approvals", description: "Approve big discounts and voids with a PIN." },
  "pos.register_sessions": { group: "selling", label: "Register sessions & Z-report", description: "Open and close the cash drawer with counted cash." },
  "pos.offline": { group: "selling", label: "Offline selling", description: "Keep selling when the internet drops." },
  "pos.scale_barcode": { group: "selling", label: "Weighing-scale barcodes", description: "Read price or weight from scale labels." },
  "pos.customer_display": { group: "selling", label: "Customer display", description: "Show the cart on a second screen." },
  "sales.quotations": { group: "selling", label: "Quotations & challans", description: "Send a price offer, turn it into a sale and print a challan." },

  "catalog.variants": { group: "catalogue", label: "Variants", description: "Size and colour combinations with their own stock." },
  "catalog.units": { group: "catalogue", label: "Units & conversions", description: "Buy by carton and sell by piece, each with its own price." },
  "catalog.price_lists": { group: "catalogue", label: "Price lists", description: "Retail, wholesale and dealer prices." },
  "catalog.bundles": { group: "catalogue", label: "Bundles", description: "Sell several products as one item." },
  "catalog.bulk_import": { group: "catalogue", label: "Bulk import", description: "Bring in products, customers, dues and suppliers from Excel or CSV." },
  "catalog.labels": { group: "catalogue", label: "Barcode labels", description: "Design and print price labels." },
  "catalog.gallery": { group: "catalogue", label: "Product gallery", description: "Several photos for each product." },

  "inventory.multi_branch": { group: "inventory", label: "Stock per branch", description: "Track stock separately in each branch." },
  "inventory.transfers": { group: "inventory", label: "Stock transfers", description: "Move stock between branches." },
  "inventory.counts": { group: "inventory", label: "Stock counts", description: "Count stock and post the differences." },
  "inventory.adjust_reasons": { group: "inventory", label: "Adjustment reasons", description: "Record why stock changed." },
  "inventory.low_stock_alerts": { group: "inventory", label: "Low-stock alerts", description: "Get warned before you run out." },
  "inventory.reorder": { group: "inventory", label: "Smart reorder", description: "What to buy and how much, from how fast it sells." },

  "pack.electronics": { group: "vertical", label: "Serial & IMEI", description: "Serial numbers, warranty dates and the full story of each piece." },
  "pack.fashion": { group: "vertical", label: "Size charts", description: "Size charts on the product page and at the counter." },
  "pack.pharmacy": { group: "vertical", label: "Batch & expiry", description: "Batches, expiry dates, medicine generics, and the oldest sold first." },
  "pack.wholesale": { group: "vertical", label: "Dealer levels", description: "Dealer levels and minimum order quantities." },
  "service.warranty": { group: "vertical", label: "Warranty claims", description: "Follow a claim from the customer to the supplier and back." },
  "service.repairs": { group: "vertical", label: "Repair jobs", description: "Receive a device, note parts and cost, and hand it back with a bill." },
  "sales.installments": { group: "vertical", label: "Kisti (instalments)", description: "Sell on instalments with dates, reminders and a late list." },
  "purchases.used_goods": { group: "vertical", label: "Buying used phones", description: "Buy from a customer with their ID and photo, straight into stock." },

  "purchases.orders": { group: "purchases", label: "Purchase orders", description: "Order from suppliers and receive stock." },
  "purchases.partial_receive": { group: "purchases", label: "Partial receiving", description: "Receive part of an order." },
  "suppliers.payables": { group: "purchases", label: "Supplier payables", description: "Track what you owe each supplier." },

  "khata.core": { group: "customers", label: "Khata (customer credit)", description: "Record money given and received per customer." },
  "khata.reminders_sms": { group: "customers", label: "SMS due reminders", description: "Remind customers by SMS with a link to their statement and how to pay." },
  "khata.reminders_whatsapp": { group: "customers", label: "WhatsApp reminders", description: "Remind customers on WhatsApp." },
  "khata.credit_limits": { group: "customers", label: "Credit limits", description: "Cap how much each customer can owe." },
  "customers.groups": { group: "customers", label: "Customer groups", description: "Group customers for prices and offers." },

  "promo.discount_rules": { group: "growth", label: "Discount rules", description: "Automatic offers like 10% off or buy 2 get 1." },
  "promo.coupons": { group: "growth", label: "Coupons", description: "Codes customers enter at checkout." },
  "promo.gift_cards": { group: "growth", label: "Gift cards & store credit", description: "Sell and redeem gift cards." },
  "promo.loyalty": { group: "growth", label: "Loyalty points", description: "Customers earn and redeem points." },
  "promo.sms_campaigns": { group: "growth", label: "SMS campaigns", description: "Send an offer to a group of customers." },
  "messages.whatsapp_api": { group: "growth", label: "Automatic WhatsApp", description: "Receipts and reminders sent from your own WhatsApp Business number." },

  "orders.inbox": { group: "online", label: "Order inbox", description: "All online and social orders in one place." },
  "orders.manual_social": { group: "online", label: "Facebook / WhatsApp orders", description: "Paste a Messenger order and save it in seconds." },
  "orders.incomplete": { group: "online", label: "Unfinished orders", description: "See who left the checkout, and call them back." },
  "orders.status_sms": { group: "online", label: "Order status SMS", description: "Tell the buyer when an order is confirmed, sent or delivered." },
  "storefront.basic": { group: "online", label: "Online store", description: "Your own shop website." },
  "storefront.builder": { group: "online", label: "Store builder", description: "Add, move and remove the sections of the website, and make sales pages. Every plan with a website can use its designs and change their words and pictures." },
  "storefront.custom_domain": { group: "online", label: "Custom domain", description: "Use your own .com or .com.bd." },
  "storefront.customer_accounts": { group: "online", label: "Customer accounts", description: "Customers log in to see orders." },
  "storefront.online_payment": { group: "online", label: "Online payment", description: "Take SSLCommerz, bKash and card payments." },
  "storefront.server_tracking": { group: "online", label: "Ad tracking from the server", description: "Facebook Conversions API and TikTok, so ads learn from real orders." },

  "delivery.manual": { group: "delivery", label: "Manual delivery", description: "Track parcels sent by any courier." },
  "delivery.courier_api": { group: "delivery", label: "Courier booking", description: "Book Steadfast, Pathao, RedX in one tap." },
  "delivery.cod_risk": { group: "delivery", label: "COD risk check", description: "See delivery success rate per phone number." },
  "delivery.courier_history": { group: "delivery", label: "Courier return history", description: "A buyer's delivered and returned parcels, from your couriers." },
  "delivery.cod_reconcile": { group: "delivery", label: "COD reconciliation", description: "Match courier payouts to orders." },

  "expenses.core": { group: "money", label: "Expenses", description: "Record shop expenses." },
  "money.accounts": { group: "money", label: "Bank & wallet accounts", description: "Balances of cash, bank and bKash, transfers, other income, capital and loans." },
  "cash.register_reports": { group: "money", label: "Cash reports", description: "Register sessions and cash variance reports." },
  "reports.basic": { group: "money", label: "Basic reports", description: "Sales summary, stock list and dues." },
  "reports.advanced": { group: "money", label: "Advanced reports", description: "Profit, staff, inventory and finance analytics." },
  "reports.vat_mushak": { group: "money", label: "VAT & Mushak", description: "Mushak 6.3 receipts and VAT registers." },
  "reports.export": { group: "money", label: "Export reports", description: "Download CSV, Excel and PDF." },

  "staff.roles_custom": { group: "team", label: "Custom roles", description: "Build your own staff permission sets." },
  "staff.activity_log": { group: "team", label: "Activity log", description: "See who changed what." },
  "staff.targets": { group: "team", label: "Targets & commission", description: "Monthly sales targets and commission for each seller." },
  "hr.attendance": { group: "team", label: "Attendance", description: "Staff clock in and out with their PIN; late, absent and monthly sheets." },
  "hr.leave": { group: "team", label: "Leave management", description: "Leave requests, approvals and yearly balances." },
  "hr.payroll": { group: "team", label: "Salary & payroll", description: "Salaries, meal and other allowances, advances, monthly payroll and payslips." },
  "branches.multi": { group: "team", label: "Multiple branches", description: "Run more than one shop or warehouse." },

  "api.access": { group: "platform", label: "API access", description: "Connect your own software." },
  "support.priority": { group: "platform", label: "Priority support", description: "Faster replies from DevEngine support." },
  "branding.remove_devengine": { group: "platform", label: "Remove DevEngine branding", description: "Hide “Powered by DevEngine”." },
} as const satisfies Record<string, FeatureMeta>;

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export const LIMITS = {
  "limit.products": { label: "Products", unit: "" },
  "limit.staff": { label: "Staff", unit: "" },
  "limit.branches": { label: "Branches", unit: "" },
  "limit.registers": { label: "Registers", unit: "" },
  "limit.orders_month": { label: "Online orders / month", unit: "" },
  "limit.sms_month": { label: "SMS / month", unit: "" },
  "limit.storage_mb": { label: "Storage", unit: "MB" },
  "limit.custom_domains": { label: "Custom domains", unit: "" },
} as const;

export type LimitKey = keyof typeof LIMITS;
export const LIMIT_KEYS = Object.keys(LIMITS) as LimitKey[];

/** -1 means unlimited. */
export const UNLIMITED = -1;

/** Bangla label + description per feature. Shown when the UI language is bn. Needs native review. */
export const FEATURES_BN: Record<FeatureKey, { label: string; description: string }> = {
  "pos.core": { label: "POS বিক্রয়", description: "বারকোড স্ক্যান করে কাউন্টারে বিক্রি ও রসিদ।" },
  "pos.split_tender": { label: "ভাগ করে পেমেন্ট", description: "একটি বিক্রিতে ক্যাশ, বিকাশ, কার্ড একসাথে নিন।" },
  "pos.hold_resume": { label: "বিক্রি হোল্ড ও আবার শুরু", description: "বিক্রি থামিয়ে রেখে পরে শেষ করুন।" },
  "pos.returns": { label: "ফেরত ও এক্সচেঞ্জ", description: "ক্রেডিট নোটসহ টাকা ফেরত বা পণ্য বদল।" },
  "pos.manager_pin": { label: "ম্যানেজার পিন অনুমোদন", description: "বড় ডিসকাউন্ট ও বাতিল পিন দিয়ে অনুমোদন।" },
  "pos.register_sessions": { label: "ক্যাশ ড্রয়ার ও Z-রিপোর্ট", description: "গুনে ক্যাশ ড্রয়ার খুলুন ও বন্ধ করুন।" },
  "pos.offline": { label: "অফলাইনে বিক্রি", description: "ইন্টারনেট না থাকলেও বিক্রি চালু থাকবে।" },
  "pos.scale_barcode": { label: "ওজন মেশিনের বারকোড", description: "লেবেল থেকে দাম বা ওজন পড়ুন।" },
  "pos.customer_display": { label: "গ্রাহক ডিসপ্লে", description: "দ্বিতীয় স্ক্রিনে কার্ট দেখান।" },
  "sales.quotations": { label: "কোটেশন ও চালান", description: "দামের প্রস্তাব দিন, বিক্রিতে রূপ দিন, চালান ছাপান।" },
  "catalog.variants": { label: "ভ্যারিয়েন্ট", description: "সাইজ ও রঙ অনুযায়ী আলাদা স্টক।" },
  "catalog.units": { label: "একক ও রূপান্তর", description: "কার্টনে কিনুন, পিসে বেচুন, আলাদা দামে।" },
  "catalog.price_lists": { label: "দামের তালিকা", description: "খুচরা, পাইকারি ও ডিলার দাম।" },
  "catalog.bundles": { label: "বান্ডেল", description: "কয়েকটি পণ্য একসাথে এক আইটেম হিসেবে।" },
  "catalog.bulk_import": { label: "একসাথে ইমপোর্ট", description: "Excel বা CSV থেকে পণ্য, গ্রাহক, বাকি ও সরবরাহকারী আনুন।" },
  "catalog.labels": { label: "বারকোড লেবেল", description: "দামের লেবেল ডিজাইন ও প্রিন্ট।" },
  "catalog.gallery": { label: "পণ্যের একাধিক ছবি", description: "প্রতিটি পণ্যে কয়েকটি ছবি।" },
  "inventory.multi_branch": { label: "শাখাভিত্তিক স্টক", description: "প্রতিটি শাখার স্টক আলাদা।" },
  "inventory.transfers": { label: "স্টক ট্রান্সফার", description: "এক শাখা থেকে অন্য শাখায় স্টক পাঠান।" },
  "inventory.counts": { label: "স্টক গণনা", description: "স্টক গুনে পার্থক্য পোস্ট করুন।" },
  "inventory.adjust_reasons": { label: "স্টক সমন্বয়ের কারণ", description: "স্টক কেন বদলাল তা লিখে রাখুন।" },
  "inventory.low_stock_alerts": { label: "কম স্টক সতর্কতা", description: "শেষ হওয়ার আগেই জানুন।" },
  "inventory.reorder": { label: "কী কিনতে হবে", description: "বিক্রির গতি দেখে কী ও কতটুকু কিনবেন।" },
  "pack.electronics": { label: "সিরিয়াল ও IMEI", description: "সিরিয়াল নম্বর, ওয়ারেন্টির তারিখ ও প্রতিটি পিসের পুরো ইতিহাস।" },
  "pack.fashion": { label: "সাইজ চার্ট", description: "ওয়েবসাইট ও কাউন্টারে সাইজ চার্ট।" },
  "pack.pharmacy": { label: "ব্যাচ ও মেয়াদ", description: "ব্যাচ, মেয়াদ, ওষুধের জেনেরিক নাম, আগে-মেয়াদ-আগে-বিক্রি।" },
  "pack.wholesale": { label: "ডিলার স্তর", description: "ডিলার স্তর ও ন্যূনতম অর্ডার।" },
  "service.warranty": { label: "ওয়ারেন্টি ক্লেইম", description: "গ্রাহক থেকে সরবরাহকারী পর্যন্ত ক্লেইমের হিসাব।" },
  "service.repairs": { label: "সার্ভিসিং ও মেরামত", description: "জিনিস জমা নিন, পার্টস ও খরচ লিখুন, বিলসহ ফেরত দিন।" },
  "sales.installments": { label: "কিস্তিতে বিক্রি", description: "তারিখ, রিমাইন্ডার ও বকেয়া তালিকাসহ কিস্তি।" },
  "purchases.used_goods": { label: "পুরোনো ফোন কেনা", description: "পরিচয়পত্র ও ছবিসহ কিনে সরাসরি স্টকে তুলুন।" },
  "purchases.orders": { label: "ক্রয় অর্ডার", description: "সরবরাহকারীকে অর্ডার দিয়ে মাল গ্রহণ।" },
  "purchases.partial_receive": { label: "আংশিক গ্রহণ", description: "অর্ডারের কিছু অংশ গ্রহণ করুন।" },
  "suppliers.payables": { label: "সরবরাহকারীর বাকি", description: "কাকে কত দিতে হবে তা ট্র্যাক করুন।" },
  "khata.core": { label: "খাতা (বাকির হিসাব)", description: "প্রতিটি গ্রাহকের দেওয়া-পাওয়ার হিসাব।" },
  "khata.reminders_sms": { label: "এসএমএস বাকি রিমাইন্ডার", description: "হিসাব ও টাকা পাঠানোর নম্বরসহ লিংক এসএমএসে পাঠান।" },
  "khata.reminders_whatsapp": { label: "হোয়াটসঅ্যাপ রিমাইন্ডার", description: "হোয়াটসঅ্যাপে মনে করিয়ে দিন।" },
  "khata.credit_limits": { label: "বাকির সীমা", description: "প্রতিটি গ্রাহক কত বাকি রাখতে পারবে।" },
  "customers.groups": { label: "গ্রাহক গ্রুপ", description: "দাম ও অফারের জন্য গ্রাহক ভাগ করুন।" },
  "promo.discount_rules": { label: "ডিসকাউন্ট নিয়ম", description: "১০% ছাড় বা ২টা কিনলে ১টা ফ্রি।" },
  "promo.coupons": { label: "কুপন", description: "চেকআউটে কোড দিয়ে ছাড়।" },
  "promo.gift_cards": { label: "গিফট কার্ড ও স্টোর ক্রেডিট", description: "গিফট কার্ড বিক্রি ও ব্যবহার।" },
  "promo.loyalty": { label: "লয়্যালটি পয়েন্ট", description: "গ্রাহক পয়েন্ট জমাবে ও খরচ করবে।" },
  "promo.sms_campaigns": { label: "এসএমএস ক্যাম্পেইন", description: "একদল গ্রাহককে অফার পাঠান।" },
  "messages.whatsapp_api": { label: "স্বয়ংক্রিয় হোয়াটসঅ্যাপ", description: "নিজের WhatsApp Business নম্বর থেকে রসিদ ও রিমাইন্ডার।" },
  "orders.inbox": { label: "অর্ডার ইনবক্স", description: "সব অনলাইন ও সোশ্যাল অর্ডার এক জায়গায়।" },
  "orders.manual_social": { label: "ফেসবুক / হোয়াটসঅ্যাপ অর্ডার", description: "মেসেঞ্জারের অর্ডার পেস্ট করে সেভ করুন।" },
  "orders.incomplete": { label: "অসম্পূর্ণ অর্ডার", description: "চেকআউট ছেড়ে যাওয়া গ্রাহকদের দেখুন ও ফোন করুন।" },
  "orders.status_sms": { label: "অর্ডারের এসএমএস", description: "অর্ডার নিশ্চিত, পাঠানো ও ডেলিভারির খবর দিন।" },
  "storefront.basic": { label: "অনলাইন স্টোর", description: "আপনার নিজের দোকানের ওয়েবসাইট।" },
  "storefront.builder": { label: "স্টোর বিল্ডার", description: "ওয়েবসাইটের সেকশন যোগ, সরানো ও মোছা, আর সেলস পেজ। ওয়েবসাইট আছে এমন প্রতিটি প্ল্যানেই ডিজাইন নেওয়া এবং লেখা ও ছবি বদলানো যায়।" },
  "storefront.custom_domain": { label: "নিজস্ব ডোমেইন", description: "নিজের .com বা .com.bd ব্যবহার করুন।" },
  "storefront.customer_accounts": { label: "গ্রাহক অ্যাকাউন্ট", description: "গ্রাহক লগইন করে অর্ডার দেখবে।" },
  "storefront.online_payment": { label: "অনলাইন পেমেন্ট", description: "SSLCommerz, বিকাশ ও কার্ডে পেমেন্ট নিন।" },
  "storefront.server_tracking": { label: "সার্ভার থেকে অ্যাড ট্র্যাকিং", description: "Facebook Conversions API ও TikTok।" },
  "delivery.manual": { label: "ম্যানুয়াল ডেলিভারি", description: "যেকোনো কুরিয়ারের পার্সেল ট্র্যাক করুন।" },
  "delivery.courier_api": { label: "কুরিয়ার বুকিং", description: "এক ট্যাপে স্টেডফাস্ট, পাঠাও, রেডএক্স বুক।" },
  "delivery.cod_risk": { label: "COD ঝুঁকি যাচাই", description: "ফোন নম্বর অনুযায়ী ডেলিভারি সফলতার হার।" },
  "delivery.courier_history": { label: "কুরিয়ারের ফেরত ইতিহাস", description: "কুরিয়ার থেকে ক্রেতার ডেলিভারি ও ফেরতের হিসাব।" },
  "delivery.cod_reconcile": { label: "COD মিলানো", description: "কুরিয়ারের পেমেন্ট অর্ডারের সাথে মিলান।" },
  "expenses.core": { label: "খরচ", description: "দোকানের খরচ লিখে রাখুন।" },
  "money.accounts": { label: "ব্যাংক ও ওয়ালেট হিসাব", description: "ক্যাশ, ব্যাংক ও বিকাশের ব্যালান্স, ট্রান্সফার, অন্য আয়, মূলধন ও ঋণ।" },
  "cash.register_reports": { label: "ক্যাশ রিপোর্ট", description: "ক্যাশ সেশন ও গরমিলের রিপোর্ট।" },
  "reports.basic": { label: "সাধারণ রিপোর্ট", description: "বিক্রির সারাংশ, স্টক তালিকা ও বাকি।" },
  "reports.advanced": { label: "অ্যাডভান্সড রিপোর্ট", description: "লাভ, স্টাফ, স্টক ও ফাইন্যান্স বিশ্লেষণ।" },
  "reports.vat_mushak": { label: "ভ্যাট ও মূসক", description: "মূসক ৬.৩ রসিদ ও ভ্যাট রেজিস্টার।" },
  "reports.export": { label: "রিপোর্ট এক্সপোর্ট", description: "CSV, Excel ও PDF ডাউনলোড।" },
  "staff.roles_custom": { label: "কাস্টম রোল", description: "নিজের মতো স্টাফ পারমিশন তৈরি করুন।" },
  "staff.activity_log": { label: "অ্যাক্টিভিটি লগ", description: "কে কী বদলেছে দেখুন।" },
  "staff.targets": { label: "টার্গেট ও কমিশন", description: "প্রতিটি বিক্রয়কর্মীর মাসিক টার্গেট ও কমিশন।" },
  "hr.attendance": { label: "হাজিরা", description: "পিন দিয়ে স্টাফের হাজিরা; দেরি, অনুপস্থিতি ও মাসিক শিট।" },
  "hr.leave": { label: "ছুটি ব্যবস্থাপনা", description: "ছুটির আবেদন, অনুমোদন ও বাৎসরিক ব্যালান্স।" },
  "hr.payroll": { label: "বেতন ও পেরোল", description: "বেতন, খাবার ও অন্যান্য ভাতা, অগ্রিম, মাসিক পেরোল ও পে-স্লিপ।" },
  "branches.multi": { label: "একাধিক শাখা", description: "একাধিক দোকান বা গুদাম চালান।" },
  "api.access": { label: "API অ্যাক্সেস", description: "নিজের সফটওয়্যার যুক্ত করুন।" },
  "support.priority": { label: "প্রায়োরিটি সাপোর্ট", description: "DevEngine সাপোর্ট থেকে দ্রুত উত্তর।" },
  "branding.remove_devengine": { label: "DevEngine ব্র্যান্ডিং সরান", description: "“Powered by DevEngine” লুকান।" },
};

export const LIMITS_BN: Record<LimitKey, string> = {
  "limit.products": "পণ্য",
  "limit.staff": "স্টাফ",
  "limit.branches": "শাখা",
  "limit.registers": "ক্যাশ কাউন্টার",
  "limit.orders_month": "অনলাইন অর্ডার / মাস",
  "limit.sms_month": "এসএমএস / মাস",
  "limit.storage_mb": "স্টোরেজ",
  "limit.custom_domains": "নিজস্ব ডোমেইন",
};
