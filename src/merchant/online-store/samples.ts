// Examples for sections a shop hasn't filled in yet. Only the theme editor's preview uses them, with a label that says
// so: they never reach the website. Names and prices are plainly made up.
import type { SectionInstance, SectionItem } from "@devengine/core/storefront";

const it = (name: string, nameBn: string, text: string, textBn: string, o: Partial<SectionItem> = {}): SectionItem => ({ name, nameBn, text, textBn, ...o });
/** Quiet tiles where the shop's photos will be. */
const photo = (n: number) => {
  const tones = ["8fa3ad,c9d4d9", "b39b84,e2d5c7", "7f9a86,cbdacf", "a58a98,dccdd5", "8d93b0,d0d3e2", "b5a36f,e6dcc0", "7c9aa0,c8d9dc"], [a, b] = tones[n % tones.length].split(",");
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice"><rect width="400" height="300" fill="#${b}"/><circle cx="${90 + (n * 67) % 240}" cy="90" r="38" fill="#fff" opacity=".7"/><path d="M0 300V${210 - (n * 31) % 60}L130 ${130 + (n * 23) % 50}l90 70 80-60 100 80v80z" fill="#${a}"/></svg>`)}`;
};
const LISTINGS: Record<string, SectionItem[]> = {
  flat: [it("Flat in your area", "আপনার এলাকার ফ্ল্যাট", "1,450 sft · 3 bed · 3 bath\n5th floor, south facing", "১,৪৫০ বর্গফুট · ৩ বেড · ৩ বাথ\n৫ম তলা, দক্ষিণমুখী", { price: "৳ 00 lakh", tag: "Ready", icon: "building" }), it("Plot for a house", "বাড়ির জন্য প্লট", "5 katha · 40 ft road", "৫ কাঠা · ৪০ ফুট রাস্তা", { price: "৳ 00 lakh per katha", icon: "mapPin" }), it("Shop space for rent", "ভাড়ার দোকান", "320 sft · ground floor", "৩২০ বর্গফুট · নিচতলা", { price: "৳ 00,000 a month", tag: "Rent", icon: "store" })],
  plan: [it("Type A", "টাইপ এ", "1,650 sft · 3 bed · 2 verandas", "১,৬৫০ বর্গফুট · ৩ বেড · ২ বারান্দা", { icon: "grid" }), it("Type B", "টাইপ বি", "1,380 sft · 3 bed", "১,৩৮০ বর্গফুট · ৩ বেড", { icon: "grid" }), it("Type C", "টাইপ সি", "2,200 sft · duplex", "২,২০০ বর্গফুট · ডুপ্লেক্স", { icon: "grid", tag: "Few left" })],
  work: [it("Your best project", "আপনার সেরা কাজ", "Who it was for and what changed after.", "কার জন্য করা, আর পরে কী বদলেছে।", { icon: "layers" }), it("A second one", "আরেকটি কাজ", "One picture and one honest line are enough.", "একটি ছবি আর একটি সত্যি লাইনই যথেষ্ট।", { icon: "globe" }), it("Something different", "একটু আলাদা কিছু", "Show the range of what you do.", "আপনি কত রকম কাজ করেন দেখান।", { icon: "phone" }), it("The newest", "সবচেয়ে নতুন", "Keep this list fresh.", "তালিকাটি নতুন রাখুন।", { icon: "camera" })],
  doctor: [it("Dr. Name", "ডা. নাম", "Medicine\nSat to Wed, 5 to 9 pm", "মেডিসিন\nশনি থেকে বুধ, বিকেল ৫টা–রাত ৯টা", { icon: "user" }), it("Dr. Name", "ডা. নাম", "Gynaecology\nSun and Tue, 4 to 8 pm", "গাইনি\nরবি ও মঙ্গল, বিকেল ৪টা–রাত ৮টা", { icon: "user" }), it("Dr. Name", "ডা. নাম", "Children\nEvery evening", "শিশু\nপ্রতি সন্ধ্যায়", { icon: "user" }), it("Dr. Name", "ডা. নাম", "Dentist\nBy appointment", "দন্ত\nঅ্যাপয়েন্টমেন্টে", { icon: "user" })],
  course: [it("HSC Physics", "এইচএসসি পদার্থবিজ্ঞান", "3 days a week · 4 months\nStarts 1st of next month", "সপ্তাহে ৩ দিন · ৪ মাস\nআগামী মাসের ১ তারিখ শুরু", { price: "৳ 0,000 a month", tag: "New batch", icon: "zap" }), it("Spoken English", "স্পোকেন ইংলিশ", "Evenings · 3 months", "সন্ধ্যায় · ৩ মাস", { price: "৳ 0,000", icon: "chat" }), it("Graphic design", "গ্রাফিক ডিজাইন", "Friday batch · 6 months", "শুক্রবারের ব্যাচ · ৬ মাস", { price: "৳ 00,000", icon: "layers" })],
  tour: [it("Two nights in Sajek", "সাজেকে দুই রাত", "Thursday night to Sunday\nBus, jeep, cottage and 5 meals", "বৃহস্পতিবার রাত থেকে রবিবার\nবাস, চান্দের গাড়ি, কটেজ ও ৫ বেলা খাবার", { price: "৳ 0,000 each", tag: "Seats open", icon: "globe" }), it("Sylhet tea gardens", "সিলেটের চা বাগান", "3 days · family friendly", "৩ দিন · পরিবারের জন্য", { price: "৳ 0,000 each", icon: "leaf" }), it("Trip abroad", "বিদেশ ট্যুর", "5 days · visa help included", "৫ দিন · ভিসা সহায়তাসহ", { price: "৳ 00,000 each", icon: "plane" })],
};
const PRICES: Record<string, SectionItem[]> = {
  package: [it("Start", "শুরু", "For one person\nThe main features\nHelp by message", "একজনের জন্য\nমূল ফিচার\nমেসেজে সহায়তা", { price: "৳ 000" }), it("Grow", "বাড়ুন", "For a small team\nEverything in Start\nHelp by phone", "ছোট টিমের জন্য\nশুরু-র সবকিছু\nফোনে সহায়তা", { price: "৳ 0,000", tag: "Most chosen" }), it("Full", "পূর্ণ", "No limits\nSet up for you\nTraining included", "সীমা নেই\nআমরা সেটআপ করি\nট্রেনিংসহ", { price: "Ask us" })],
  service: [it("First service", "প্রথম সেবা", "What's included\nHow long it takes", "কী কী থাকছে\nকত সময় লাগে", { price: "৳ 000" }), it("The popular one", "জনপ্রিয়টি", "What's included\nHow long it takes\nWhat to bring", "কী কী থাকছে\nকত সময় লাগে\nকী আনতে হবে", { price: "৳ 0,000", tag: "Popular" }), it("The full package", "পুরো প্যাকেজ", "Everything together\nBy appointment", "সবকিছু একসাথে\nঅ্যাপয়েন্টমেন্টে", { price: "৳ 0,000" })],
};
const FEATURES: Record<string, SectionItem[]> = {
  building: [it("Generator backup", "জেনারেটর ব্যাকআপ", "Say what it covers.", "কী কী চলে লিখুন।", { icon: "zap" }), it("Security", "নিরাপত্তা", "Guards, cameras, entry.", "প্রহরী, ক্যামেরা, প্রবেশ।", { icon: "shield" }), it("Rooftop", "ছাদ", "Garden, prayer space, play area.", "বাগান, নামাজের জায়গা, খেলার জায়গা।", { icon: "leaf" }), it("Parking", "পার্কিং", "How many per flat.", "প্রতি ফ্ল্যাটে কয়টি।", { icon: "truck" })],
  ingredient: [it("A main ingredient", "প্রধান উপাদান", "What it does and where you get it.", "কী কাজ করে, কোথা থেকে আনেন।", { icon: "leaf" }), it("How it was tested", "কীভাবে পরীক্ষা করা", "By whom, on whom.", "কে করেছে, কার ওপর।", { icon: "shield" }), it("What you leave out", "যা দেন না", "Only what is true.", "শুধু যা সত্যি।", { icon: "heart" })],
};
const STORY: Record<string, [string, string, string, string]> = {
  project: ["What makes this project different", "এই প্রকল্প কেন আলাদা", "Write about light, air, rooms and the people you planned it for. Two or three sentences.", "আলো, বাতাস, ঘর আর যাদের জন্য নকশা, তা নিয়ে দু-তিন লাইন লিখুন।"],
  craft: ["The hands behind it", "যাদের হাতে তৈরি", "Who weaves and stitches your clothes, and how long does one piece take?", "কে বোনেন, কে সেলাই করেন, একটি পোশাকে কত সময় লাগে?"],
  story: ["Why we opened", "কেন শুরু করলাম", "A few honest lines about how this place began. People remember a story longer than a menu.", "এই জায়গাটি কীভাবে শুরু হলো, কয়েক লাইনে লিখুন। মেনুর চেয়ে গল্প মানুষ বেশিদিন মনে রাখে।"],
  product: ["The one thing it does better", "যে কাজটি এটি সবচেয়ে ভালো করে", "Explain it in plain words and put a screenshot beside it.", "সহজ কথায় বুঝিয়ে লিখুন, পাশে স্ক্রিনশট দিন।"],
  routine: ["Morning and night", "সকাল ও রাত", "What comes first, how much, and how often.", "আগে কোনটি, কতটুকু, কতবার।"],
};
export function sampleOf(s: SectionInstance): Record<string, unknown> | null {
  const kind = typeof s.settings.sample === "string" ? s.settings.sample : "";
  switch (s.type) {
    case "listings": return { items: LISTINGS[kind] ?? LISTINGS.flat };
    case "pricing": return { items: PRICES[kind] ?? PRICES.package };
    case "features": return { items: FEATURES[kind] ?? FEATURES.ingredient };
    case "stats": return { items: [it("00+", "০০+", "a number you're proud of", "গর্ব করার মতো একটি সংখ্যা"), it("00", "০০", "years in this work", "বছর ধরে এই কাজে"), it("0,000", "০,০০০", "people served", "জনকে সেবা"), it("00%", "০০%", "come back again", "আবার ফিরে আসেন")] };
    case "gallery": return { items: Array.from({ length: 7 }, (_, i) => it("", "", "", "", { image: photo(i) })) };
    case "steps": return { items: [it("First step", "প্রথম ধাপ", "What the customer does.", "ক্রেতা কী করবেন।"), it("Second step", "দ্বিতীয় ধাপ", "What you do.", "আপনারা কী করবেন।"), it("Last step", "শেষ ধাপ", "How it ends.", "কীভাবে শেষ হয়।")] };
    case "faq": return { items: [it("A question people often ask you", "মানুষ প্রায়ই যা জিজ্ঞেস করে", "Your answer, as you would say it on the phone.", "ফোনে যেভাবে বলেন, সেভাবেই উত্তর।"), it("A second one", "আরেকটি প্রশ্ন", "Short answers get read.", "ছোট উত্তর মানুষ পড়ে।")] };
    case "marquee": return { items: ["One", "Two", "Three"].map(x => it(x, x, "", "")) };
    case "testimonials": return { quotes: [it("Customer's name", "ক্রেতার নাম", "What they told you, in their own words.", "তারা যা বলেছেন, তাদের ভাষায়।"), it("Customer's name", "ক্রেতার নাম", "Ask before you publish it.", "প্রকাশের আগে অনুমতি নিন।"), it("Customer's name", "ক্রেতার নাম", "Real words work best.", "সত্যি কথাই সবচেয়ে কাজের।")] };
    case "visit": return { address: "House, road, area\nCity", addressBn: "বাড়ি, রাস্তা, এলাকা\nশহর", hours: "Saturday to Thursday\n10 am to 8 pm", hoursBn: "শনি থেকে বৃহস্পতিবার\nসকাল ১০টা – রাত ৮টা" };
    case "menu": return { items: ["Your first dish|আপনার প্রথম খাবার", "The one people order most|যা সবাই অর্ডার করে", "Something sweet|মিষ্টি কিছু", "A drink|পানীয়"].map(x => { const [a, b] = x.split("|"); return it(a, b, "", "", { price: "৳ 000" }); }) };
    case "image_text": { const t = STORY[kind] ?? STORY.story; return { heading: t[0], headingBn: t[1], text: t[2], textBn: t[3] }; }
    default: return null;
  }
}
