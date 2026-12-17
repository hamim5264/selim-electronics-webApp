// Full-screen theme editor (docs/phase-F §4.1): sections (add, reorder, hide, delete, settings), theme and colours,
// header and footer, phone/tablet/desktop preview, undo/redo, save draft, publish and version rollback.
import { useEffect, useRef, useState } from "react";
import { useSaving } from "../../data/shop/shopActions";
import { PALETTES, SECTION_TYPES, THEMES, applyDesign, applyPalette, applyTemplate, applyTheme, forBusiness, lookOf, newSection, templateMeta, themeMeta } from "../../data/shop/themes";
import { designIssues, designItems, type DesignKind } from "../../data/storeDesigns";
import type { SectionInstance, SectionType, ThemeDoc, ThemeKey, ThemeLook } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button, { IconButton } from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { Textarea, useWritable } from "../kit";
import { DesignBadge } from "./designs";
import DesignGallery, { DesignCard, useDesigns } from "./DesignGallery";
import SectionForm from "./SectionForm";
import Preview, { type Device } from "./Preview";
import { useOnlineStore } from "./store";
import { keepsLive } from "@devengine/core/designs";
import { emptySection } from "@devengine/core/looks";
import ThemeThumb from "../../storefront/ThemeThumb";

const HISTORY = 50;
type Panel = "sections" | "templates" | "style" | "versions";

/** Sections whose words are still the template's own. */
function untouched(doc: ThemeDoc, shop: string): number {
  const made = new Set(templateMeta(doc.templateKey).build(shop).filter(s => !["products", "categories", "brands", "menu", "flash_sale", "trust"].includes(s.type) && !emptySection(s)).map(s => JSON.stringify([s.type, s.settings])));
  return doc.home.filter(s => !s.hidden && made.has(JSON.stringify([s.type, s.settings]))).length;
}

