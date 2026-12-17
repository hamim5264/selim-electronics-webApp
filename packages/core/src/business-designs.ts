// Website designs made for one kind of business: palettes, themes and templates. themes.ts joins them to the general
// ones. A template's texts are a starting point the shop edits; facts (listings, numbers, prices, reviews) start empty,
// and the website leaves such a section out until the shop fills it in.
import type { BusinessKey } from "./business.ts";
import { build, type Sec } from "./sections.ts";
import type { SectionItem } from "./storefront.ts";
import type { Palette, TemplateMeta } from "./themes.ts";

const p = (key: string, name: string, nameBn: string, tier: "basic" | "premium", primary: string, accent: string, bg: string, text: string): Palette => ({ key, name, nameBn, tier, colors: { primary, accent, bg, text } });
export const BUSINESS_PALETTES: Palette[] = [
  p("river", "River slate", "নদী", "basic", "#1f4e5f", "#c2571a", "#f5f8f8", "#10222a"),
  p("midnight", "Midnight & brass", "মধ্যরাত ও পিতল", "premium", "#14213d", "#a8741a", "#f6f7fa", "#0d1526"),
  p("indigo", "Indigo dye", "নীল", "premium", "#27285c", "#b4233c", "#f8f8fc", "#15152e"),
  p("chilli", "Chilli & turmeric", "মরিচ ও হলুদ", "basic", "#9b1c1c", "#b96a00", "#fffaf3", "#26110c"),
  p("espresso", "Coffee & cardamom", "কফি ও এলাচ", "premium", "#3b2417", "#2f7d5b", "#f7f5f2", "#21140c"),
  p("signal", "Black & signal orange", "কালো ও কমলা", "premium", "#101418", "#e0440e", "#f5f6f7", "#101418"),
  p("terminal", "Terminal green", "টার্মিনাল সবুজ", "basic", "#0f3d3e", "#0b8f63", "#f4f8f7", "#0a1f1f"),
  p("cobalt", "Cobalt & lime", "কোবাল্ট", "premium", "#1b3fd6", "#4d7c0f", "#f6f8ff", "#0c1433"),
  p("wine", "Plum wine", "জাম", "basic", "#7a2e4d", "#c2473a", "#fcf7f8", "#2a121c"),
  p("sage", "Sage", "সেজ পাতা", "premium", "#2f5d50", "#b0603a", "#f4f7f4", "#14251f"),
  p("walnut", "Walnut", "আখরোট কাঠ", "basic", "#3f4a3c", "#b5581d", "#f6f6f2", "#1b2019"),
  p("leaf", "Leaf & carrot", "পাতা ও গাজর", "premium", "#1b6b2f", "#d9480f", "#f5fbf3", "#10240f"),
  p("clinic", "Clinic teal", "ক্লিনিক টিল", "basic", "#0b6477", "#cf2e63", "#f3fafb", "#0a1f26"),
  p("uniform", "School blue", "স্কুলের নীল", "basic", "#1d4f91", "#b86e00", "#f5f9fe", "#0e1c30"),
  p("lagoon", "Lagoon", "উপহ্রদ", "basic", "#005f73", "#c05a02", "#f1fafa", "#06232a"),
  p("blueprint", "Blueprint", "ব্লুপ্রিন্ট", "basic", "#1f3a5f", "#b27700", "#f4f7fa", "#0e1a2b"),
  p("garnet", "Garnet & gold", "গার্নেট ও সোনা", "premium", "#4a1030", "#9a7300", "#fbf8f7", "#230816"),
  p("gallery", "Gallery", "গ্যালারি", "premium", "#111111", "#d11f3e", "#f5f5f5", "#111111"),
];

type Line = [string, string, string, string, string, "basic" | "premium", string, number, number, string, BusinessKey[]];
export const BUSINESS_THEMES: Line[] = [
  ["nibash", "Nibash", "নিবাস", "Calm slate and brick for flats, plots and developers.", "ফ্ল্যাট, প্লট ও ডেভেলপারের জন্য শান্ত স্লেট ও ইটের রং।", "basic", "river", 8, 1, "estate_listings", ["real_estate"]],
  ["mohol", "Mohol", "মহল", "A night skyline in navy and brass for one landmark project.", "একটি বড় প্রকল্পের জন্য নেভি ও পিতল রঙের রাতের শহর।", "premium", "midnight", 2, 1.05, "estate_project", ["real_estate", "services"]],
  ["tanti", "Tanti", "তাঁতি", "Indigo, madder red and jamdani lines for clothing labels.", "পোশাকের ব্র্যান্ডের জন্য নীল, লাল ও জামদানি নকশা।", "premium", "indigo", 0, 1.05, "fashion_lookbook", ["fashion"]],
  ["rosona", "Rosona", "রসনা", "Chilli red and turmeric for restaurants and home kitchens.", "রেস্তোরাঁ ও হোম কিচেনের জন্য মরিচ লাল ও হলুদ।", "basic", "chilli", 16, 1, "restaurant_menu", ["restaurant"]],
  ["adda", "Adda", "আড্ডা", "Coffee brown and cardamom green for cafés and bakeries.", "ক্যাফে ও বেকারির জন্য কফি বাদামি ও এলাচ সবুজ।", "premium", "espresso", 6, 1.05, "cafe_story", ["restaurant"]],
  ["volt", "Volt", "ভোল্ট", "Black with signal orange for gadget launches.", "গ্যাজেট লঞ্চের জন্য কালো ও উজ্জ্বল কমলা।", "premium", "signal", 10, 1, "gadget_launch", ["electronics"]],
  ["kernel", "Kernel", "কার্নেল", "Deep green and a live code window for software firms.", "সফটওয়্যার ফার্মের জন্য গাঢ় সবুজ ও চলমান কোড।", "basic", "terminal", 10, 1, "software_company", ["software"]],
  ["orbit", "Orbit", "অরবিট", "Bright cobalt for apps, SaaS and online services.", "অ্যাপ ও অনলাইন সেবার জন্য উজ্জ্বল কোবাল্ট নীল।", "premium", "cobalt", 18, 1, "app_launch", ["software"]],
  ["rup", "Rup", "রূপ", "Plum and coral for salons, parlours and makeup artists.", "স্যালন, পার্লার ও মেকআপ আর্টিস্টের জন্য জাম ও প্রবাল।", "basic", "wine", 20, 1.02, "salon", ["beauty"]],
  ["nirjash", "Nirjash", "নির্যাস", "Quiet sage green for skincare and natural products.", "স্কিনকেয়ার ও প্রাকৃতিক পণ্যের জন্য শান্ত সবুজ।", "premium", "sage", 4, 1.05, "skincare", ["beauty", "pharmacy"]],
  ["ghor", "Ghor", "ঘর", "Walnut and warm light for furniture and home shops.", "আসবাব ও গৃহসজ্জার দোকানের জন্য কাঠ ও উষ্ণ আলো।", "basic", "walnut", 6, 1, "furniture", ["furniture"]],
  ["shobuj", "Shobuj", "সবুজ", "Leaf green and carrot for fresh and organic food.", "তাজা ও অর্গানিক খাবারের জন্য পাতা সবুজ ও গাজর।", "premium", "leaf", 20, 1, "organic", ["grocery"]],
  ["arogyo", "Arogyo", "আরোগ্য", "Clear and kind, for clinics, dentists and labs.", "ক্লিনিক, ডেন্টিস্ট ও ল্যাবের জন্য পরিষ্কার ও আপন।", "basic", "clinic", 14, 1.02, "clinic", ["clinic", "pharmacy"]],
  ["pathshala", "Pathshala", "পাঠশালা", "School blue with floating letters for coaching centres.", "কোচিং সেন্টারের জন্য স্কুলের নীল ও ভাসমান বর্ণ।", "basic", "uniform", 10, 1, "coaching", ["education"]],
  ["jatra", "Jatra", "যাত্রা", "Lagoon blue and an open road for tour operators.", "ট্যুর অপারেটরের জন্য জলের নীল ও খোলা পথ।", "basic", "lagoon", 18, 1, "tours", ["travel"]],
  ["karigor", "Karigor", "কারিগর", "Blueprint blue for builders, engineers and repair teams.", "নির্মাতা, প্রকৌশলী ও মেরামত টিমের জন্য ব্লুপ্রিন্ট নীল।", "basic", "blueprint", 4, 1, "contractor", ["services"]],
  ["alankar", "Alankar", "অলংকার", "Garnet and gold for jewellers.", "জুয়েলারির জন্য গার্নেট ও সোনালি।", "premium", "garnet", 0, 1.05, "jewellery", ["jewellery"]],
  ["canvas", "Canvas", "ক্যানভাস", "Big type and bold pictures for agencies and studios.", "এজেন্সি ও স্টুডিওর জন্য বড় লেখা ও জোরালো ছবি।", "premium", "gallery", 0, 1.05, "studio", ["software", "services", "beauty"]],
];

