// The building blocks of a shop's home page: every section type and what a new one starts with. Texts here are for any
// shop, so they promise nothing a shop might not do; facts (listings, numbers, prices) start empty.
import type { SectionInstance, SectionType } from "./storefront.ts";

export const SECTION_TYPES: { type: SectionType; en: string; bn: string }[] = [
  { type: "announcement", en: "Announcement bar", bn: "ঘোষণা বার" }, { type: "hero", en: "Hero banner", bn: "হিরো ব্যানার" },
  { type: "categories", en: "Category grid", bn: "ক্যাটাগরি গ্রিড" }, { type: "products", en: "Products", bn: "পণ্য" },
  { type: "flash_sale", en: "Flash sale", bn: "ফ্ল্যাশ সেল" }, { type: "brands", en: "Brand strip", bn: "ব্র্যান্ড" },
  { type: "image_text", en: "Image + text", bn: "ছবি + লেখা" }, { type: "testimonials", en: "Testimonials", bn: "গ্রাহকের মতামত" },
  { type: "trust", en: "Trust badges", bn: "ভরসার চিহ্ন" }, { type: "whatsapp", en: "WhatsApp button", bn: "হোয়াটসঅ্যাপ বাটন" },
  { type: "newsletter", en: "SMS sign-up", bn: "এসএমএস সাইন-আপ" },
  { type: "menu", en: "Menu with prices", bn: "দামসহ মেনু" }, { type: "listings", en: "Listings (flats, tours, courses…)", bn: "তালিকা (ফ্ল্যাট, ট্যুর, কোর্স…)" },
  { type: "features", en: "Services or strengths", bn: "সেবা বা বৈশিষ্ট্য" }, { type: "pricing", en: "Packages and prices", bn: "প্যাকেজ ও দাম" },
  { type: "gallery", en: "Photo gallery", bn: "ছবির গ্যালারি" }, { type: "stats", en: "Numbers", bn: "সংখ্যায় আমরা" },
  { type: "steps", en: "How it works", bn: "কীভাবে কাজ হয়" }, { type: "faq", en: "Questions and answers", bn: "প্রশ্ন ও উত্তর" },
  { type: "enquiry", en: "Enquiry form", bn: "যোগাযোগ ফর্ম" }, { type: "visit", en: "Address and hours", bn: "ঠিকানা ও সময়" },
  { type: "marquee", en: "Moving line of words", bn: "চলমান লেখা" },
];

let n = 0;
export const sectionId = () => `sec_${Date.now().toString(36)}${(n++).toString(36)}`;

/** Settings a newly added section starts with. */
export function newSection(type: SectionType, shopName = "our shop"): SectionInstance {
  const s: Record<SectionType, Record<string, unknown>> = {
    announcement: { text: "Cash on delivery all over Bangladesh", textBn: "সারা বাংলাদেশে ক্যাশ অন ডেলিভারি", link: "", bg: "#0a0a0a", fg: "#ffffff" },
    hero: { heading: `Welcome to ${shopName}`, headingBn: `${shopName}-এ স্বাগতম`, sub: "Genuine products, fast delivery, pay when it arrives.", subBn: "আসল পণ্য, দ্রুত ডেলিভারি, পণ্য হাতে পেয়ে টাকা দিন।", button: "Shop now", buttonBn: "এখনই কিনুন", href: "products", image: "", overlay: 40, dark: true, layout: "banner", art: "" },
    categories: { title: "Shop by category", titleBn: "ক্যাটাগরি অনুযায়ী", ids: [], columns: 4, style: "card" },
    products: { title: "Featured products", titleBn: "বাছাই করা পণ্য", source: "featured", categoryId: "", ids: [], count: 8, showAdd: true },
    flash_sale: { title: "Flash sale", titleBn: "ফ্ল্যাশ সেল", endsAt: "", count: 4 },
    brands: { title: "Brands we carry", titleBn: "আমাদের ব্র্যান্ড", ids: [] },
    image_text: { heading: "Why shop with us", headingBn: "কেন আমাদের থেকে কিনবেন", text: "Every product is checked before it ships, and our team answers on WhatsApp.", textBn: "প্রতিটি পণ্য পাঠানোর আগে দেখে নেওয়া হয়, আর আমাদের টিম হোয়াটসঅ্যাপে উত্তর দেয়।", image: "", layout: "left" },
    testimonials: { title: "What customers say", titleBn: "গ্রাহকেরা যা বলেন", quotes: [] },
    trust: { items: ["cod", "delivery", "warranty", "returns"] },
    whatsapp: { heading: "Questions? Chat with us", headingBn: "প্রশ্ন আছে? আমাদের লিখুন", text: "We reply within minutes during shop hours.", textBn: "দোকান খোলা থাকলে কয়েক মিনিটে উত্তর দিই।", message: "Hi! I want to know about a product." },
    newsletter: { heading: "Get offers by SMS", headingBn: "এসএমএসে অফার পান", text: "One message a week at most. Stop any time.", textBn: "সপ্তাহে বেশি হলে একটি বার্তা। যেকোনো সময় বন্ধ করা যায়।" },
    menu: { title: "Menu", titleBn: "মেনু", source: "featured", categoryId: "", ids: [], count: 80 },
    listings: { title: "Available now", titleBn: "এখন পাওয়া যাচ্ছে", layout: "grid", sample: "flat", ask: "Ask about this", askBn: "এটি সম্পর্কে জানুন", items: [] },
    features: { title: "What we do", titleBn: "আমরা যা করি", tone: "plain", items: [] },
    pricing: { title: "Packages", titleBn: "প্যাকেজ", sample: "package", button: "Choose this", buttonBn: "এটি নিন", items: [] },
    gallery: { title: "Photos", titleBn: "ছবি", items: [] },
    stats: { title: "", titleBn: "", tone: "dark", items: [] },
    steps: { title: "How it works", titleBn: "কীভাবে কাজ হয়", items: [] },
    faq: { title: "Questions people ask", titleBn: "যা জানতে চান", items: [] },
    enquiry: { title: "Send us a message", titleBn: "আমাদের লিখুন", text: "Leave your number and we'll call you back.", textBn: "নম্বর দিন, আমরা ফোন করব।", topics: "", topicsBn: "", date: false, dateLabel: "Preferred date", dateLabelBn: "পছন্দের তারিখ", button: "Send", buttonBn: "পাঠান" },
    visit: { title: "Visit us", titleBn: "আমাদের ঠিকানা", address: "", addressBn: "", hours: "", hoursBn: "", map: "" },
    marquee: { items: [] },
  };
  return { id: sectionId(), type, settings: s[type] };
}

export type Sec = SectionType | [SectionType, Record<string, unknown>];
/** Sections of a template: the type alone, or with settings of its own. */
export const build = (shop: string, list: Sec[]) => list.map(x => {
  const [type, over] = Array.isArray(x) ? x : [x, {}];
  const s = newSection(type, shop);
  return { ...s, settings: { ...s.settings, ...over } };
});