export default function ThemeEditor({ onClose, designs = false }: { onClose: () => void; /** open with the designs on screen */ designs?: boolean }) {
  const { tr, bn, date } = useLocale();
  const { can, tenant } = useEntitlement();
  const writable = useWritable();
  const toast = useToast();
  const confirm = useConfirm();
  const store = useOnlineStore();
  const [busy, saving] = useSaving();
  /** the draft this editor started from */ const seen = useRef(store.draftVersion);
  const builder = can("storefront.builder");
  const { access, plansFor } = store;
  const [doc, setDocState] = useState<ThemeDoc>(store.draft);
  const [past, setPast] = useState<ThemeDoc[]>([]);
  const [future, setFuture] = useState<ThemeDoc[]>([]);
  const [saved, setSaved] = useState<ThemeDoc>(store.draft);
  const [sel, setSel] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>(() => (window.innerWidth < 768 ? "phone" : "desktop"));
  const [panel, setPanel] = useState<Panel>("sections");
  const [adding, setAdding] = useState(false);
  const [gallery, setGallery] = useState(designs);
  const suited = useDesigns(tenant.vertical, doc.templateKey);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState("");
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
  const dirty = JSON.stringify(doc) !== JSON.stringify(saved);

  const setDoc = (next: ThemeDoc) => { setPast(p => [...p, doc].slice(-HISTORY)); setFuture([]); setDocState(next); };
  const undo = () => { if (!past.length) return; setFuture(f => [doc, ...f]); setDocState(past[past.length - 1]); setPast(p => p.slice(0, -1)); };
  const redo = () => { if (!future.length) return; setPast(p => [...p, doc]); setDocState(future[0]); setFuture(f => f.slice(1)); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      e.preventDefault(); if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f);
  }, [dirty]);

  /** Saves what is on screen; changes made while it is on its way stay unsaved. */
  const keepDraft = async () => { const sent = doc, v = await store.saveDraft(sent, seen.current); seen.current = v.draftVersion; setSaved(sent); };
  const save = () => void saving(async () => { await keepDraft(); toast(tr("Draft saved", "ড্রাফট সেভ হয়েছে")); });
  const publish = () => {
    if (issues.length) { toast(issueText, "error"); return; }
    void saving(async () => { if (dirty) await keepDraft(); seen.current = (await store.publish(note.trim() || undefined)).draftVersion; setPublishing(false); setNote(""); toast(tr("Published: your store is live", "প্রকাশিত: স্টোর লাইভ")); });
  };
  const restore = (id: string) => {
    void saving(async () => { const v = await store.restore(id); seen.current = v.draftVersion; setDoc(v.draft); setSaved(v.draft); toast(tr("Version restored and published", "ভার্সন ফিরিয়ে প্রকাশ করা হয়েছে")); });
  };
  const close = async () => {
    if (dirty && !(await confirm({ title: tr("Leave without saving?", "সেভ না করে বের হবেন?"), body: tr("Your unsaved changes to the store design will be lost.", "স্টোর ডিজাইনের সেভ না করা পরিবর্তন হারিয়ে যাবে।"), confirmLabel: tr("Leave", "বের হন"), cancelLabel: tr("Keep editing", "এডিট চালিয়ে যান"), tone: "danger" }))) return;
    onClose();
  };

  const upd = (id: string, f: (s: SectionInstance) => SectionInstance | null) => setDoc({ ...doc, home: doc.home.map(s => (s.id === id ? f(s) : s)).filter(Boolean) as SectionInstance[] });
  const move = (i: number, by: number) => { const h = [...doc.home]; const j = i + by; if (j < 0 || j >= h.length) return; [h[i], h[j]] = [h[j], h[i]]; setDoc({ ...doc, home: h }); };
  const add = (type: SectionType) => { const s = newSection(type, store.settings.logoText); setDoc({ ...doc, home: [...doc.home, s] }); setSel(s.id); setAdding(false); };
  const itemName = (kind: DesignKind, key: string) => { const i = designItems(kind).find(x => x.key === key); return i ? (bn ? i.nameBn : i.name) : key; };
  const lockedNote = (kind: DesignKind, key: string) => {
    if (access.can(kind, key)) return;
    const plans = plansFor(kind, key);
    toast(plans ? tr(`Preview only: ${itemName(kind, key)} comes with ${plans}. Upgrade to publish it.`, `শুধু প্রিভিউ: ${itemName(kind, key)} পাওয়া যায় ${plans} প্ল্যানে। প্রকাশ করতে আপগ্রেড করুন।`) : tr(`Preview only: ${itemName(kind, key)} isn't in your plan.`, `শুধু প্রিভিউ: ${itemName(kind, key)} আপনার প্ল্যানে নেই।`), "info");
  };
  const pickTheme = (k: ThemeKey) => { if (k === doc.themeKey) return; setDoc(applyTheme(doc, k)); lockedNote("theme", k); };
  const pickPalette = (k: string) => { if (k === doc.paletteKey) return; setDoc(applyPalette(doc, k)); lockedNote("palette", k); };
  const pickDesign = async (k: string, whole: boolean) => {
    const theme = templateMeta(k).theme ?? "", look = whole && (access.can("theme", theme) || !access.can("template", k)); // a look the plan leaves out would stop a design it includes from being published
    if (!(await confirm({
      title: tr(`Use the ${itemName("template", k)} design?`, `${itemName("template", k)} ডিজাইন ব্যবহার করবেন?`), confirmLabel: tr("Use it", "ব্যবহার করুন"),
      body: look ? tr("Your home page sections, look and colours are replaced. You can undo it, and nothing goes live until you publish.", "হোম পেজের সেকশন, লুক ও রং বদলে যাবে। আনডু করা যাবে, প্রকাশ না করা পর্যন্ত কিছুই লাইভ হবে না।")
        : tr("Your home page sections are replaced. Your colours and look stay. You can undo it, and nothing goes live until you publish.", "হোম পেজের সেকশন বদলে যাবে। রং ও লুক থাকবে। আনডু করা যাবে, প্রকাশ না করা পর্যন্ত কিছুই লাইভ হবে না।"),
    }))) return;
    setDoc((look ? applyDesign : applyTemplate)(doc, k, store.settings.logoText)); setSel(null); setPanel("sections"); setGallery(false); setMobilePane("preview"); lockedNote("template", k);
  };
  const setLook = <K extends keyof ThemeLook>(k: K, v: ThemeLook[K]) => setDoc({ ...doc, look: { ...lookOf(doc), [k]: v } });
  const shown = <T extends { key: string }>(kind: DesignKind, list: T[], current?: string | null) => list.filter(i => access.rule(kind, i.key).status === "active" || i.key === current);
  const issues = designIssues(doc, keepsLive(access, store.published, tenant.id));
  const issueText = issues.length ? tr(`${issues.map(i => itemName(i.kind, i.key)).join(", ")} ${issues.length > 1 ? "aren't" : "isn't"} in your plan. Choose another, or upgrade, to publish.`, `${issues.map(i => itemName(i.kind, i.key)).join(", ")} আপনার প্ল্যানে নেই। প্রকাশ করতে অন্যটি বাছুন বা আপগ্রেড করুন।`) : "";
  const starters = publishing ? untouched(doc, store.settings.logoText) : 0;
  const selected = doc.home.find(s => s.id === sel) ?? null;
  const label = (t: SectionType) => { const m = SECTION_TYPES.find(x => x.type === t)!; return bn ? m.bn : m.en; };

  const panels: { value: Panel; label: string }[] = [
    { value: "sections", label: tr("Sections", "সেকশন") }, { value: "templates", label: tr("Templates", "টেমপ্লেট") }, { value: "style", label: tr("Style", "স্টাইল") }, { value: "versions", label: tr("Versions", "ভার্সন") },
  ];
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-100">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-neutral-200 bg-white px-3">
        <IconButton icon="x" label={tr("Close editor", "এডিটর বন্ধ")} onClick={close} />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold">{tr("Theme editor", "থিম এডিটর")}</div>
          <div className="truncate text-[11.5px] text-neutral-500">{dirty ? tr("Unsaved changes", "সেভ হয়নি") : store.draftSavedAt ? `${tr("Saved", "সেভ হয়েছে")} ${date(store.draftSavedAt, true)}` : tr("No changes", "পরিবর্তন নেই")}</div>
        </div>
        <div className="mx-auto hidden md:block"><SegmentedControl size="sm" value={device} onChange={setDevice} options={[{ value: "phone", label: tr("Phone", "ফোন") }, { value: "tablet", label: tr("Tablet", "ট্যাবলেট") }, { value: "desktop", label: tr("Desktop", "ডেস্কটপ") }]} /></div>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <IconButton icon="undo" label={tr("Undo", "আনডু")} disabled={!past.length} onClick={undo} />
          <IconButton icon="rotateCcw" label={tr("Redo", "রিডু")} disabled={!future.length} onClick={redo} className="-scale-x-100" />
          <Button variant="secondary" size="sm" disabled={!writable || !dirty} loading={busy} onClick={save}>{tr("Save", "সেভ")}</Button>
          <Button size="sm" icon="globe" disabled={!writable} onClick={() => setPublishing(true)}>{tr("Publish", "প্রকাশ")}</Button>
        </div>
      </header>
      <div className="flex border-b border-neutral-200 bg-white md:hidden">
        {(["edit", "preview"] as const).map(p => <button key={p} onClick={() => setMobilePane(p)} className={`flex-1 border-b-2 py-2.5 text-[13px] font-semibold ${mobilePane === p ? "border-black" : "border-transparent text-neutral-500"}`}>{p === "edit" ? tr("Edit", "এডিট") : tr("Preview", "প্রিভিউ")}</button>)}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className={`${mobilePane === "edit" ? "flex" : "hidden"} w-full shrink-0 flex-col border-r border-neutral-200 bg-white md:flex md:w-[340px]`}>
          <div className="flex gap-1 border-b border-neutral-100 p-2">{panels.map(p => <button key={p.value} onClick={() => { setPanel(p.value); setSel(null); }} className={`flex-1 rounded-lg px-1 py-1.5 text-[12px] font-semibold ${panel === p.value ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{p.label}</button>)}</div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {issues.length > 0 && <div className="mb-3 flex gap-2 rounded-xl border border-neutral-300 bg-neutral-50 p-2.5 text-[12px] text-neutral-800"><Icon name="lock" size={14} className="mt-0.5 shrink-0" /><span>{issueText}</span></div>}
            {panel === "templates" && (
              <div className="space-y-3">
                <Button block icon="grid" onClick={() => setGallery(true)}>{tr("See all designs", "সব ডিজাইন দেখুন")}</Button>
                <p className="px-1 text-[12px] text-neutral-500">{tr("Made for your kind of business. A design sets up the home page, look and colours.", "আপনার ধরনের ব্যবসার জন্য তৈরি। ডিজাইন নিলে হোম পেজ, লুক ও রং সাজানো হয়।")}</p>
                {suited.map(t => <DesignCard key={t.key} t={t} current={doc.templateKey === t.key} onPick={pickDesign} />)}
              </div>
            )}
            {panel === "sections" && !selected && (
              <div className="space-y-1.5">
                <p className="px-1 pb-1 text-[12px] text-neutral-500">{tr("Home page sections, top to bottom.", "হোম পেজের সেকশন, ওপর থেকে নিচে।")}{doc.home.some(s => !s.hidden && emptySection(s)) ? ` ${tr("Empty ones stay off your website until you fill them in.", "খালিগুলো পূরণ না করা পর্যন্ত ওয়েবসাইটে দেখাবে না।")}` : ""}</p>
                {doc.home.map((s, i) => (
                  <div key={s.id} className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 ${s.hidden ? "border-dashed border-neutral-300 bg-neutral-50" : "border-neutral-200"}`}>
                    <button className="min-w-0 flex-1 truncate py-1 text-left text-[13px] font-medium" onClick={() => setSel(s.id)}>
                      <span className={s.hidden ? "text-neutral-400" : ""}>{label(s.type)}</span>
                      {emptySection(s) && <span title={tr("Not on your website until you fill it in", "পূরণ না করা পর্যন্ত ওয়েবসাইটে দেখাবে না")} className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-900">{tr("Empty", "খালি")}</span>}
                      {typeof s.settings.title === "string" && s.settings.title && <span className="ml-1.5 text-[11.5px] font-normal text-neutral-400">{s.settings.title}</span>}
                    </button>
                    {builder && <><IconButton icon="arrowDown" label={tr("Move up", "ওপরে")} className="rotate-180" disabled={i === 0} onClick={() => move(i, -1)} />
                    <IconButton icon="arrowDown" label={tr("Move down", "নিচে")} disabled={i === doc.home.length - 1} onClick={() => move(i, 1)} /></>}
                    <IconButton icon={s.hidden ? "eye" : "minus"} label={s.hidden ? tr("Show", "দেখান") : tr("Hide", "লুকান")} onClick={() => upd(s.id, x => ({ ...x, hidden: !x.hidden }))} />
                  </div>
                ))}
                {builder ? <Button variant="secondary" icon="plus" block onClick={() => setAdding(true)}>{tr("Add section", "সেকশন যোগ")}</Button>
                  : <div className="space-y-2 pt-2"><p className="px-1 text-[12px] text-neutral-500">{tr("You can change the words and pictures of every section, or hide it. Adding, moving and deleting sections needs the store builder.", "প্রতিটি সেকশনের লেখা ও ছবি বদলাতে বা সেকশন লুকাতে পারবেন। সেকশন যোগ, সরানো ও মোছার জন্য স্টোর বিল্ডার লাগবে।")}</p><UpgradeCard feature="storefront.builder" compact /></div>}
              </div>
            )}
            {panel === "sections" && selected && (
              <div>
                <button onClick={() => setSel(null)} className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={14} />{tr("All sections", "সব সেকশন")}</button>
                <h3 className="mb-3 text-[15px] font-bold">{label(selected.type)}</h3>
                <SectionForm s={selected} onChange={settings => upd(selected.id, x => ({ ...x, settings }))} />
                <div className="mt-5 flex gap-2 border-t border-neutral-100 pt-4">
                  <Button variant="secondary" size="sm" icon={selected.hidden ? "eye" : "minus"} onClick={() => upd(selected.id, x => ({ ...x, hidden: !x.hidden }))}>{selected.hidden ? tr("Show", "দেখান") : tr("Hide", "লুকান")}</Button>
                  {builder && <Button variant="ghost" size="sm" icon="trash" onClick={() => { upd(selected.id, () => null); setSel(null); }}>{tr("Delete section", "সেকশন মুছুন")}</Button>}
                </div>
              </div>
            )}
            {panel === "style" && (
              <div className="space-y-5">
                  <div>
                    <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Theme", "থিম")}</div>
                    <div className="grid grid-cols-2 gap-2">{shown("theme", forBusiness(THEMES, tenant.vertical), doc.themeKey).map(t => {
                      const r = access.rule("theme", t.key);
                      const locked = !access.can("theme", t.key);
                      return (
                        <button key={t.key} onClick={() => pickTheme(t.key)} title={`${bn ? t.descriptionBn : t.description}${locked && plansFor("theme", t.key) ? ` (${plansFor("theme", t.key)})` : ""}`} className={`rounded-xl border p-1.5 text-left ${doc.themeKey === t.key ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-neutral-400"}`}>
                          <ThemeThumb t={t} />
                          <span className="mt-1.5 flex items-center justify-between gap-1 px-0.5"><span className="truncate text-[12.5px] font-semibold">{bn ? t.nameBn : t.name}</span><DesignBadge locked={locked} badge={r.badge} hidden={r.status === "hidden"} /></span>
                        </button>
                      );
                    })}</div>
                    <p className="mt-2 text-[11.5px] text-neutral-500">{bn ? themeMeta(doc.themeKey).descriptionBn : themeMeta(doc.themeKey).description}</p>
                  </div>
                <div>
                  <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Colour palette", "রঙের প্যালেট")}</div>
                  <div className="grid grid-cols-4 gap-1.5">{shown("palette", PALETTES, doc.paletteKey).map(p => {
                    const locked = !access.can("palette", p.key);
                    return (
                      <button key={p.key} onClick={() => pickPalette(p.key)} title={`${bn ? p.nameBn : p.name}${locked && plansFor("palette", p.key) ? ` (${plansFor("palette", p.key)})` : ""}`} aria-label={bn ? p.nameBn : p.name} className={`relative rounded-lg border p-1 ${doc.paletteKey === p.key ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-neutral-400"}`}>
                        <span className="flex h-7 overflow-hidden rounded-md ring-1 ring-black/10">{[p.colors.primary, p.colors.accent, p.colors.bg, p.colors.text].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
                        <span className="mt-0.5 block truncate text-[10.5px] font-medium">{bn ? p.nameBn : p.name}</span>
                        {locked && <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-black text-white"><Icon name="lock" size={9} /></span>}
                      </button>
                    );
                  })}</div>
                  {!doc.paletteKey && <p className="mt-1.5 text-[11.5px] text-neutral-500">{tr("Using your own colours.", "নিজের বাছাই করা রং ব্যবহার হচ্ছে।")}</p>}
                </div>
                <div>
                  <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Your own colours", "নিজের রং")}</div>
                  <div className="grid grid-cols-2 gap-2">
                    {([["primary", tr("Main", "প্রধান")], ["accent", tr("Accent", "অ্যাকসেন্ট")], ["bg", tr("Background", "ব্যাকগ্রাউন্ড")], ["text", tr("Text", "লেখা")]] as const).map(([k, l]) => (
                      <label key={k} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2 text-[12.5px]">
                        <input type="color" value={doc.tokens[k]} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, [k]: e.target.value }, paletteKey: null })} className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
                        <span className="min-w-0"><span className="block font-medium">{l}</span><span className="block font-mono text-[11px] text-neutral-500">{doc.tokens[k]}</span></span>
                      </label>
                    ))}
                  </div>
                  <button className="mt-2 text-[12px] font-semibold underline" onClick={() => { const m = themeMeta(doc.themeKey); setDoc({ ...doc, tokens: { ...m.tokens }, paletteKey: m.palette }); }}>{tr("Reset to theme colours", "থিমের রঙে ফেরান")}</button>
                </div>
                <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Corner roundness", "কোণের গোলাকৃতি")}</span><span className="text-neutral-500">{doc.tokens.radius}px</span></span><input type="range" min={0} max={24} value={doc.tokens.radius} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, radius: Number(e.target.value) } })} className="w-full accent-black" /></label>
                <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Text size", "লেখার আকার")}</span><span className="text-neutral-500">{Math.round(doc.tokens.fontScale * 100)}%</span></span><input type="range" min={90} max={115} value={Math.round(doc.tokens.fontScale * 100)} onChange={e => setDoc({ ...doc, tokens: { ...doc.tokens, fontScale: Number(e.target.value) / 100 } })} className="w-full accent-black" /></label>
                {builder && (
                  <>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Fine-tune the look", "লুক ঠিক করুন")}</div>
                      <div className="grid grid-cols-2 gap-2">
                        <Select label={tr("Font", "ফন্ট")} value={lookOf(doc).font} onChange={v => setLook("font", v as ThemeLook["font"])} options={[{ value: "sans", label: tr("Modern", "আধুনিক") }, { value: "serif", label: tr("Classic serif", "ক্লাসিক সেরিফ") }, { value: "rounded", label: tr("Rounded", "গোলাকার") }, { value: "display", label: tr("Elegant", "রুচিশীল") }, { value: "grotesk", label: tr("Bold", "জোরালো") }, { value: "tech", label: tr("Technical", "টেক") }]} />
                        <Select label={tr("Movement", "নড়াচড়া")} value={lookOf(doc).motion ?? "calm"} onChange={v => setLook("motion", v as ThemeLook["motion"])} options={[{ value: "lively", label: tr("Lively", "প্রাণবন্ত") }, { value: "calm", label: tr("Calm", "শান্ত") }, { value: "off", label: tr("None", "নেই") }]} />
                        <Select label={tr("Cards", "কার্ড")} value={lookOf(doc).card} onChange={v => setLook("card", v as ThemeLook["card"])} options={[{ value: "border", label: tr("Outlined", "বর্ডার") }, { value: "shadow", label: tr("Shadow", "ছায়া") }, { value: "flat", label: tr("Flat", "সমতল") }]} />
                        <Select label={tr("Buttons", "বাটন")} value={lookOf(doc).button} onChange={v => setLook("button", v as ThemeLook["button"])} options={[{ value: "solid", label: tr("Solid", "ভরাট") }, { value: "pill", label: tr("Pill", "পিল") }, { value: "outline", label: tr("Outline", "আউটলাইন") }]} />
                        <Select label={tr("Header", "হেডার")} value={lookOf(doc).header} onChange={v => setLook("header", v as ThemeLook["header"])} options={[{ value: "classic", label: tr("Classic", "ক্লাসিক") }, { value: "centered", label: tr("Centred logo", "মাঝে লোগো") }, { value: "dark", label: tr("Coloured", "রঙিন") }]} />
                      </div>
                    </div>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Header", "হেডার")}</div>
                      <label className="block text-[12.5px]"><span className="mb-1 flex justify-between font-semibold"><span>{tr("Logo size", "লোগোর আকার")}</span><span className="text-neutral-500">{doc.header.logoSize}</span></span><input type="range" min={20} max={40} value={doc.header.logoSize} onChange={e => setDoc({ ...doc, header: { ...doc.header, logoSize: Number(e.target.value) } })} className="w-full accent-black" /></label>
                      <Toggle checked={doc.header.search} onChange={v => setDoc({ ...doc, header: { ...doc.header, search: v } })} label={tr("Search box", "সার্চ বক্স")} />
                      <Toggle checked={doc.header.sticky} onChange={v => setDoc({ ...doc, header: { ...doc.header, sticky: v } })} label={tr("Stick to the top", "ওপরে আটকে থাকবে")} />
                      <Toggle checked={doc.header.cart !== false} onChange={v => setDoc({ ...doc, header: { ...doc.header, cart: v } })} label={tr("Cart and account (people order here)", "কার্ট ও অ্যাকাউন্ট (এখানে অর্ডার হয়)")} />
                      <Toggle checked={doc.header.menu === "sections"} onChange={v => setDoc({ ...doc, header: { ...doc.header, menu: v ? "sections" : "own" } })} label={tr("Make the menu from the home page", "হোম পেজ থেকে মেনু বানান")} />
                      <TextInput label={tr("Header button (empty = none)", "হেডারের বাটন (খালি = নেই)")} maxLength={40} value={doc.header.action?.label ?? ""} onChange={e => setDoc({ ...doc, header: { ...doc.header, action: e.target.value ? { ...(doc.header.action ?? { href: "#enquiry" }), label: e.target.value } : null } })} />
                      {doc.header.action && <><TextInput label={tr("Header button (Bangla)", "হেডারের বাটন (বাংলা)")} maxLength={40} value={doc.header.action.labelBn ?? ""} onChange={e => setDoc({ ...doc, header: { ...doc.header, action: { ...doc.header.action!, labelBn: e.target.value } } })} /><TextInput label={tr("Button link", "বাটনের লিংক")} value={doc.header.action.href} onChange={e => setDoc({ ...doc, header: { ...doc.header, action: { ...doc.header.action!, href: e.target.value.trim() } } })} /></>}
                    </div>
                    <div className="space-y-3 border-t border-neutral-100 pt-4">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">{tr("Footer", "ফুটার")}</div>
                      <Textarea label={tr("About the shop", "দোকান সম্পর্কে")} value={doc.footer.about} onChange={v => setDoc({ ...doc, footer: { ...doc.footer, about: v } })} />
                      <Textarea label={tr("About the shop (Bangla)", "দোকান সম্পর্কে (বাংলা)")} value={doc.footer.aboutBn ?? ""} onChange={v => setDoc({ ...doc, footer: { ...doc.footer, aboutBn: v } })} />
                      <TextInput label={tr("Address", "ঠিকানা")} value={doc.footer.address} onChange={e => setDoc({ ...doc, footer: { ...doc.footer, address: e.target.value } })} />
                      <TextInput label={tr("Copyright line", "কপিরাইট লাইন")} value={doc.footer.copyright} onChange={e => setDoc({ ...doc, footer: { ...doc.footer, copyright: e.target.value } })} />
                      <Toggle checked={doc.footer.showPayments} onChange={v => setDoc({ ...doc, footer: { ...doc.footer, showPayments: v } })} label={tr("Payment badges", "পেমেন্ট ব্যাজ")} />
                    </div>
                  </>
                )}
              </div>
            )}
            {panel === "versions" && (
              <div className="space-y-2">
                <p className="px-1 text-[12px] text-neutral-500">{tr("Each publish is kept (the last 20). Restoring publishes that version again.", "প্রতিটি প্রকাশ রাখা হয় (শেষ ২০টি)। ফেরালে সেই ভার্সন আবার প্রকাশ হবে।")}</p>
                {store.versions.length === 0 && <p className="p-4 text-center text-[13px] text-neutral-500">{tr("Nothing published yet.", "এখনো কিছু প্রকাশ হয়নি।")}</p>}
                {store.versions.map((v, i) => (
                  <div key={v.id} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2.5">
                    <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-semibold">{v.note || tr("Published", "প্রকাশিত")}</div><div className="text-[11.5px] text-neutral-500">{date(v.at, true)} · {themeMeta(v.themeKey).name}{i === 0 ? ` · ${tr("live", "লাইভ")}` : ""}</div></div>
                    {i > 0 && <Button size="sm" variant="secondary" disabled={!writable || busy} onClick={async () => { if (await confirm({ title: tr("Restore this version?", "এই ভার্সন ফেরাবেন?"), body: tr("It is published straight away and replaces what your store shows now.", "এটি সাথে সাথে প্রকাশ হবে এবং স্টোরে এখন যা দেখা যাচ্ছে তার জায়গা নেবে।"), confirmLabel: tr("Restore and publish", "ফিরিয়ে প্রকাশ করুন") })) restore(v.id); }}>{tr("Restore", "ফেরান")}</Button>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
        <main className={`${mobilePane === "preview" ? "flex" : "hidden"} min-w-0 flex-1 md:flex`}>
          <Preview theme={doc} device={device} at={sel} />
        </main>
      </div>
      {gallery && <DesignGallery current={doc.templateKey} onPick={(k, whole) => void pickDesign(k, whole)} onClose={() => setGallery(false)} />}
      <Dialog open={adding} onClose={() => setAdding(false)} title={tr("Add a section", "সেকশন যোগ করুন")}>
        <div className="grid gap-2 sm:grid-cols-2">{SECTION_TYPES.map(t => <button key={t.type} onClick={() => add(t.type)} className="rounded-xl border border-neutral-200 p-3 text-left text-[13.5px] font-semibold hover:border-black">{bn ? t.bn : t.en}</button>)}</div>
      </Dialog>
      <Dialog open={publishing} onClose={() => setPublishing(false)} title={tr("Publish your store", "স্টোর প্রকাশ করুন")}
        footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setPublishing(false)}>{tr("Cancel", "বাতিল")}</Button><Button icon="globe" disabled={issues.length > 0} loading={busy} onClick={publish}>{tr("Publish now", "এখনই প্রকাশ")}</Button></div>}>
        {issues.length > 0 && <div className="mb-3 flex gap-2 rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-[13px] text-neutral-800"><Icon name="lock" size={15} className="mt-0.5 shrink-0" /><span>{issueText}</span></div>}
        <p className="mb-3 text-[13.5px] text-neutral-600">{tr("Customers will see these changes right away. The previous version is kept so you can restore it.", "গ্রাহকেরা সঙ্গে সঙ্গে পরিবর্তন দেখবেন। আগের ভার্সন রাখা থাকবে।")}</p>
        {starters > 0 && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-950">{tr(`${starters} sections still have the design's own words. Read them once: they should be true for your business.`, `${starters}টি সেকশনে এখনো ডিজাইনের নিজের লেখা আছে। একবার পড়ে নিন: আপনার ব্যবসার জন্য যেন সত্যি হয়।`)}</p>}
        <TextInput label={tr("What changed? (optional)", "কী বদলেছে? (ঐচ্ছিক)")} value={note} onChange={e => setNote(e.target.value)} placeholder={tr("Eid banner", "ঈদের ব্যানার")} />
      </Dialog>
    </div>
  );
}
