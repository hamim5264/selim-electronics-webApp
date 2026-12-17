// A made-up shop for looking at a store design in Super Admin. It exists only inside that preview, which says so: no
// shop, no product and no price here is real, and nothing of it is ever saved or published.
import type { StorePreview } from "@devengine/contracts/online-store";
import type { PublicProduct, StoreInfo } from "@devengine/contracts/storefront";
import { businessOf, type BusinessKey } from "@devengine/core/business";
import { defaultMenus, defaultStoreSettings, type ThemeDoc } from "@devengine/core/storefront";
import { applyDesign, defaultThemeDoc, templateMeta, themeMeta } from "@devengine/core/themes";
import { brand } from "../../brand";

type Example = { cats: [en: string, bn: string][]; /** name, name in Bangla, price in taka, and the price before a discount */ items: [en: string, bn: string, price: number, was?: number][] };
const EXAMPLES: Partial<Record<BusinessKey, Example>> & { general: Example } = {
  general: { cats: [["Kitchen", "রান্নাঘর"], ["Home", "ঘর"], ["Gifts", "উপহার"], ["Stationery", "স্টেশনারি"], ["Toys", "খেলনা"], ["Cleaning", "পরিষ্কার"]], items: [["Steel water bottle", "স্টিলের পানির বোতল", 550, 690], ["Wall clock", "দেয়াল ঘড়ি", 780], ["Cotton bedsheet", "সুতি বিছানার চাদর", 1250, 1500], ["Lunch box", "লাঞ্চ বক্স", 420], ["Desk lamp", "টেবিল ল্যাম্প", 950], ["Storage basket", "স্টোরেজ ঝুড়ি", 340, 400], ["Photo frame", "ছবির ফ্রেম", 280], ["Umbrella", "ছাতা", 480]] },
  electronics: { cats: [["Phones", "ফোন"], ["Audio", "অডিও"], ["Watches", "ঘড়ি"], ["Chargers", "চার্জার"], ["Fans", "ফ্যান"], ["Laptops", "ল্যাপটপ"]], items: [["Wireless earbuds", "ওয়্যারলেস ইয়ারবাড", 1890, 2400], ["Smart watch", "স্মার্ট ওয়াচ", 3450], ["Fast charger 33W", "ফাস্ট চার্জার ৩৩ ওয়াট", 890], ["Power bank", "পাওয়ার ব্যাংক", 1650, 1950], ["Bluetooth speaker", "ব্লুটুথ স্পিকার", 2200], ["Rechargeable fan", "চার্জার ফ্যান", 3900, 4500], ["Phone 8/128 GB", "ফোন ৮/১২৮ জিবি", 18990], ["Keyboard and mouse", "কিবোর্ড ও মাউস", 1150]] },
  fashion: { cats: [["Saree", "শাড়ি"], ["Panjabi", "পাঞ্জাবি"], ["Three piece", "থ্রি-পিস"], ["Kids", "শিশু"], ["Shoes", "জুতা"], ["Bags", "ব্যাগ"]], items: [["Cotton panjabi", "সুতি পাঞ্জাবি", 1690, 2100], ["Jamdani saree", "জামদানি শাড়ি", 7800], ["Printed three piece", "প্রিন্টেড থ্রি-পিস", 2350], ["Linen shirt", "লিনেন শার্ট", 1290, 1600], ["Denim pants", "ডেনিম প্যান্ট", 1450], ["Kids' frock", "শিশুদের ফ্রক", 890], ["Leather sandals", "চামড়ার স্যান্ডেল", 1980, 2400], ["Canvas bag", "ক্যানভাস ব্যাগ", 750]] },
  grocery: { cats: [["Rice", "চাল"], ["Oil", "তেল"], ["Spices", "মসলা"], ["Vegetables", "সবজি"], ["Dairy", "দুধ ও ডিম"], ["Snacks", "নাস্তা"]], items: [["Miniket rice 5 kg", "মিনিকেট চাল ৫ কেজি", 390], ["Soybean oil 2 L", "সয়াবিন তেল ২ লিটার", 370], ["Red lentils 1 kg", "মসুর ডাল ১ কেজি", 140, 155], ["Mustard honey 500 g", "সরিষা ফুলের মধু ৫০০ গ্রাম", 450, 520], ["Eggs, 12", "ডিম, ১২টি", 145], ["Tea 400 g", "চা পাতা ৪০০ গ্রাম", 230], ["Ghee 400 g", "ঘি ৪০০ গ্রাম", 680, 750], ["Puffed rice", "মুড়ি", 60]] },
  pharmacy: { cats: [["Medicine", "ওষুধ"], ["Baby care", "শিশুর যত্ন"], ["Devices", "যন্ত্র"], ["Vitamins", "ভিটামিন"], ["First aid", "প্রাথমিক চিকিৎসা"], ["Hygiene", "পরিচ্ছন্নতা"]], items: [["Digital thermometer", "ডিজিটাল থার্মোমিটার", 220], ["Blood pressure monitor", "প্রেসার মাপার যন্ত্র", 2450, 2900], ["Face masks, 50", "মাস্ক, ৫০টি", 150], ["Hand sanitizer", "হ্যান্ড স্যানিটাইজার", 120, 140], ["First aid box", "ফার্স্ট এইড বক্স", 650], ["Baby wipes", "বেবি ওয়াইপস", 240], ["Saline, 20 packs", "স্যালাইন, ২০ প্যাকেট", 120], ["Heating pad", "হিটিং প্যাড", 890, 1050]] },
  restaurant: { cats: [["Biryani", "বিরিয়ানি"], ["Curry", "তরকারি"], ["Grill", "গ্রিল"], ["Snacks", "নাস্তা"], ["Sweets", "মিষ্টি"], ["Drinks", "পানীয়"]], items: [["Kacchi biryani", "কাচ্চি বিরিয়ানি", 320], ["Beef bhuna", "গরুর ভুনা", 280, 320], ["Grilled chicken", "গ্রিল চিকেন", 420], ["Shorshe ilish", "সর্ষে ইলিশ", 550], ["Fuchka", "ফুচকা", 80], ["Firni", "ফিরনি", 90], ["Borhani", "বোরহানি", 70, 80], ["Cold coffee", "কোল্ড কফি", 160]] },
  beauty: { cats: [["Skin", "ত্বক"], ["Hair", "চুল"], ["Lips", "ঠোঁট"], ["Bath", "গোসল"], ["Perfume", "সুগন্ধি"], ["Tools", "সরঞ্জাম"]], items: [["Vitamin C serum", "ভিটামিন সি সিরাম", 890, 1100], ["Sunscreen SPF 50", "সানস্ক্রিন এসপিএফ ৫০", 750], ["Rice face wash", "রাইস ফেসওয়াশ", 420], ["Hair oil", "চুলের তেল", 350, 400], ["Matte lipstick", "ম্যাট লিপস্টিক", 480], ["Night cream", "নাইট ক্রিম", 980], ["Rose water", "গোলাপ জল", 180], ["Clay mask", "ক্লে মাস্ক", 560, 650]] },
  furniture: { cats: [["Beds", "খাট"], ["Sofas", "সোফা"], ["Tables", "টেবিল"], ["Chairs", "চেয়ার"], ["Storage", "আলমারি"], ["Lights", "আলো"]], items: [["Oak dining table", "ওক ডাইনিং টেবিল", 28500, 32000], ["Two-seat sofa", "দুই সিটের সোফা", 24900], ["Reading chair", "পড়ার চেয়ার", 7900], ["Queen bed", "কুইন খাট", 36500], ["Bookshelf", "বইয়ের তাক", 9800, 11500], ["Coffee table", "কফি টেবিল", 6400], ["Rattan lamp", "বেতের ল্যাম্প", 2350], ["Shoe rack", "জুতার র‍্যাক", 3200]] },
  jewellery: { cats: [["Necklaces", "হার"], ["Rings", "আংটি"], ["Earrings", "কানের দুল"], ["Bangles", "চুড়ি"], ["Bridal", "বিয়ের গহনা"], ["Nose pins", "নাকফুল"]], items: [["Gold plated necklace", "গোল্ড প্লেটেড হার", 3400, 3900], ["Pearl earrings", "মুক্তার দুল", 1250], ["Silver ring", "রুপার আংটি", 980], ["Glass bangles, set", "কাচের চুড়ি, সেট", 350], ["Bridal set", "বিয়ের সেট", 18500, 21000], ["Nose pin", "নাকফুল", 650], ["Anklet", "নূপুর", 1450], ["Tikli", "টিকলি", 1100]] },
};

