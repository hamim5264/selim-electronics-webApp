// The settings of one section of the home page, in the theme editor.
import type { SectionItem } from "@devengine/core/storefront";
import { shopConnected } from "../../data/shop/connected";
import { useShop } from "../../data/shop/store";
import { visibleProducts } from "../../data/shop/storefront";
import type { SectionInstance } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { Select, TextInput, Toggle } from "../../ui/Form";
import { Textarea } from "../kit";
import ImageField from "./ImageField";
import ItemsField, { type ItemFields } from "./ItemsField";
import { useOnlineStore } from "./store";

/** The drawings of packages/storefront-ui/src/art.tsx */
export const ARTS: [string, string, string][] = [["", "None", "নেই"], ["skyline", "City skyline", "শহর"], ["thread", "Cloth and needle", "কাপড় ও সুতা"], ["plate", "Hot plate", "গরম খাবার"], ["cup", "Cup of coffee", "কফির কাপ"], ["device", "Phone in layers", "ফোনের স্তর"], ["code", "Code window", "কোড"], ["orbit", "Orbits", "কক্ষপথ"], ["bloom", "Flower", "ফুল"], ["room", "Living room", "বসার ঘর"], ["basket", "Basket", "ঝুড়ি"], ["pulse", "Heartbeat", "হৃৎস্পন্দন"], ["letters", "Book and letters", "বই ও বর্ণ"], ["route", "Road trip", "পথ"], ["blueprint", "Blueprint", "নকশা"], ["gem", "Gemstone", "রত্ন"], ["frames", "Frames", "ফ্রেম"]];