const i = (icon: string, name: string, nameBn: string, text: string, textBn: string): SectionItem => ({ icon, name, nameBn, text, textBn });
const q = (name: string, nameBn: string, text: string, textBn: string): SectionItem => ({ name, nameBn, text, textBn });
const words = (list: [string, string][]) => ({ items: list.map(([name, nameBn]) => ({ name, nameBn, text: "" })) });
const hero = (layout: "split" | "stage" | "center", art: string, dark: boolean, heading: [string, string], sub: [string, string], button: [string, string, string], second?: [string, string, string]): Sec => ["hero", {
  layout, art, dark, heading: heading[0], headingBn: heading[1], sub: sub[0], subBn: sub[1], button: button[0], buttonBn: button[1], href: button[2], ...(second ? { button2: second[0], button2Bn: second[1], href2: second[2] } : {}),
}];
const nav = (en: string, bn: string) => ({ nav: en, navBn: bn });
const t = (title: string, titleBn: string, o: Record<string, unknown> = {}) => ({ title, titleBn, ...o });
/** A website people call or write to: no cart, a menu made from the page, and one clear button. */
const contact = (label: string, labelBn: string, href = "#enquiry") => ({ cart: false, search: false, menu: "sections" as const, action: { label, labelBn, href } });
const selling = { cart: true, menu: "sections" as const, action: null };