export type DesignExample = { name: string; info: StoreInfo; sections: StorePreview["sections"] };

/** A whole website in this design: a template with the theme it was drawn for, or a theme with its first template. */
export function designExample(kind: "theme" | "template", key: string): DesignExample {
  const shop = "Your shop", t = templateMeta(kind === "template" ? key : themeMeta(key).template);
  const theme: ThemeDoc = kind === "template" ? applyDesign(defaultThemeDoc(t.theme ?? "bazaar", shop), key, shop) : defaultThemeDoc(key, shop);
  const business = t.fits?.[0] ?? "general", ex = EXAMPLES[business] ?? EXAMPLES.general, base = defaultStoreSettings({ nameEn: shop, phone: "01700000000" }, businessOf(business).kind);
  const products: PublicProduct[] = ex.items.map(([nameEn, nameBn, price, was], i) => ({
    id: `p${i}`, slug: `p${i}`, nameEn, nameBn, img: null, brand: null, categoryId: `c${i % ex.cats.length}`, price: { min: price * 100, max: price * 100, mrp: was ? was * 100 : null }, stock: i === 4 ? { state: "low", left: 3 } : { state: "in", left: null }, hasVariants: false, warrantyMonths: business === "electronics" ? 12 : null,
  }));
  const sections = Object.fromEntries(theme.home.filter(s => s.type === "products" || s.type === "flash_sale" || s.type === "menu").map(s => {
    const count = typeof s.settings.count === "number" ? s.settings.count : 8, list = s.type === "flash_sale" ? products.filter(p => p.price.mrp) : s.settings.source === "new" ? [...products].reverse() : products;
    return [s.id, list.slice(0, count)];
  }));
  return {
    name: kind === "template" ? t.name : themeMeta(key).name, sections,
    info: {
      slug: "preview", name: shop, nameBn: "আপনার দোকান", logo: null, favicon: null, platform: brand.name, status: "live", theme, menus: defaultMenus(), settings: { ...base, checkout: { cod: true, online: false, minOrder: 0 } },
      categories: ex.cats.map(([nameEn, nameBn], i) => ({ id: `c${i}`, nameEn, nameBn, icon: "", parentId: null, used: true })), brands: ["Brand one", "Brand two", "Brand three", "Brand four"].map((name, i) => ({ id: `b${i}`, name, used: true })),
      pages: [], canPay: false, branded: true, paused: false, captchaKey: null, url: "",
    },
  };
}
