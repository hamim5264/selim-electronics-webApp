// The kinds of business a shop can be. Chosen at sign-up; decides the website design a new shop starts with and which
// designs the editor shows first. `kind`: "shop" sells from the website, "service" is contacted through it.
export const BUSINESSES = [
  { key: "electronics", en: "Electronics & mobile", bn: "ইলেকট্রনিক্স ও মোবাইল", icon: "phone", kind: "shop", theme: "gadget" },
  { key: "fashion", en: "Fashion & clothing", bn: "ফ্যাশন ও পোশাক", icon: "tag", kind: "shop", theme: "bou" },
  { key: "grocery", en: "Grocery & super shop", bn: "মুদি ও সুপার শপ", icon: "shoppingCart", kind: "shop", theme: "bazaar" },
  { key: "pharmacy", en: "Pharmacy", bn: "ফার্মেসি", icon: "shield", kind: "shop", theme: "bazaar" },
  { key: "restaurant", en: "Restaurant & food", bn: "রেস্তোরাঁ ও খাবার", icon: "utensils", kind: "shop", theme: "rosona" },
  { key: "real_estate", en: "Real estate", bn: "আবাসন", icon: "building", kind: "service", theme: "nibash" },
  { key: "software", en: "Software & IT", bn: "সফটওয়্যার ও আইটি", icon: "code", kind: "service", theme: "kernel" },
  { key: "beauty", en: "Beauty & salon", bn: "বিউটি ও স্যালন", icon: "sparkle", kind: "service", theme: "rup" },
  { key: "furniture", en: "Furniture & home", bn: "আসবাব ও গৃহসজ্জা", icon: "lamp", kind: "shop", theme: "ghor" },
  { key: "jewellery", en: "Jewellery", bn: "গহনা", icon: "gem", kind: "shop", theme: "bou" },
  { key: "clinic", en: "Clinic & diagnostics", bn: "ক্লিনিক ও ডায়াগনস্টিক", icon: "activity", kind: "service", theme: "arogyo" },
  { key: "education", en: "Coaching & training", bn: "কোচিং ও প্রশিক্ষণ", icon: "book", kind: "service", theme: "pathshala" },
  { key: "travel", en: "Travel & tours", bn: "ট্রাভেল ও ট্যুর", icon: "globe", kind: "service", theme: "jatra" },
  { key: "services", en: "Construction & services", bn: "নির্মাণ ও সেবা", icon: "tool", kind: "service", theme: "karigor" },
  { key: "wholesale", en: "Wholesale", bn: "পাইকারি", icon: "truck", kind: "shop", theme: "bazaar" },
  { key: "general", en: "General store", bn: "সাধারণ দোকান", icon: "store", kind: "shop", theme: "bazaar" },
] as const;
export type BusinessKey = (typeof BUSINESSES)[number]["key"];
export type Business = (typeof BUSINESSES)[number];
export const BUSINESS_KEYS = BUSINESSES.map(b => b.key) as [BusinessKey, ...BusinessKey[]];
/** Shops keep their business as plain text: an unknown one counts as a general store. */
export const businessOf = (key: string | null | undefined): Business => BUSINESSES.find(b => b.key === key) ?? BUSINESSES[BUSINESSES.length - 1];
export const isBusiness = (key: string): key is BusinessKey => BUSINESSES.some(b => b.key === key);