type Make = Omit<TemplateMeta, "build"> & { home: (shop: string) => Sec[] };
const make = ({ home, ...m }: Make): TemplateMeta => ({ ...m, build: s => build(s, home(s)) });
export const BUSINESS_TEMPLATES: TemplateMeta[] = ([
  // ── real estate ───────────────────────────────────────────────────────────────────
  { key: "estate_listings", name: "Flats & plots", nameBn: "ফ্ল্যাট ও প্লট", description: "Your listings first, then how buying works and a call-back form.", descriptionBn: "শুরুতেই আপনার তালিকা, তারপর কেনার ধাপ ও যোগাযোগ ফর্ম।", tier: "basic", fits: ["real_estate"], theme: "nibash",
    header: contact("Book a visit", "ভিজিট বুক করুন"), about: s => [`${s}: flats, plots and commercial space, with someone to walk you through the papers.`, `${s}: ফ্ল্যাট, প্লট ও বাণিজ্যিক জায়গা, সাথে কাগজপত্র বুঝিয়ে দেওয়ার মানুষ।`],
    home: s => [
      hero("split", "skyline", false, ["Find the home you'll keep", "যে ঘরে থেকে যাবেন, সেটিই খুঁজুন"], [`Flats, plots and commercial space from ${s}. See it in person before you decide.`, `${s}-এর ফ্ল্যাট, প্লট ও বাণিজ্যিক জায়গা। সিদ্ধান্তের আগে নিজে দেখে নিন।`], ["See what's available", "কী কী আছে দেখুন", "#listings"], ["Book a visit", "ভিজিট বুক করুন", "#enquiry"]),
      ["listings", { ...t("Available now", "এখন পাওয়া যাচ্ছে"), ...nav("Properties", "প্রপার্টি"), sample: "flat", ask: "Book a visit", askBn: "ভিজিট বুক করুন" }], "stats",
      ["features", { ...t("What we help with", "যেসব কাজে পাশে থাকি"), items: [i("key", "Buying and selling", "কেনা ও বেচা", "Ready flats, land shares and resale.", "রেডি ফ্ল্যাট, জমির শেয়ার ও রিসেল।"), i("orders", "Papers checked", "কাগজ যাচাই", "Khatian, mutation and RAJUK approval looked at before you pay.", "টাকা দেওয়ার আগে খতিয়ান, নামজারি ও রাজউক অনুমোদন দেখা হয়।"), i("bank", "Home loan help", "হোম লোনে সহায়তা", "We prepare the file your bank asks for.", "ব্যাংক যে ফাইল চায় তা আমরা গুছিয়ে দিই।")] }],
      ["steps", { ...t("From first call to keys", "প্রথম ফোন থেকে চাবি পর্যন্ত"), items: [q("Tell us what you need", "কী চান জানান", "Area, size and budget.", "এলাকা, সাইজ ও বাজেট।"), q("Visit in person", "নিজে দেখুন", "We arrange the time and show you around.", "আমরা সময় ঠিক করে ঘুরিয়ে দেখাই।"), q("Check the papers", "কাগজ দেখুন", "Take copies to your own lawyer.", "কপি নিয়ে নিজের উকিলকে দেখান।"), q("Sign and move in", "সই করে উঠে পড়ুন", "Registration, handover and keys.", "রেজিস্ট্রেশন, হস্তান্তর ও চাবি।")] }],
      "testimonials", ["faq", { ...nav("Questions", "প্রশ্ন"), items: [q("Can I pay in instalments?", "কিস্তিতে দেওয়া যাবে?", "It depends on the property. Ask about the one you like and we'll send its payment plan.", "প্রপার্টির ওপর নির্ভর করে। পছন্দেরটি জানান, পেমেন্ট প্ল্যান পাঠিয়ে দেব।")] }],
      ["enquiry", { ...t("Book a visit", "ভিজিট বুক করুন"), ...nav("Contact", "যোগাযোগ"), topics: "Buy a flat\nBuy land\nRent\nSell my property", topicsBn: "ফ্ল্যাট কিনব\nজমি কিনব\nভাড়া নেব\nআমার প্রপার্টি বেচব", date: true }], "visit",
    ] },
  { key: "estate_project", name: "One landmark project", nameBn: "একটি বড় প্রকল্প", description: "A full-screen skyline, the project's numbers, floor plans and a booking form.", descriptionBn: "পুরো পর্দার শহর, প্রকল্পের তথ্য, ফ্লোর প্ল্যান ও বুকিং ফর্ম।", tier: "premium", fits: ["real_estate"], theme: "mohol",
    header: contact("Register interest", "আগ্রহ জানান"), about: s => [`${s}: homes planned around light, air and the people who live in them.`, `${s}: আলো, বাতাস ও মানুষকে মাথায় রেখে গড়া ঘর।`],
    home: s => [
      hero("stage", "skyline", true, ["A quieter address in the city", "শহরের ভেতর একটু শান্ত ঠিকানা"], [`The new project from ${s}. Register now to see the plans before anyone else.`, `${s}-এর নতুন প্রকল্প। সবার আগে প্ল্যান দেখতে এখনই নাম দিন।`], ["Register interest", "আগ্রহ জানান", "#enquiry"], ["See the plans", "প্ল্যান দেখুন", "#listings"]),
      ["stats", { tone: "plain" }], ["image_text", { heading: "", headingBn: "", text: "", textBn: "", sample: "project", art: "room" }],
      ["listings", { ...t("Floor plans", "ফ্লোর প্ল্যান"), ...nav("Plans", "প্ল্যান"), sample: "plan", layout: "rail", ask: "Ask for the price", askBn: "দাম জানুন" }],
      ["features", { ...t("In the building", "ভবনে যা থাকছে"), ...nav("Facilities", "সুবিধা"), tone: "dark", sample: "building" }],
      ["gallery", nav("Photos", "ছবি")], ["enquiry", { ...t("Register your interest", "আপনার আগ্রহ জানান"), ...nav("Contact", "যোগাযোগ"), text: "We'll send the brochure and the price list to your phone.", textBn: "ব্রোশিওর ও দামের তালিকা আপনার ফোনে পাঠিয়ে দেব।" }], "visit",
    ] },
  // ── fashion ───────────────────────────────────────────────────────────────────────
  { key: "fashion_lookbook", name: "Lookbook", nameBn: "লুকবুক", description: "A magazine-style page: one statement, the new collection, and the craft behind it.", descriptionBn: "ম্যাগাজিনের মতো পাতা: নতুন কালেকশন ও তার পেছনের কাজ।", tier: "premium", fits: ["fashion"], theme: "tanti", header: selling,
    home: () => [
      hero("split", "thread", false, ["Woven slowly, worn for years", "ধীরে বোনা, বছরের পর বছর পরা"], ["New pieces from our looms and cutting table.", "আমাদের তাঁত ও কাটিং টেবিল থেকে নতুন পোশাক।"], ["See the collection", "কালেকশন দেখুন", "#products"]),
      ["marquee", words([["Saree", "শাড়ি"], ["Panjabi", "পাঞ্জাবি"], ["Three-piece", "থ্রি-পিস"], ["Kurti", "কুর্তি"], ["Dupatta", "ওড়না"]])],
      ["products", { ...t("New this season", "এই মৌসুমের নতুন"), ...nav("New", "নতুন"), source: "new", layout: "rail", count: 12 }],
      ["image_text", { heading: "", headingBn: "", text: "", textBn: "", sample: "craft", art: "thread" }],
      ["categories", { ...nav("Shop", "কিনুন"), style: "circle" }], ["gallery", { ...t("As worn", "যেমন দেখায়"), ...nav("Lookbook", "লুকবুক") }], ["products", { ...t("Loved by many", "সবার পছন্দ"), source: "best", count: 8 }], "testimonials", ["trust", { items: ["cod", "delivery", "returns"] }], "newsletter",
    ] },
  // ── food ──────────────────────────────────────────────────────────────────────────
  { key: "restaurant_menu", name: "Restaurant menu", nameBn: "রেস্তোরাঁর মেনু", description: "Your dishes with prices, ready to order, plus opening hours and table booking.", descriptionBn: "দামসহ আপনার খাবার, অর্ডারের জন্য তৈরি, সাথে সময় ও টেবিল বুকিং।", tier: "basic", fits: ["restaurant"], theme: "rosona", header: { ...selling, search: false },
    about: s => [`${s}: cooked fresh every day. Eat here, take away or order home.`, `${s}: প্রতিদিন তাজা রান্না। এখানে খান, নিয়ে যান বা বাসায় অর্ডার করুন।`],
    home: s => [
      hero("split", "plate", true, ["Hot from the kitchen, on your table", "রান্নাঘর থেকে গরম গরম, আপনার টেবিলে"], [`Order from ${s} for home, or keep a table for tonight.`, `${s} থেকে বাসায় অর্ডার করুন, বা আজ রাতের টেবিল রাখুন।`], ["See the menu", "মেনু দেখুন", "#menu"], ["Book a table", "টেবিল বুক করুন", "#enquiry"]),
      ["products", { ...t("People come back for these", "যা খেতে মানুষ আবার আসে"), source: "best", layout: "rail", count: 8 }],
      ["menu", { ...t("The menu", "মেনু"), ...nav("Menu", "মেনু") }],
      ["features", { ...t("Three ways to eat", "খাওয়ার তিন উপায়"), items: [i("utensils", "Eat here", "এখানে খান", "Book ahead on busy evenings.", "ব্যস্ত সন্ধ্যায় আগে বুক করুন।"), i("bag", "Take away", "নিয়ে যান", "Order now, pick it up hot.", "এখন অর্ডার করে গরম গরম নিয়ে যান।"), i("truck", "At home", "বাসায়", "Delivered around the area.", "আশেপাশের এলাকায় পৌঁছে দিই।")] }],
      ["gallery", { ...t("From our kitchen", "আমাদের রান্নাঘর থেকে"), ...nav("Photos", "ছবি") }], "testimonials",
      ["enquiry", { ...t("Book a table", "টেবিল বুক করুন"), ...nav("Book a table", "টেবিল বুকিং"), text: "Tell us how many people. We'll call to confirm.", textBn: "কয়জন আসবেন জানান। নিশ্চিত করতে আমরা ফোন করব।", topics: "2 people\n4 people\n6 to 10 people\nA party or event", topicsBn: "২ জন\n৪ জন\n৬ থেকে ১০ জন\nপার্টি বা অনুষ্ঠান", date: true, dateLabel: "Which day?", dateLabelBn: "কোন দিন?" }], ["visit", nav("Find us", "ঠিকানা")],
    ] },
  { key: "cafe_story", name: "Café & bakery", nameBn: "ক্যাফে ও বেকারি", description: "A warm opening, your story, the day's menu and party orders.", descriptionBn: "উষ্ণ শুরু, আপনার গল্প, দিনের মেনু ও পার্টির অর্ডার।", tier: "premium", fits: ["restaurant"], theme: "adda", header: { ...selling, search: false },
    about: s => [`${s}: coffee, cake and a chair that's yours for as long as you like.`, `${s}: কফি, কেক আর যতক্ষণ খুশি বসার জায়গা।`],
    home: s => [
      hero("center", "cup", false, ["Stay for one more cup", "আরেক কাপ হয়ে যাক"], [`Coffee, cake and slow afternoons at ${s}.`, `${s}-এ কফি, কেক আর ধীর বিকেল।`], ["See the menu", "মেনু দেখুন", "#menu"], ["Order a cake", "কেক অর্ডার করুন", "#enquiry"]),
      ["marquee", words([["Baked this morning", "আজ সকালে বেক করা"], ["Beans roasted weekly", "প্রতি সপ্তাহে রোস্ট করা বিন"], ["Open late on weekends", "ছুটির দিনে রাত পর্যন্ত"]])],
      ["image_text", { heading: "", headingBn: "", text: "", textBn: "", sample: "story", art: "cup" }],
      ["menu", { ...t("Today's menu", "আজকের মেনু"), ...nav("Menu", "মেনু") }], ["gallery", nav("Photos", "ছবি")], "testimonials",
      ["enquiry", { ...t("Order a cake or book the place", "কেক অর্ডার বা জায়গা বুকিং"), ...nav("Orders", "অর্ডার"), topics: "Birthday cake\nOffice order\nBook the place", topicsBn: "জন্মদিনের কেক\nঅফিসের অর্ডার\nজায়গা বুকিং", date: true }], ["visit", nav("Find us", "ঠিকানা")],
    ] },
  // ── electronics ───────────────────────────────────────────────────────────────────
  { key: "gadget_launch", name: "Gadget launch", nameBn: "গ্যাজেট লঞ্চ", description: "A dark stage for this week's big product, then specs, deals and brands.", descriptionBn: "এ সপ্তাহের বড় পণ্যের জন্য গাঢ় মঞ্চ, তারপর ফিচার, অফার ও ব্র্যান্ড।", tier: "premium", fits: ["electronics"], theme: "volt", header: { cart: true, menu: "own", action: null },
    home: () => [
      hero("stage", "device", true, ["The new one is here", "নতুনটি চলে এসেছে"], ["Official warranty, checked in front of you, delivered across Bangladesh.", "অফিসিয়াল ওয়ারেন্টি, আপনার সামনে পরীক্ষা, সারা বাংলাদেশে ডেলিভারি।"], ["Shop now", "এখনই কিনুন", "products"], ["See deals", "অফার দেখুন", "#flash_sale"]),
      ["products", { ...t("Just landed", "সদ্য এসেছে"), source: "new", layout: "rail", count: 12 }], "flash_sale",
      ["features", { ...t("Why buy it from us", "আমাদের থেকে কেন নেবেন"), tone: "dark", items: [i("shield", "Official warranty", "অফিসিয়াল ওয়ারেন্টি", "Claim it at our counter, we deal with the brand.", "আমাদের কাউন্টারে দিন, ব্র্যান্ডের সাথে কথা আমরা বলব।"), i("eye", "Open it before you pay", "খুলে দেখে টাকা দিন", "Check the box, the IMEI and the screen.", "বক্স, IMEI ও স্ক্রিন দেখে নিন।"), i("chat", "Help after you buy", "কেনার পরেও সহায়তা", "Set-up and questions on WhatsApp.", "হোয়াটসঅ্যাপে সেটআপ ও প্রশ্নের উত্তর।")] }],
      "categories", ["products", { ...t("Best sellers", "বেশি বিক্রিত"), source: "best" }], "brands", "testimonials", "trust", "whatsapp",
    ] },
  // ── software ──────────────────────────────────────────────────────────────────────
  { key: "software_company", name: "Software & IT company", nameBn: "সফটওয়্যার ও আইটি কোম্পানি", description: "Services, past work, how you deliver, and a project request form.", descriptionBn: "সেবা, আগের কাজ, কাজের ধরন ও প্রজেক্ট জমা দেওয়ার ফর্ম।", tier: "basic", fits: ["software"], theme: "kernel",
    header: contact("Start a project", "প্রজেক্ট শুরু করুন"), about: s => [`${s}: software, websites and support for businesses in Bangladesh.`, `${s}: বাংলাদেশের ব্যবসার জন্য সফটওয়্যার, ওয়েবসাইট ও সাপোর্ট।`],
    home: s => [
      hero("split", "code", true, ["Software that fits how you work", "আপনার কাজের সাথে মানানসই সফটওয়্যার"], [`${s} builds and looks after websites, apps and business systems.`, `${s} ওয়েবসাইট, অ্যাপ ও ব্যবসার সিস্টেম বানায় ও দেখাশোনা করে।`], ["Start a project", "প্রজেক্ট শুরু করুন", "#enquiry"], ["See our work", "আমাদের কাজ দেখুন", "#listings"]),
      ["features", { ...t("What we build", "আমরা যা বানাই"), ...nav("Services", "সেবা"), items: [i("globe", "Websites", "ওয়েবসাইট", "Fast, easy to edit, ready for Google.", "দ্রুত, সহজে বদলানো যায়, গুগলের জন্য তৈরি।"), i("phone", "Mobile apps", "মোবাইল অ্যাপ", "Android and iPhone from one team.", "এক টিম থেকেই অ্যান্ড্রয়েড ও আইফোন।"), i("database", "Business systems", "ব্যবসার সিস্টেম", "Stock, accounts and HR made for your rules.", "আপনার নিয়মে স্টক, হিসাব ও এইচআর।"), i("cloud", "Hosting and support", "হোস্টিং ও সাপোর্ট", "Backups, updates and a person who answers.", "ব্যাকআপ, আপডেট ও ফোন ধরার মানুষ।")] }],
      ["listings", { ...t("Recent work", "সাম্প্রতিক কাজ"), ...nav("Work", "কাজ"), sample: "work", ask: "I want something like this", askBn: "এমন কিছু চাই" }], "stats",
      ["steps", { ...t("How a project runs", "প্রজেক্ট যেভাবে এগোয়"), ...nav("How we work", "কাজের ধরন"), items: [q("We listen", "আমরা শুনি", "A free call about the problem, not the technology.", "প্রযুক্তি নয়, সমস্যা নিয়ে ফ্রি আলাপ।"), q("You get a plan and a price", "প্ল্যান ও দাম পান", "Written down, so nothing surprises you later.", "লিখিত, যাতে পরে অবাক হতে না হয়।"), q("We show it every week", "প্রতি সপ্তাহে দেখাই", "You try it and we change it.", "আপনি চালিয়ে দেখেন, আমরা বদলাই।"), q("We stay after launch", "চালুর পরেও থাকি", "Fixes, training and updates.", "ঠিক করা, ট্রেনিং ও আপডেট।")] }],
      "testimonials", "faq", ["enquiry", { ...t("Tell us about your project", "আপনার প্রজেক্টের কথা বলুন"), ...nav("Contact", "যোগাযোগ"), topics: "Website\nMobile app\nBusiness software\nSomething else", topicsBn: "ওয়েবসাইট\nমোবাইল অ্যাপ\nব্যবসার সফটওয়্যার\nঅন্য কিছু" }], "visit",
    ] },
  { key: "app_launch", name: "App or SaaS", nameBn: "অ্যাপ বা SaaS", description: "One promise, what it does, packages with prices and answers to doubts.", descriptionBn: "একটি কথা, কী করে, দামসহ প্যাকেজ ও প্রশ্নের উত্তর।", tier: "premium", fits: ["software"], theme: "orbit",
    header: contact("Get started", "শুরু করুন", "#pricing"), about: s => [`${s}: less paperwork, more time for the real work.`, `${s}: কাগজের কাজ কম, আসল কাজে বেশি সময়।`],
    home: s => [
      hero("center", "orbit", true, ["The work you repeat every day, done by itself", "প্রতিদিনের একই কাজ, হয়ে যাক নিজে নিজে"], [`${s} takes the routine off your desk.`, `${s} রুটিন কাজ আপনার টেবিল থেকে সরিয়ে দেয়।`], ["See the packages", "প্যাকেজ দেখুন", "#pricing"], ["Ask for a demo", "ডেমো চাই", "#enquiry"]),
      "stats", ["features", { ...t("What it takes care of", "যা সামলে নেয়"), ...nav("Features", "ফিচার"), items: [i("zap", "Set up in an afternoon", "এক বিকেলেই চালু", "No installation, works in the browser.", "ইনস্টল লাগে না, ব্রাউজারেই চলে।"), i("phone", "Works on any phone", "যেকোনো ফোনে চলে", "Light enough for a slow connection.", "ধীর ইন্টারনেটেও চলে।"), i("lock", "Your data stays yours", "ডেটা আপনারই", "Download it or delete it when you want.", "যখন খুশি নামান বা মুছুন।")] }],
      ["image_text", { heading: "", headingBn: "", text: "", textBn: "", sample: "product", art: "code", layout: "right" }],
      ["pricing", nav("Prices", "দাম")], "testimonials", ["faq", { ...nav("Questions", "প্রশ্ন"), items: [q("Can I try it first?", "আগে চালিয়ে দেখা যাবে?", "Ask for a demo and we'll show you around.", "ডেমো চান, আমরা ঘুরিয়ে দেখাব।"), q("What if I stop?", "বন্ধ করলে কী হবে?", "Take your data with you. Nothing is locked in.", "ডেটা নিয়ে যান। কিছুই আটকে থাকে না।")] }],
      ["enquiry", { ...t("Ask for a demo", "ডেমো চাই"), ...nav("Demo", "ডেমো") }],
    ] },
  // ── beauty ────────────────────────────────────────────────────────────────────────
  { key: "salon", name: "Salon & parlour", nameBn: "স্যালন ও পার্লার", description: "Services with prices, photos of your work and appointment booking.", descriptionBn: "দামসহ সেবা, আপনার কাজের ছবি ও অ্যাপয়েন্টমেন্ট বুকিং।", tier: "basic", fits: ["beauty"], theme: "rup",
    header: contact("Book a time", "সময় বুক করুন"), about: s => [`${s}: hair, skin and bridal looks by appointment.`, `${s}: অ্যাপয়েন্টমেন্টে চুল, ত্বক ও বউ সাজ।`],
    home: s => [
      hero("split", "bloom", false, ["An hour that's only yours", "একটি ঘণ্টা শুধু আপনার"], [`Hair, skin and bridal looks at ${s}. Book a time and come straight to the chair.`, `${s}-এ চুল, ত্বক ও বউ সাজ। সময় বুক করে সরাসরি চেয়ারে বসুন।`], ["Book a time", "সময় বুক করুন", "#enquiry"], ["See the prices", "দাম দেখুন", "#pricing"]),
      ["features", { ...t("What we do", "আমরা যা করি"), ...nav("Services", "সেবা"), items: [i("scissors", "Hair", "চুল", "Cut, colour, keratin and care.", "কাট, রং, কেরাটিন ও যত্ন।"), i("sparkle", "Skin", "ত্বক", "Facials chosen for your skin.", "আপনার ত্বক বুঝে ফেসিয়াল।"), i("heart", "Bridal", "বউ সাজ", "A trial before the day itself.", "মূল দিনের আগে ট্রায়াল।")] }],
      ["pricing", { ...t("Prices", "দামের তালিকা"), ...nav("Prices", "দাম"), sample: "service", button: "Book this", buttonBn: "এটি বুক করুন" }], ["gallery", { ...t("Our work", "আমাদের কাজ"), ...nav("Photos", "ছবি") }], "testimonials",
      ["enquiry", { ...t("Book a time", "সময় বুক করুন"), ...nav("Book", "বুকিং"), text: "Choose a day. We'll call to fix the hour.", textBn: "দিন বাছুন। ঘণ্টা ঠিক করতে আমরা ফোন করব।", topics: "Hair\nSkin\nBridal\nNot sure yet", topicsBn: "চুল\nত্বক\nবউ সাজ\nএখনো ঠিক করিনি", date: true }], ["visit", nav("Find us", "ঠিকানা")],
    ] },
  { key: "skincare", name: "Skincare brand", nameBn: "স্কিনকেয়ার ব্র্যান্ড", description: "A quiet page about what's inside, the range, and honest answers.", descriptionBn: "ভেতরে কী আছে, সব পণ্য ও সৎ উত্তর নিয়ে শান্ত একটি পাতা।", tier: "premium", fits: ["beauty"], theme: "nirjash", header: selling,
    home: () => [
      hero("split", "bloom", false, ["Fewer things, better for your skin", "কম জিনিস, ত্বকের জন্য ভালো"], ["Small batches, with everything inside written on the front.", "ছোট ব্যাচে তৈরি, ভেতরের সব উপাদান সামনেই লেখা।"], ["Shop the range", "সব পণ্য দেখুন", "#products"]),
      ["features", { ...t("What goes in, and what doesn't", "যা থাকে, যা থাকে না"), ...nav("Ingredients", "উপাদান"), sample: "ingredient" }],
      ["products", { ...t("The range", "সব পণ্য"), ...nav("Shop", "কিনুন") }], ["image_text", { heading: "", headingBn: "", text: "", textBn: "", sample: "routine", art: "bloom", layout: "right" }],
      "testimonials", ["faq", { ...nav("Questions", "প্রশ্ন"), items: [q("Is it safe for sensitive skin?", "সংবেদনশীল ত্বকে নিরাপদ?", "Try a little on your wrist first and wait a day. Message us if you're unsure.", "আগে কবজিতে একটু লাগিয়ে এক দিন দেখুন। সন্দেহ থাকলে লিখুন।")] }], ["trust", { items: ["cod", "delivery", "returns"] }], "newsletter",
    ] },
  // ── furniture ─────────────────────────────────────────────────────────────────────
  { key: "furniture", name: "Furniture & home", nameBn: "আসবাব ও গৃহসজ্জা", description: "Shop by room, best pieces, made-to-order requests and the workshop.", descriptionBn: "ঘর অনুযায়ী কেনাকাটা, সেরা আসবাব ও অর্ডার দিয়ে বানানো।", tier: "basic", fits: ["furniture"], theme: "ghor", header: { ...selling, action: { label: "Made to order", labelBn: "অর্ডার দিয়ে বানান", href: "#enquiry" } },
    home: () => [
      hero("split", "room", false, ["Furniture that outlives the trend", "চলতি ফ্যাশনের চেয়ে টেকসই আসবাব"], ["Solid pieces for real homes, delivered and fitted.", "আসল ঘরের জন্য মজবুত আসবাব, পৌঁছে দিয়ে বসিয়ে দিই।"], ["Shop furniture", "আসবাব দেখুন", "#products"], ["Have it made", "বানিয়ে নিন", "#enquiry"]),
      ["categories", { ...t("Shop by room", "ঘর অনুযায়ী"), ...nav("Rooms", "ঘর") }], ["products", { ...t("Pieces people choose", "যা সবাই নেন"), ...nav("Furniture", "আসবাব"), source: "best" }],
      ["steps", { ...t("Made to order", "অর্ডার দিয়ে বানানো"), items: [q("Send a photo or a sketch", "ছবি বা নকশা পাঠান", "And the size of the space.", "আর জায়গার মাপ।"), q("Choose wood and finish", "কাঠ ও ফিনিশ বাছুন", "We show you samples.", "আমরা নমুনা দেখাই।"), q("We make and fit it", "বানিয়ে বসিয়ে দিই", "You pay the rest at home.", "বাকি টাকা বাসায় দেবেন।")] }],
      ["products", { ...t("New in", "নতুন এসেছে"), source: "new", layout: "rail" }], "gallery", "testimonials", ["enquiry", { ...t("Have it made", "বানিয়ে নিন"), ...nav("Made to order", "অর্ডার দিয়ে"), topics: "Bed\nWardrobe\nSofa\nTable\nKitchen cabinet", topicsBn: "খাট\nওয়ারড্রোব\nসোফা\nটেবিল\nকিচেন কেবিনেট" }], ["visit", { ...t("See it at the showroom", "শোরুমে এসে দেখুন"), ...nav("Showroom", "শোরুম") }],
    ] },
  // ── grocery ───────────────────────────────────────────────────────────────────────
  { key: "organic", name: "Fresh & organic", nameBn: "তাজা ও অর্গানিক", description: "Where the food comes from, today's picks and weekly baskets.", descriptionBn: "খাবার কোথা থেকে আসে, আজকের বাছাই ও সাপ্তাহিক ঝুড়ি।", tier: "premium", fits: ["grocery"], theme: "shobuj", header: { ...selling, search: true },
    home: () => [
      hero("split", "basket", false, ["From the field this morning", "আজ সকালেই মাঠ থেকে"], ["Vegetables, fruit and pantry goods from growers we know.", "চেনা চাষিদের কাছ থেকে সবজি, ফল ও নিত্যপণ্য।"], ["Shop today's picks", "আজকের বাছাই দেখুন", "#products"]),
      ["categories", { ...nav("Categories", "ক্যাটাগরি"), columns: 6, style: "circle" }], ["products", { ...t("Today's picks", "আজকের বাছাই"), ...nav("Today", "আজ"), count: 10 }],
      ["features", { ...t("How we choose", "যেভাবে বাছাই করি"), ...nav("How we choose", "আমাদের বাছাই"), tone: "tint", items: [i("leaf", "We know the grower", "চাষিকে চিনি", "Ask us where anything was grown.", "কোনটি কোথায় ফলেছে, জিজ্ঞেস করুন।"), i("clock", "Picked, then packed", "তুলেই প্যাকেট", "Same day wherever we can.", "যেখানে সম্ভব সেদিনই।"), i("rotateCcw", "Not fresh? Say so", "তাজা না লাগলে জানান", "Tell us at the door and we'll sort it out.", "দরজাতেই জানান, আমরা ব্যবস্থা নেব।")] }],
      "flash_sale", ["products", { ...t("Back in the kitchen", "রান্নাঘরে আবার"), source: "best", layout: "rail", count: 12 }], "testimonials", "trust", "whatsapp",
    ] },
  // ── clinic ────────────────────────────────────────────────────────────────────────
  { key: "clinic", name: "Clinic & doctors", nameBn: "ক্লিনিক ও ডাক্তার", description: "Doctors with their hours, services, and appointment requests.", descriptionBn: "ডাক্তার ও তাদের সময়, সেবা ও অ্যাপয়েন্টমেন্টের অনুরোধ।", tier: "basic", fits: ["clinic"], theme: "arogyo",
    header: contact("Get an appointment", "অ্যাপয়েন্টমেন্ট নিন"), about: s => [`${s}: doctors, tests and answers under one roof.`, `${s}: এক ছাদের নিচে ডাক্তার, পরীক্ষা ও উত্তর।`],
    home: s => [
      hero("split", "pulse", false, ["See a doctor without the long wait", "লম্বা অপেক্ষা ছাড়াই ডাক্তার দেখান"], [`Ask ${s} for a time. We call back with a serial number.`, `${s}-এ সময় চান। সিরিয়াল নম্বরসহ আমরা ফোন করব।`], ["Get an appointment", "অ্যাপয়েন্টমেন্ট নিন", "#enquiry"], ["Our doctors", "আমাদের ডাক্তার", "#listings"]),
      ["listings", { ...t("Our doctors", "আমাদের ডাক্তার"), ...nav("Doctors", "ডাক্তার"), sample: "doctor", layout: "people", ask: "Get a serial", askBn: "সিরিয়াল নিন" }],
      ["features", { ...t("What you can have done here", "এখানে যা করাতে পারবেন"), ...nav("Services", "সেবা"), items: [i("activity", "Doctor's visit", "ডাক্তার দেখানো", "By serial, morning and evening.", "সিরিয়ালে, সকাল ও সন্ধ্যায়।"), i("search", "Tests", "পরীক্ষা", "Blood, X-ray and ultrasound.", "রক্ত, এক্স-রে ও আল্ট্রাসনো।"), i("phone", "Reports on your phone", "ফোনে রিপোর্ট", "No second trip to collect them.", "নিতে আবার আসতে হবে না।")] }],
      ["pricing", { ...t("Health check packages", "হেলথ চেকআপ প্যাকেজ"), ...nav("Packages", "প্যাকেজ"), sample: "service" }],
      ["steps", { ...t("Your visit", "যেভাবে দেখাবেন"), items: [q("Ask for a time", "সময় চান", "Online or by phone.", "অনলাইনে বা ফোনে।"), q("Come with your papers", "কাগজ নিয়ে আসুন", "Old prescriptions and reports.", "আগের প্রেসক্রিপশন ও রিপোর্ট।"), q("See the doctor", "ডাক্তার দেখান", "Your serial is shown on the screen.", "পর্দায় আপনার সিরিয়াল দেখাবে।")] }],
      "faq", ["enquiry", { ...t("Get an appointment", "অ্যাপয়েন্টমেন্ট নিন"), ...nav("Appointment", "অ্যাপয়েন্টমেন্ট"), text: "For an emergency, please phone instead of writing here.", textBn: "জরুরি হলে এখানে না লিখে ফোন করুন।", date: true }], ["visit", nav("Find us", "ঠিকানা")],
    ] },
  // ── education ─────────────────────────────────────────────────────────────────────
  { key: "coaching", name: "Coaching & courses", nameBn: "কোচিং ও কোর্স", description: "Batches with fees, teachers, results and admission requests.", descriptionBn: "ফি-সহ ব্যাচ, শিক্ষক, ফলাফল ও ভর্তির অনুরোধ।", tier: "basic", fits: ["education"], theme: "pathshala",
    header: contact("Admission", "ভর্তি"), about: s => [`${s}: small batches and teachers who know every name.`, `${s}: ছোট ব্যাচ, আর প্রত্যেকের নাম জানা শিক্ষক।`],
    home: s => [
      hero("split", "letters", true, ["Understand it once, remember it for the exam", "একবার বুঝুন, পরীক্ষায় মনে থাকবে"], [`New batches at ${s}. Come and meet the teachers before you decide.`, `${s}-এ নতুন ব্যাচ। ভর্তির আগে শিক্ষকদের সাথে কথা বলুন।`], ["See the batches", "ব্যাচ দেখুন", "#listings"], ["Ask about admission", "ভর্তির কথা জানুন", "#enquiry"]),
      ["listings", { ...t("Batches starting soon", "শিগগির শুরু হচ্ছে"), ...nav("Courses", "কোর্স"), sample: "course", ask: "I want to join", askBn: "ভর্তি হতে চাই" }], "stats",
      ["features", { ...t("How we teach", "যেভাবে পড়াই"), ...nav("How we teach", "পড়ানোর ধরন"), items: [i("customers", "Small batches", "ছোট ব্যাচ", "Everyone gets asked a question.", "সবাইকে প্রশ্ন করা হয়।"), i("orders", "A test every week", "প্রতি সপ্তাহে পরীক্ষা", "So nobody finds out too late.", "যাতে দেরিতে জানতে না হয়।"), i("play", "Missed a class?", "ক্লাস মিস?", "Catch up before the next one.", "পরেরটির আগেই বুঝে নিন।")] }],
      "testimonials", ["faq", { ...nav("Questions", "প্রশ্ন"), items: [q("Can I try a class first?", "আগে একটি ক্লাস করা যাবে?", "Ask us, and we'll tell you which class you can sit in.", "আমাদের জানান, কোন ক্লাসে বসতে পারবেন বলে দেব।"), q("Can the fee be paid monthly?", "মাসে মাসে ফি দেওয়া যাবে?", "Ask about the dates when you join.", "ভর্তির সময় তারিখ জেনে নিন।")] }],
      ["enquiry", { ...t("Ask about admission", "ভর্তির কথা জানুন"), ...nav("Admission", "ভর্তি"), topics: "Class 6 to 8\nSSC\nHSC\nUniversity admission\nSkills course", topicsBn: "৬ষ্ঠ থেকে ৮ম\nএসএসসি\nএইচএসসি\nবিশ্ববিদ্যালয় ভর্তি\nদক্ষতা কোর্স" }], "visit",
    ] },
  // ── travel ────────────────────────────────────────────────────────────────────────
  { key: "tours", name: "Tours & travel", nameBn: "ট্যুর ও ট্রাভেল", description: "Trips with dates and prices, what's included, and seat booking.", descriptionBn: "তারিখ ও দামসহ ট্যুর, কী কী থাকছে ও সিট বুকিং।", tier: "basic", fits: ["travel"], theme: "jatra",
    header: contact("Book a seat", "সিট বুক করুন"), about: s => [`${s}: trips across Bangladesh and beyond, with tickets and stays arranged.`, `${s}: দেশে ও দেশের বাইরে ট্যুর, টিকিট ও থাকার ব্যবস্থাসহ।`],
    home: s => [
      hero("stage", "route", true, ["Friday is closer than you think", "শুক্রবার বেশি দূরে নয়"], [`Sylhet, Sajek, Cox's Bazar or abroad: ${s} arranges the ride, the room and the meals.`, `সিলেট, সাজেক, কক্সবাজার বা বিদেশ: গাড়ি, রুম ও খাবারের ব্যবস্থা করে ${s}।`], ["See the trips", "ট্যুর দেখুন", "#listings"], ["Plan my own", "নিজের মতো প্ল্যান", "#enquiry"]),
      ["listings", { ...t("Upcoming trips", "সামনের ট্যুর"), ...nav("Trips", "ট্যুর"), sample: "tour", ask: "Book a seat", askBn: "সিট বুক করুন" }],
      ["features", { ...t("What we arrange", "যা যা ব্যবস্থা করি"), ...nav("Services", "সেবা"), items: [i("plane", "Air tickets", "বিমান টিকিট", "Local and international.", "দেশি ও আন্তর্জাতিক।"), i("orders", "Visa papers", "ভিসার কাগজ", "We check the file before you submit.", "জমা দেওয়ার আগে ফাইল দেখে দিই।"), i("home", "Hotels and resorts", "হোটেল ও রিসোর্ট", "Matched to your budget.", "আপনার বাজেট অনুযায়ী।")] }],
      ["gallery", { ...t("From past trips", "আগের ট্যুর থেকে"), ...nav("Photos", "ছবি") }], "testimonials", ["faq", { items: [q("What if I have to cancel?", "বাতিল করতে হলে?", "Tell us early. Tickets and hotels have their own rules and we'll explain them before you pay.", "আগে জানান। টিকিট ও হোটেলের নিজস্ব নিয়ম আছে, টাকা দেওয়ার আগেই বুঝিয়ে দেব।")] }],
      ["enquiry", { ...t("Book or plan a trip", "বুক করুন বা প্ল্যান করুন"), ...nav("Booking", "বুকিং"), topics: "Group tour\nFamily trip\nAir ticket\nVisa", topicsBn: "গ্রুপ ট্যুর\nপারিবারিক ট্যুর\nবিমান টিকিট\nভিসা", date: true, dateLabel: "When do you want to go?", dateLabelBn: "কবে যেতে চান?" }], "visit",
    ] },
  // ── construction & services ───────────────────────────────────────────────────────
  { key: "contractor", name: "Construction & repair", nameBn: "নির্মাণ ও মেরামত", description: "Services, finished projects, how you price, and a free visit request.", descriptionBn: "সেবা, শেষ করা কাজ, দাম যেভাবে হয় ও ফ্রি ভিজিটের অনুরোধ।", tier: "basic", fits: ["services"], theme: "karigor",
    header: contact("Ask for a price", "দাম জানুন"), about: s => [`${s}: building, interior and repair work with a written estimate.`, `${s}: লিখিত এস্টিমেটসহ নির্মাণ, ইন্টেরিয়র ও মেরামত।`],
    home: s => [
      hero("split", "blueprint", true, ["Measured twice, built once", "দুবার মাপি, একবার বানাই"], [`${s} builds, fits and repairs, with the price written down before work starts.`, `${s} বানায়, বসায় ও মেরামত করে। কাজ শুরুর আগেই দাম লিখিত।`], ["Ask for a price", "দাম জানুন", "#enquiry"], ["See our work", "আমাদের কাজ দেখুন", "#listings"]),
      ["features", { ...t("Work we take on", "যেসব কাজ করি"), ...nav("Services", "সেবা"), items: [i("building", "Building", "নির্মাণ", "From foundation to roof.", "ভিত্তি থেকে ছাদ।"), i("lamp", "Interior", "ইন্টেরিয়র", "Homes, offices and shops.", "বাসা, অফিস ও দোকান।"), i("zap", "Electric and plumbing", "ইলেকট্রিক ও প্লাম্বিং", "New lines and repairs.", "নতুন লাইন ও মেরামত।"), i("tool", "Servicing", "সার্ভিসিং", "AC, lift and generator.", "এসি, লিফট ও জেনারেটর।")] }],
      ["listings", { ...t("Finished projects", "শেষ করা কাজ"), ...nav("Projects", "প্রজেক্ট"), sample: "work", ask: "I need this too", askBn: "আমারও দরকার" }], "stats",
      ["steps", { ...t("How it goes", "কাজ যেভাবে হয়"), items: [q("We come and measure", "এসে মাপ নিই", "And look at the job together with you.", "আর আপনার সাথে কাজটি দেখে নিই।"), q("You get a written estimate", "লিখিত এস্টিমেট পান", "Materials and labour shown apart.", "মালামাল ও মজুরি আলাদা দেখানো।"), q("We finish and hand over", "শেষ করে বুঝিয়ে দিই", "You check it with us before the last payment.", "শেষ পেমেন্টের আগে একসাথে দেখে নেন।")] }],
      "testimonials", ["enquiry", { ...t("Ask for a price", "দাম জানুন"), ...nav("Contact", "যোগাযোগ"), text: "Say what and where. We'll call to fix a visit.", textBn: "কী কাজ, কোথায় জানান। ভিজিট ঠিক করতে ফোন করব।", date: true }], "visit",
    ] },
  // ── jewellery ─────────────────────────────────────────────────────────────────────
  { key: "jewellery", name: "Jewellery house", nameBn: "জুয়েলারি", description: "A glowing opening, collections, custom orders and the showroom.", descriptionBn: "ঝলমলে শুরু, কালেকশন, নিজের নকশার অর্ডার ও শোরুম।", tier: "premium", fits: ["jewellery"], theme: "alankar", header: { ...selling, action: { label: "Custom design", labelBn: "নিজের নকশা", href: "#enquiry" } },
    home: () => [
      hero("stage", "gem", true, ["Worn once, handed down after", "একবার পরা, তারপর হাতে হাতে"], ["Gold, silver and stone, weighed and written on your receipt.", "সোনা, রুপা ও পাথর, ওজন করে রসিদে লেখা।"], ["See the collection", "কালেকশন দেখুন", "#products"], ["Have it designed", "নকশা করান", "#enquiry"]),
      ["products", { ...t("The collection", "কালেকশন"), ...nav("Collection", "কালেকশন"), layout: "rail", count: 12 }], ["categories", { ...nav("Pieces", "গহনা"), style: "circle" }],
      ["features", { ...t("Before you buy gold from anyone", "যার কাছ থেকেই সোনা কিনুন"), items: [i("search", "Ask for the hallmark", "হলমার্ক দেখুন", "See the stamp under a lens yourself.", "লেন্সের নিচে সিলটি নিজে দেখুন।"), i("receipt", "See making charge apart", "মজুরি আলাদা দেখুন", "Metal, stone and work on separate lines.", "ধাতু, পাথর ও মজুরি আলাদা লাইনে।"), i("rotateCcw", "Know the exchange rule", "বদলের নিয়ম জানুন", "Before you pay, not after.", "টাকা দেওয়ার আগেই, পরে নয়।")] }],
      ["gallery", nav("Photos", "ছবি")], "testimonials", ["enquiry", { ...t("Have it designed", "নিজের নকশায় বানান"), ...nav("Custom", "নিজের নকশা"), topics: "Bridal set\nRing\nNecklace\nRepair or polish", topicsBn: "বউয়ের সেট\nআংটি\nহার\nমেরামত বা পলিশ" }], ["visit", nav("Showroom", "শোরুম")],
    ] },
  // ── studios ───────────────────────────────────────────────────────────────────────
  { key: "studio", name: "Agency & studio", nameBn: "এজেন্সি ও স্টুডিও", description: "Very large type, your work in pictures and a short brief form.", descriptionBn: "খুব বড় লেখা, ছবিতে আপনার কাজ ও ছোট ব্রিফ ফর্ম।", tier: "premium", fits: ["software", "services", "beauty"], theme: "canvas",
    header: contact("Send a brief", "ব্রিফ পাঠান"), about: s => [`${s}: design, photo and film for brands that want to be remembered.`, `${s}: মনে থাকার মতো ব্র্যান্ডের জন্য ডিজাইন, ছবি ও ভিডিও।`],
    home: s => [
      hero("center", "frames", false, ["We make things people stop for", "যা দেখে মানুষ থামে, আমরা তা-ই বানাই"], [`${s} does design, photography and film.`, `${s} করে ডিজাইন, ফটোগ্রাফি ও ভিডিও।`], ["See the work", "কাজ দেখুন", "#listings"], ["Send a brief", "ব্রিফ পাঠান", "#enquiry"]),
      ["marquee", words([["Branding", "ব্র্যান্ডিং"], ["Photography", "ফটোগ্রাফি"], ["Film", "ভিডিও"], ["Packaging", "প্যাকেজিং"], ["Social media", "সোশ্যাল মিডিয়া"]])],
      ["listings", { ...t("Selected work", "বাছাই করা কাজ"), ...nav("Work", "কাজ"), sample: "work", layout: "wide", ask: "Start something like this", askBn: "এমন কিছু শুরু করি" }], ["features", { ...t("What you can ask for", "যা চাইতে পারেন"), ...nav("Services", "সেবা"), items: [i("layers", "Brand identity", "ব্র্যান্ড পরিচয়", "Name, logo and the rules to use them.", "নাম, লোগো ও ব্যবহারের নিয়ম।"), i("camera", "Photo and film", "ছবি ও ভিডিও", "Products, people and places.", "পণ্য, মানুষ ও জায়গা।"), i("send", "Campaigns", "ক্যাম্পেইন", "From idea to posting.", "আইডিয়া থেকে পোস্ট পর্যন্ত।")] }],
      "stats", "gallery", "testimonials", ["enquiry", { ...t("Send a brief", "ব্রিফ পাঠান"), ...nav("Contact", "যোগাযোগ"), text: "What is it, who is it for, and when do you need it?", textBn: "কী কাজ, কার জন্য, কবে দরকার?", date: true, dateLabel: "When do you need it?", dateLabelBn: "কবে দরকার?" }],
    ] },
] satisfies Make[]).map(make);
