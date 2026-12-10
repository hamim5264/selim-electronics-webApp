// Demo catalogue for the UI-only build: products, customers and staff with photos and Bangla names.
// Images live in public/demo (credits in public/demo/CREDITS.md). Prices are integer paisa.
// Phase C moves products into the mock store; this file stays the seed for it.
import type { Paisa } from "../types";

/** URL of a file in public/demo, respecting the Vite base path. */
export function demoAsset(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/+$/, "")}/demo/${path}`;
}

export type CategoryId = "lighting" | "fans" | "switches" | "cables" | "safety" | "appliances";
export type DemoCategory = { id: CategoryId; en: string; bn: string; icon: string };

export const CATEGORIES: DemoCategory[] = [
  { id: "lighting", en: "Lighting", bn: "লাইট", icon: "zap" },
  { id: "fans", en: "Fans", bn: "ফ্যান", icon: "activity" },
  { id: "switches", en: "Switches & sockets", bn: "সুইচ ও সকেট", icon: "sliders" },
  { id: "cables", en: "Cables", bn: "ক্যাবল", icon: "layers" },
  { id: "safety", en: "Breakers & power", bn: "ব্রেকার ও পাওয়ার", icon: "shield" },
  { id: "appliances", en: "Home appliances", bn: "হোম অ্যাপ্লায়েন্স", icon: "package" },
];

export type DemoProduct = {
  id: string;
  sku: string;
  barcode: string;
  nameEn: string;
  nameBn: string;
  brand: string;
  category: CategoryId;
  price: Paisa;
  cost: Paisa;
  stock: number;
  unitEn: string;
  unitBn: string;
  img: string;
  sold30d: number;
};

const p = (
  id: string, sku: string, nameEn: string, nameBn: string, brand: string, category: CategoryId,
  taka: number, costTaka: number, stock: number, img: string, sold30d: number, unitEn = "pc", unitBn = "পিস",
): DemoProduct => ({
  id, sku, barcode: `89${String(100000000 + Number(id.slice(1)) * 7919).padStart(11, "0")}`,
  nameEn, nameBn, brand, category, price: taka * 100, cost: costTaka * 100, stock, unitEn, unitBn,
  img: demoAsset(`products/${img}.webp?v=2`), sold30d,
});

export const PRODUCTS: DemoProduct[] = [
  p("p1", "PHI-LED-12W", "Philips LED Bulb 12W", "ফিলিপস এলইডি বাল্ব ১২ওয়াট", "Philips", "lighting", 150, 112, 86, "bulb", 896),
  p("p2", "WAL-FAN-56", "Walton Ceiling Fan 56\"", "ওয়ালটন সিলিং ফ্যান ৫৬\"", "Walton", "fans", 4800, 3950, 18, "ceiling-fan", 142),
  p("p3", "VIS-SF-16", "Vision Stand Fan 16\"", "ভিশন স্ট্যান্ড ফ্যান ১৬\"", "Vision", "fans", 3450, 2800, 24, "stand-fan", 204),
  p("p4", "SSL-TUB-36", "Super Star LED Tube 36W", "সুপার স্টার এলইডি টিউব ৩৬ওয়াট", "Super Star", "lighting", 380, 290, 0, "tube", 512),
  p("p5", "WAL-SW-2G", "Walton Switch 2 Gang", "ওয়ালটন সুইচ ২ গ্যাং", "Walton", "switches", 180, 120, 3, "switch", 738),
  p("p6", "EH-B22-STD", "Lamp Holder B22", "ল্যাম্প হোল্ডার বি২২", "Generic", "lighting", 45, 28, 210, "holder", 960),
  p("p7", "BRB-CAB-25", "BRB Cable 2.5 rm (coil)", "বিআরবি ক্যাবল ২.৫ আরএম (কয়েল)", "BRB", "cables", 3650, 3100, 45, "cable", 88, "coil", "কয়েল"),
  p("p8", "BUT-SOC-3P", "Butterfly Socket 3-Pin", "বাটারফ্লাই সকেট ৩-পিন", "Butterfly", "switches", 130, 85, 92, "socket", 410),
  p("p9", "WAL-MP-4", "Walton Multiplug 4-Port", "ওয়ালটন মাল্টিপ্লাগ ৪-পোর্ট", "Walton", "safety", 650, 480, 37, "multiplug", 175),
  p("p10", "SCH-MCB-32", "Schneider MCB 32A", "স্নাইডার এমসিবি ৩২এ", "Schneider", "safety", 420, 330, 4, "mcb", 96),
  p("p11", "WAL-KT-18", "Walton Electric Kettle 1.8L", "ওয়ালটন ইলেকট্রিক কেটলি ১.৮লি", "Walton", "appliances", 1650, 1290, 15, "kettle", 64),
  p("p12", "PHI-IRN-D", "Philips Dry Iron", "ফিলিপস ড্রাই আয়রন", "Philips", "appliances", 2200, 1780, 11, "iron", 51),
  p("p13", "MYK-RC-28", "Miyako Rice Cooker 2.8L", "মিয়াকো রাইস কুকার ২.৮লি", "Miyako", "appliances", 3200, 2650, 9, "rice-cooker", 47),
  p("p14", "DEF-TOR-R", "Rechargeable LED Torch", "রিচার্জেবল এলইডি টর্চ", "Defender", "lighting", 550, 390, 63, "torch", 230),
];

export type DemoPerson = { id: string; nameEn: string; nameBn: string; phone: string; avatar: string; due: Paisa; tagEn: string; tagBn: string };

const person = (id: string, nameEn: string, nameBn: string, phone: string, img: number, dueTaka: number, tagEn: string, tagBn: string): DemoPerson => ({
  id, nameEn, nameBn, phone, avatar: demoAsset(`people/p${img}.jpg`), due: dueTaka * 100, tagEn, tagBn,
});

export const CUSTOMERS: DemoPerson[] = [
  person("c1", "Rahim Uddin", "রহিম উদ্দিন", "+8801712345678", 12, 12300, "Regular · Khata", "নিয়মিত · খাতা"),
  person("c2", "Nusrat Jahan", "নুসরাত জাহান", "+8801819876543", 5, 0, "Regular", "নিয়মিত"),
  person("c3", "Kamal Hossain", "কামাল হোসেন", "+8801911223344", 13, 28500, "Contractor · Khata", "ঠিকাদার · খাতা"),
  person("c4", "Farhana Akter", "ফারহানা আক্তার", "+8801612345098", 47, 0, "New", "নতুন"),
  person("c5", "Tanvir Islam", "তানভীর ইসলাম", "+8801556677889", 59, 4200, "Khata", "খাতা"),
  person("c6", "Sumaiya Rahman", "সুমাইয়া রহমান", "+8801345678912", 32, 0, "Online", "অনলাইন"),
];

export const STAFF: DemoPerson[] = [
  person("s1", "Md. Selim", "মো. সেলিম", "+8801711000001", 60, 0, "Owner", "মালিক"),
  person("s2", "Arif Hasan", "আরিফ হাসান", "+8801711000002", 11, 0, "Cashier", "ক্যাশিয়ার"),
  person("s3", "Shirin Sultana", "শিরিন সুলতানা", "+8801711000003", 49, 0, "Manager", "ম্যানেজার"),
];

/** The signed-in demo user. */
export const CURRENT_USER = STAFF[0];

export const SHOP_LOGOS: Record<string, string> = {
  "selim-electronics": demoAsset("shops/selim-electronics.png"),
};

const IMAGE_HINTS: [RegExp, string][] = [
  [/ceiling fan/i, "ceiling-fan"], [/(table|stand|wall|pedestal) fan|fan/i, "stand-fan"], [/tube/i, "tube"],
  [/bulb|led/i, "bulb"], [/holder/i, "holder"], [/cable|wire/i, "cable"], [/socket/i, "socket"], [/switch/i, "switch"],
  [/multi ?plug|extension|strip/i, "multiplug"], [/mcb|breaker/i, "mcb"], [/kettle/i, "kettle"], [/iron/i, "iron"],
  [/rice cooker|cooker/i, "rice-cooker"], [/torch|flashlight/i, "torch"],
];

/** Best-matching demo photo for a legacy product name (legacy pages keep their own product lists). */
export function productImageFor(name: string): string | undefined {
  const hit = IMAGE_HINTS.find(([re]) => re.test(name));
  return hit ? demoAsset(`products/${hit[1]}.webp?v=2`) : undefined;
}

const PEOPLE_IMGS = [3, 5, 8, 11, 12, 13, 15, 32, 33, 47, 49, 52, 59, 60, 65, 68];
/** Stable demo avatar for a person's name; businesses and walk-ins get initials instead. */
export function avatarFor(name: string): string | undefined {
  if (/walk-?in|electric|traders|house|ltd|store|shop|enterprise|distributor|bangladesh/i.test(name)) return undefined;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return demoAsset(`people/p${PEOPLE_IMGS[h % PEOPLE_IMGS.length]}.jpg`);
}
