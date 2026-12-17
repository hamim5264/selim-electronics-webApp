// The parts of the shop admin an owner can put away, and "Simple mode". This changes what is shown, never what is
// stored or what somebody may do: a page that is put away still opens by its address. Pure: no I/O.

export type MenuPart = { key: string; en: string; bn: string; hintEn: string; hintBn: string; /** nav ids */ items: string[] };
export const MENU_PARTS: MenuPart[] = [
  { key: "khata", en: "Khata", bn: "খাতা", hintEn: "What customers owe you", hintBn: "গ্রাহকের বাকি", items: ["khata"] },
  { key: "online", en: "Orders and online store", bn: "অর্ডার ও অনলাইন স্টোর", hintEn: "Website, online orders, unfinished orders", hintBn: "ওয়েবসাইট, অনলাইন অর্ডার, অসমাপ্ত অর্ডার", items: ["orders", "unfinished", "online-store"] },
  { key: "delivery", en: "Delivery", bn: "ডেলিভারি", hintEn: "Couriers and parcels", hintBn: "কুরিয়ার ও পার্সেল", items: ["delivery"] },
  { key: "suppliers", en: "Suppliers and buying", bn: "সাপ্লায়ার ও ক্রয়", hintEn: "Purchase orders and what you owe", hintBn: "ক্রয় অর্ডার ও আপনার দেনা", items: ["suppliers", "supplier-payables", "purchases"] },
  { key: "transfers", en: "Stock transfers", bn: "স্টক ট্রান্সফার", hintEn: "Between your branches", hintBn: "এক শাখা থেকে আরেক শাখায়", items: ["transfers"] },
  { key: "quotations", en: "Quotations", bn: "কোটেশন", hintEn: "Prices you promise before a sale", hintBn: "বিক্রির আগে দেওয়া দাম", items: ["quotations"] },
  { key: "kisti", en: "Kisti", bn: "কিস্তি", hintEn: "Sales paid in parts", hintBn: "ভাগে ভাগে টাকা", items: ["kisti"] },
  { key: "service", en: "Repairs and claims", bn: "সার্ভিসিং ও ক্লেইম", hintEn: "Service jobs and warranty", hintBn: "সার্ভিস ও ওয়ারেন্টি", items: ["service"] },
  { key: "used", en: "Used goods", bn: "পুরোনো পণ্য", hintEn: "Phones and goods bought from people", hintBn: "মানুষের কাছ থেকে কেনা পণ্য", items: ["used-goods"] },
  { key: "labels", en: "Labels", bn: "লেবেল", hintEn: "Barcode stickers", hintBn: "বারকোড স্টিকার", items: ["labels"] },
  { key: "promotions", en: "Offers and SMS campaigns", bn: "অফার ও এসএমএস ক্যাম্পেইন", hintEn: "Discount rules and messages", hintBn: "ছাড়ের নিয়ম ও মেসেজ", items: ["promotions", "campaigns"] },
  { key: "cards", en: "Gift cards and points", bn: "গিফট কার্ড ও পয়েন্ট", hintEn: "Cards, store credit, loyalty", hintBn: "কার্ড, স্টোর ক্রেডিট, লয়্যালটি", items: ["gift-cards", "loyalty"] },
  { key: "cash", en: "Cash register", bn: "ক্যাশ কাউন্টার", hintEn: "Opening and closing the drawer", hintBn: "ড্রয়ার খোলা ও বন্ধ", items: ["cash"] },
  { key: "accounts", en: "Bank and wallet accounts", bn: "ব্যাংক ও ওয়ালেট হিসাব", hintEn: "Money outside the drawer", hintBn: "ড্রয়ারের বাইরের টাকা", items: ["accounts"] },
  { key: "vat", en: "VAT", bn: "ভ্যাট", hintEn: "Mushak registers and the VAT return", hintBn: "মূসক রেজিস্টার ও রিটার্ন", items: ["vat"] },
  { key: "finance", en: "Finance", bn: "ফাইন্যান্স", hintEn: "Profit and money in and out", hintBn: "লাভ ও টাকার আসা-যাওয়া", items: ["finance"] },
  { key: "staff", en: "Staff, attendance and pay", bn: "স্টাফ, হাজিরা ও বেতন", hintEn: "Who works here and their salary", hintBn: "কে কাজ করে ও বেতন", items: ["staff"] },
  { key: "activity", en: "Activity log", bn: "অ্যাক্টিভিটি লগ", hintEn: "Who changed what", hintBn: "কে কী বদলেছে", items: ["activity"] },
];
export const MENU_PART_KEYS = MENU_PARTS.map(p => p.key);

export type MenuChoice = { simple: boolean; /** part keys */ hidden: string[] };
export const DEFAULT_MENU: MenuChoice = { simple: false, hidden: [] };
/** Simple mode: these, and the pages without which nobody could turn it off or get help. */
export const SIMPLE_ITEMS = ["dashboard", "pos", "products", "khata", "customers", "expenses", "reports"];
const ALWAYS = ["dashboard", "settings", "billing", "notifications", "help"];

const PART_OF = new Map(MENU_PARTS.flatMap(p => p.items.map(i => [i, p.key] as const)));
/** Is this page in the menu, the palette and on the home page? `item` is a nav id, or "vat" for the VAT reports. */
export const inMenu = (m: MenuChoice | undefined, item: string): boolean => {
  if (!m || ALWAYS.includes(item)) return true;
  if (m.simple) return SIMPLE_ITEMS.includes(item);
  const part = PART_OF.get(item);
  return !part || !m.hidden.includes(part);
};