export default function SectionForm({ s, onChange }: { s: SectionInstance; onChange: (settings: Record<string, unknown>) => void }) {
  const { tr, bn } = useLocale();
  const db = useShop(d => d), store = useOnlineStore();
  const v = s.settings;
  const set = (k: string, val: unknown) => onChange({ ...v, [k]: val });
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const T = (k: string, l: string, long = false) => (long ? <Textarea key={k} label={l} value={str(k)} onChange={x => set(k, x)} /> : <TextInput key={k} label={l} value={str(k)} onChange={e => set(k, e.target.value)} />);
  const picture = (l: string, typed: string) => <ImageField key={`image-${s.id}`} label={shopConnected ? l : typed} value={str("image")} onChange={x => set("image", x)} />;
  const bi = (k: string, l: string, long = false) => [T(k, l, long), T(`${k}Bn`, `${l} (${tr("Bangla", "বাংলা")})`, long)];
  const ids = Array.isArray(v.ids) ? (v.ids as string[]) : [];
  const pick = (all: { id: string; label: string }[], hint: string) => (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold">{hint}</div>
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-neutral-200 p-1.5">
        {all.map(o => <label key={o.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] hover:bg-neutral-50"><input type="checkbox" checked={ids.includes(o.id)} onChange={e => set("ids", e.target.checked ? [...ids, o.id] : ids.filter(x => x !== o.id))} />{o.label}</label>)}
      </div>
      <p className="mt-1 text-[11.5px] text-neutral-500">{tr("None ticked = show all.", "কিছু না বাছলে সব দেখাবে।")}</p>
    </div>
  );
  const cats = db.categories.filter(c => !c.archivedAt).map(c => ({ id: c.id, label: bn ? c.nameBn : c.nameEn }));
  const fields: React.ReactNode[] = [];
  const navName = () => fields.push(<div key="nav" className="space-y-3 border-t border-neutral-100 pt-3">{bi("nav", tr("Name in the menu (empty = not in it)", "মেনুতে নাম (খালি = থাকবে না)"))}</div>);
  const list = (f: ItemFields, add: string) => fields.push(<ItemsField key={`items-${s.id}`} items={Array.isArray(v.items) ? (v.items as SectionItem[]) : []} onChange={x => set("items", x)} f={f} add={add} />);
  const tone = () => fields.push(<Select key="tone" label={tr("Background", "ব্যাকগ্রাউন্ড")} value={str("tone") || "plain"} onChange={x => set("tone", x)} options={[{ value: "plain", label: tr("Plain", "সাদামাটা") }, { value: "tint", label: tr("Soft colour", "হালকা রং") }, { value: "dark", label: tr("Main colour", "প্রধান রং") }]} />);
  switch (s.type) {
    case "announcement":
      fields.push(...bi("text", tr("Message", "বার্তা")), T("link", tr("Link (e.g. products)", "লিংক (যেমন products)")));
      fields.push(<div key="c" className="flex gap-3">{(["bg", "fg"] as const).map(k => <label key={k} className="flex items-center gap-2 text-[12.5px] font-semibold"><input type="color" value={str(k) || "#000000"} onChange={e => set(k, e.target.value)} className="h-7 w-7 rounded border-0 p-0" />{k === "bg" ? tr("Background", "ব্যাকগ্রাউন্ড") : tr("Text", "লেখা")}</label>)}</div>);
      break;
    case "hero":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("sub", tr("Subheading", "উপ-শিরোনাম"), true), ...bi("button", tr("Button text", "বাটনের লেখা")), T("href", tr("Button link", "বাটনের লিংক")), ...bi("button2", tr("Second button (optional)", "দ্বিতীয় বাটন (ঐচ্ছিক)")), ...(str("button2") ? [T("href2", tr("Second button link", "দ্বিতীয় বাটনের লিংক"))] : []), picture(tr("Picture (optional)", "ছবি (ঐচ্ছিক)"), tr("Image URL (optional)", "ছবির URL (ঐচ্ছিক)")));
      fields.push(<Select key="lay" label={tr("Layout", "লেআউট")} value={str("layout") || "banner"} onChange={x => set("layout", x)} options={[{ value: "banner", label: tr("Banner", "ব্যানার") }, { value: "split", label: tr("Words beside a picture", "ছবির পাশে লেখা") }, { value: "stage", label: tr("Full screen", "পুরো পর্দা") }, { value: "center", label: tr("Words in the middle", "মাঝখানে লেখা") }]} />);
      if (!str("image") && (str("layout") || "banner") !== "banner") fields.push(<Select key="art" label={tr("Moving drawing (until you add a picture)", "চলমান আঁকা ছবি (নিজের ছবি না দেওয়া পর্যন্ত)")} value={str("art")} onChange={x => set("art", x)} options={ARTS.map(([value, en, b]) => ({ value, label: bn ? b : en }))} />);
      fields.push(<Toggle key="dark" checked={v.dark !== false} onChange={x => set("dark", x)} label={tr("Dark background", "গাঢ় ব্যাকগ্রাউন্ড")} />);
      if (str("image")) fields.push(<label key="ov" className="block text-[12.5px] font-semibold">{tr("Image darkening", "ছবি গাঢ় করা")} {String(v.overlay ?? 40)}%<input type="range" min={0} max={80} value={Number(v.overlay ?? 40)} onChange={e => set("overlay", Number(e.target.value))} className="w-full accent-black" /></label>);
      break;
    case "categories":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), pick(cats, tr("Categories", "ক্যাটাগরি")));
      fields.push(<Select key="st" label={tr("Style", "স্টাইল")} value={str("style") || "card"} onChange={x => set("style", x)} options={[{ value: "card", label: tr("Cards", "কার্ড") }, { value: "circle", label: tr("Circles", "বৃত্ত") }]} />);
      navName();
      fields.push(<Select key="co" label={tr("Columns on desktop", "ডেস্কটপে কলাম")} value={String(v.columns ?? 4)} onChange={x => set("columns", Number(x))} options={["4", "5", "6"].map(n => ({ value: n, label: n }))} />);
      break;
    case "products": {
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      fields.push(<Select key="src" label={tr("Which products", "কোন পণ্য")} value={str("source") || "featured"} onChange={x => set("source", x)} options={[{ value: "featured", label: tr("Featured (discounts first)", "বাছাই (ছাড় আগে)") }, { value: "new", label: tr("Newest", "নতুন") }, { value: "best", label: tr("Best sellers", "বেশি বিক্রিত") }, { value: "category", label: tr("One category", "একটি ক্যাটাগরি") }, { value: "manual", label: tr("Pick by hand", "নিজে বাছাই") }]} />);
      if (str("source") === "category") fields.push(<Select key="cat" label={tr("Category", "ক্যাটাগরি")} value={str("categoryId")} onChange={x => set("categoryId", x)} options={[{ value: "", label: tr("Choose", "বাছুন") }, ...cats.map(c => ({ value: c.id, label: c.label }))]} />);
      if (str("source") === "manual") fields.push(pick(visibleProducts(db).map(p => ({ id: p.id, label: bn && p.nameBn ? p.nameBn : p.nameEn })), tr("Products", "পণ্য")));
      fields.push(<Select key="n" label={tr("How many", "কতগুলো")} value={String(v.count ?? 8)} onChange={x => set("count", Number(x))} options={["4", "5", "8", "10", "12"].map(n => ({ value: n, label: n }))} />);
      fields.push(<Select key="lay" label={tr("Layout", "লেআউট")} value={str("layout") || "grid"} onChange={x => set("layout", x)} options={[{ value: "grid", label: tr("Grid", "গ্রিড") }, { value: "rail", label: tr("One line to slide", "এক লাইন, সরিয়ে দেখা") }]} />);
      navName();
      fields.push(<Toggle key="add" checked={v.showAdd !== false} onChange={x => set("showAdd", x)} label={tr("Show “Add to cart”", "“কার্টে যোগ” দেখান")} />);
      break;
    }
    case "flash_sale":
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      fields.push(<TextInput key="end" type="datetime-local" label={tr("Ends at (empty = midnight today)", "শেষ সময় (খালি = আজ মধ্যরাত)")} value={str("endsAt").slice(0, 16)} onChange={e => set("endsAt", e.target.value ? new Date(e.target.value).toISOString() : "")} />);
      fields.push(<Select key="n" label={tr("How many", "কতগুলো")} value={String(v.count ?? 4)} onChange={x => set("count", Number(x))} options={["4", "8"].map(n => ({ value: n, label: n }))} />);
      fields.push(<p key="h" className="text-[11.5px] text-neutral-500">{tr("Shows products that have a crossed-out MRP.", "যেসব পণ্যে MRP কাটা আছে সেগুলো দেখায়।")}</p>);
      break;
    case "brands":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), pick(db.brands.map(b => ({ id: b.id, label: b.name })), tr("Brands", "ব্র্যান্ড")));
      break;
    case "image_text":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("text", tr("Text", "লেখা"), true), picture(tr("Picture", "ছবি"), tr("Image URL", "ছবির URL")));
      fields.push(<Select key="l" label={tr("Image side", "ছবির পাশ")} value={str("layout") || "left"} onChange={x => set("layout", x)} options={[{ value: "left", label: tr("Left", "বামে") }, { value: "right", label: tr("Right", "ডানে") }]} />);
      break;
    case "testimonials": {
      const quotes = Array.isArray(v.quotes) ? (v.quotes as { name: string; text: string }[]) : [];
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      quotes.forEach((q, i) => fields.push(
        <div key={`q${i}`} className="space-y-2 rounded-xl border border-neutral-200 p-2.5">
          <TextInput label={tr("Name", "নাম")} value={q.name} onChange={e => set("quotes", quotes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <Textarea label={tr("Quote", "মতামত")} value={q.text} onChange={t => set("quotes", quotes.map((x, j) => (j === i ? { ...x, text: t } : x)))} />
          <button className="text-[12px] font-semibold underline" onClick={() => set("quotes", quotes.filter((_, j) => j !== i))}>{tr("Remove", "সরান")}</button>
        </div>,
      ));
      if (quotes.length < 6) fields.push(<Button key="add" size="sm" variant="secondary" icon="plus" onClick={() => set("quotes", [...quotes, { name: "", text: "" }])}>{tr("Add quote", "মতামত যোগ")}</Button>);
      break;
    }
    case "trust": {
      const items = Array.isArray(v.items) ? (v.items as string[]) : [];
      const all = [["cod", tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")], ["delivery", tr("Fast delivery", "দ্রুত ডেলিভারি")], ["warranty", tr("Genuine products", "আসল পণ্য")], ["returns", tr("Easy returns", "সহজ ফেরত")]];
      fields.push(<div key="t" className="space-y-1">{all.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={items.includes(k)} onChange={e => set("items", e.target.checked ? all.map(a => a[0]).filter(x => x === k || items.includes(x)) : items.filter(x => x !== k))} />{l}</label>)}</div>);
      break;
    }
    case "whatsapp":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), ...bi("text", tr("Text", "লেখা")), T("message", tr("Pre-filled message", "আগে লেখা বার্তা")));
      if (!store.settings.whatsapp) fields.push(<p key="w" className="text-[11.5px] text-neutral-500">{tr("Add a WhatsApp number in Settings, or this section stays hidden.", "সেটিংসে হোয়াটসঅ্যাপ নম্বর দিন, না হলে এই সেকশন লুকানো থাকবে।")}</p>);
      break;
    case "menu":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), <p key="h" className="text-[11.5px] text-neutral-500">{tr("Shows your products with prices, grouped by category. Add dishes under Products.", "ক্যাটাগরি অনুযায়ী আপনার পণ্য ও দাম দেখায়। খাবার যোগ করুন পণ্য থেকে।")}</p>);
      navName(); break;
    case "listings":
      fields.push(...bi("title", tr("Title", "শিরোনাম")));
      list({ image: true, name: ["Name", "নাম"], text: ["Details, one per line", "বিস্তারিত, প্রতি লাইনে একটি"], long: true, price: true, tag: ["Label on the picture (Ready, Sold…)", "ছবির ওপর লেবেল (রেডি, বিক্রি…)"], link: true }, tr("Add one", "একটি যোগ করুন"));
      fields.push(<Select key="lay" label={tr("Layout", "লেআউট")} value={str("layout") || "grid"} onChange={x => set("layout", x)} options={[{ value: "grid", label: tr("Grid", "গ্রিড") }, { value: "rail", label: tr("One line to slide", "এক লাইন, সরিয়ে দেখা") }, { value: "wide", label: tr("Large pictures", "বড় ছবি") }, { value: "people", label: tr("People", "মানুষ") }]} />, ...bi("ask", tr("Link under each one", "প্রতিটির নিচের লিংক")));
      navName(); break;
    case "features":
      fields.push(...bi("title", tr("Title", "শিরোনাম"))); list({ icon: true, name: ["Name", "নাম"], text: ["One sentence", "এক লাইন"] }, tr("Add one", "একটি যোগ করুন")); tone(); navName(); break;
    case "pricing":
      fields.push(...bi("title", tr("Title", "শিরোনাম"))); list({ name: ["Package name", "প্যাকেজের নাম"], price: true, text: ["What's included, one per line", "যা থাকছে, প্রতি লাইনে একটি"], long: true, tag: ["Label (makes it stand out)", "লেবেল (আলাদা করে দেখায়)"] }, tr("Add a package", "প্যাকেজ যোগ করুন"));
      fields.push(...bi("button", tr("Button text", "বাটনের লেখা"))); navName(); break;
    case "gallery":
      fields.push(...bi("title", tr("Title", "শিরোনাম"))); list({ image: true, name: ["Caption (optional)", "ছবির কথা (ঐচ্ছিক)"] }, tr("Add a photo", "ছবি যোগ করুন")); navName(); break;
    case "stats":
      fields.push(...bi("title", tr("Title (optional)", "শিরোনাম (ঐচ্ছিক)"))); list({ name: ["Number (120+)", "সংখ্যা (১২০+)"], text: ["What it counts", "কীসের সংখ্যা"] }, tr("Add a number", "সংখ্যা যোগ করুন")); tone(); break;
    case "steps":
      fields.push(...bi("title", tr("Title", "শিরোনাম"))); list({ name: ["Step", "ধাপ"], text: ["One sentence", "এক লাইন"] }, tr("Add a step", "ধাপ যোগ করুন")); navName(); break;
    case "faq":
      fields.push(...bi("title", tr("Title", "শিরোনাম"))); list({ name: ["Question", "প্রশ্ন"], text: ["Answer", "উত্তর"], long: true }, tr("Add a question", "প্রশ্ন যোগ করুন")); navName(); break;
    case "marquee":
      list({ name: ["Words", "লেখা"] }, tr("Add words", "লেখা যোগ করুন")); break;
    case "enquiry":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), ...bi("text", tr("Text", "লেখা"), true), ...bi("topics", tr("Choices, one per line (optional)", "বাছাই, প্রতি লাইনে একটি (ঐচ্ছিক)"), true), <Toggle key="date" checked={v.date === true} onChange={x => set("date", x)} label={tr("Ask for a date", "তারিখ চান")} />);
      if (v.date === true) fields.push(...bi("dateLabel", tr("Words above the date", "তারিখের ওপরের লেখা")));
      fields.push(...bi("button", tr("Button text", "বাটনের লেখা")), <p key="h" className="text-[11.5px] text-neutral-500">{tr("Messages arrive under Online store → Messages, and you get a notification.", "বার্তা আসবে অনলাইন স্টোর → বার্তা-তে, সাথে নোটিফিকেশন।")}</p>);
      navName(); break;
    case "visit":
      fields.push(...bi("title", tr("Title", "শিরোনাম")), ...bi("address", tr("Address", "ঠিকানা"), true), ...bi("hours", tr("Opening hours", "খোলার সময়"), true), T("map", tr("Google Maps link (optional)", "গুগল ম্যাপের লিংক (ঐচ্ছিক)"))); navName(); break;
    case "newsletter":
      fields.push(...bi("heading", tr("Heading", "শিরোনাম")), T("text", tr("Text", "লেখা")));
      break;
  }
  return <div className="space-y-3">{fields}</div>;
}
